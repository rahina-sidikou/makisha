-- =====================================================================
-- MAKISHA — module 2 : comptes, commerciaux et objectifs mensuels
-- =====================================================================
-- Règles du cahier des charges :
--   * aucune inscription libre : les comptes sont créés par le siège ;
--   * l'administrateur gère tous les comptes et tous les rôles ;
--   * le superviseur crée, modifie, désactive les commerciaux et
--     réinitialise leur mot de passe — rien d'autre ;
--   * la corbeille est réservée à l'administrateur ;
--   * un commercial se connecte avec son numéro de téléphone,
--     le siège avec son e-mail ;
--   * le mot de passe donné par le siège est provisoire.
--
-- Les fonctions sans préfixe (creer_compte, modifier_compte…) sont
-- appelées par le tableau de bord : elles vérifient elles-mêmes les
-- droits. Les fonctions fn_… sont internes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Fiche du compte : e-mail de connexion et mot de passe provisoire
-- ---------------------------------------------------------------------
alter table public.profiles
  add column email text, -- copie de l'e-mail de connexion, tenue par la base
  add column mot_de_passe_provisoire boolean not null default false;

update public.profiles p set email = u.email
from auth.users u
where u.id = p.id and p.email is distinct from u.email;

create or replace function public.fn_creer_profil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nom_complet, telephone, email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nom_complet', ''), new.email, new.phone, 'Utilisateur'),
    new.phone,
    new.email
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- L'e-mail et le mot de passe vivent dans auth.users : la fiche suit.
-- Dès que le mot de passe change, il n'est plus provisoire.
create or replace function public.fn_suivre_identifiants() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email
    or new.encrypted_password is distinct from old.encrypted_password
  then
    update public.profiles set
      email = new.email,
      mot_de_passe_provisoire = case
        when new.encrypted_password is distinct from old.encrypted_password then false
        else mot_de_passe_provisoire
      end
    where id = new.id;
  end if;
  return new;
end $$;

create trigger trg_suivre_identifiants after update of email, encrypted_password on auth.users
  for each row execute function public.fn_suivre_identifiants();

-- ---------------------------------------------------------------------
-- 2. Ce qu'on ne change pas dans une fiche
-- ---------------------------------------------------------------------
create or replace function public.fn_proteger_profil() returns trigger
language plpgsql set search_path = '' as $$
declare
  -- Vrai quand la modification vient directement d'un utilisateur, faux
  -- quand elle passe par une fonction de gestion des comptes ci-dessous.
  v_direct constant boolean := auth.uid() is not null and current_user in ('authenticated', 'anon');
begin
  if v_direct then
    if not public.est_admin() and (
      new.role is distinct from old.role
      or new.actif is distinct from old.actif
      or new.code_agent is distinct from old.code_agent
      or new.superviseur_id is distinct from old.superviseur_id
      or new.revendeur_id is distinct from old.revendeur_id
      or new.zone_id is distinct from old.zone_id
      or new.deleted_at is distinct from old.deleted_at
    ) then
      raise exception 'Seul un administrateur peut modifier le rôle ou le rattachement d''un compte'
        using errcode = '42501';
    end if;

    if new.email is distinct from old.email
      or new.mot_de_passe_provisoire is distinct from old.mot_de_passe_provisoire
      or (new.telephone is distinct from old.telephone and 'commercial' in (old.role, new.role))
    then
      raise exception 'L''identifiant de connexion se modifie depuis la gestion des comptes'
        using errcode = '42501';
    end if;
  end if;

  -- Garde-fous valables quel que soit le chemin.
  if auth.uid() = old.id and (
    new.role is distinct from old.role
    or (old.actif and not new.actif)
    or (old.deleted_at is null and new.deleted_at is not null)
  ) then
    raise exception 'Vous ne pouvez pas désactiver votre propre compte ni changer votre propre rôle';
  end if;

  if old.role = 'administrateur' and old.actif and old.deleted_at is null
    and (new.role <> 'administrateur' or not new.actif or new.deleted_at is not null)
    and not exists (
      select 1 from public.profiles p
      where p.id <> old.id and p.role = 'administrateur' and p.actif and p.deleted_at is null
    )
  then
    raise exception 'Il doit rester au moins un administrateur actif';
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------
-- 3. Outils internes
-- ---------------------------------------------------------------------

-- Numéro au format international. 8 chiffres = numéro du Niger (+227).
create or replace function public.fn_normaliser_telephone(p_telephone text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := regexp_replace(coalesce(p_telephone, ''), '[\s.()-]', '', 'g');
begin
  if v = '' then
    return null;
  end if;
  if v ~ '^00' then
    v := '+' || substr(v, 3);
  end if;
  if v ~ '^[0-9]{8}$' then
    v := '+227' || v;
  elsif v ~ '^227[0-9]{8}$' then
    v := '+' || v;
  end if;
  if v !~ '^\+[0-9]{8,15}$' then
    raise exception 'Ce numéro de téléphone n''est pas valide : 8 chiffres attendus (exemple : 90 12 34 56)';
  end if;
  return v;
end $$;

-- Prochain code agent libre : C01, C02… Un code n'est jamais réutilisé,
-- même après le départ du commercial (il préfixe ses anciens numéros).
create or replace function public.fn_prochain_code_agent() returns text
language sql stable security definer set search_path = '' as $$
  select 'C' || lpad((coalesce(max(substr(p.code_agent, 2)::integer), 0) + 1)::text, 2, '0')
  from public.profiles p
  where p.code_agent ~ '^C[0-9]{1,6}$'
$$;

-- Qui a le droit de gérer un compte de ce rôle ?
create or replace function public.fn_exiger_gestion(p_role_cible public.role_utilisateur, p_archive boolean default false)
returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.est_admin() then
    return;
  end if;
  if public.mon_role() = 'superviseur' and p_role_cible = 'commercial' and not p_archive then
    return;
  end if;
  raise exception 'Vous n''avez pas le droit de gérer ce compte' using errcode = '42501';
end $$;

create or replace function public.fn_verifier_mot_de_passe(p_mot_de_passe text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_mot_de_passe is null or char_length(p_mot_de_passe) < 8 then
    raise exception 'Le mot de passe doit contenir au moins 8 caractères';
  end if;
  if octet_length(p_mot_de_passe) > 72 then
    raise exception 'Le mot de passe est trop long (72 caractères au maximum)';
  end if;
end $$;

-- Contrôles communs à la création et à la modification d'un compte.
-- Les valeurs reçues sont déjà nettoyées (e-mail en minuscules, etc.).
create or replace function public.fn_verifier_compte(
  p_id uuid,
  p_role public.role_utilisateur,
  p_nom text,
  p_email text,
  p_telephone text,
  p_code_agent text,
  p_zone_id uuid,
  p_superviseur_id uuid
) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_role = 'revendeur' then
    raise exception 'Les comptes revendeur ne sont pas encore disponibles';
  end if;
  if p_nom is null or char_length(p_nom) < 2 then
    raise exception 'Le nom est obligatoire';
  end if;

  if p_role = 'commercial' then
    if p_telephone is null then
      raise exception 'Le numéro de téléphone est obligatoire : c''est l''identifiant de connexion du commercial';
    end if;
    if exists (
      select 1 from auth.users u
      where u.phone = substr(p_telephone, 2) and u.id is distinct from p_id
    ) then
      raise exception 'Ce numéro de téléphone est déjà utilisé par un autre compte';
    end if;
    if p_code_agent is null or p_code_agent !~ '^[A-Z0-9]{2,8}$' then
      raise exception 'Le code agent doit contenir 2 à 8 lettres ou chiffres (exemple : C07)';
    end if;
    if exists (
      select 1 from public.profiles p
      where p.code_agent = p_code_agent and p.id is distinct from p_id
    ) then
      raise exception 'Ce code agent est déjà utilisé';
    end if;
    if p_superviseur_id is not null and not exists (
      select 1 from public.profiles p
      where p.id = p_superviseur_id and p.role in ('administrateur', 'superviseur') and p.deleted_at is null
    ) then
      raise exception 'Le superviseur choisi est introuvable';
    end if;
  else
    if p_email is null then
      raise exception 'L''e-mail est obligatoire : c''est l''identifiant de connexion au tableau de bord';
    end if;
    if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'Cet e-mail n''est pas valide';
    end if;
    if exists (
      select 1 from auth.users u
      where lower(u.email) = p_email and u.id is distinct from p_id
    ) then
      raise exception 'Cet e-mail est déjà utilisé par un autre compte';
    end if;
  end if;

  if p_zone_id is not null and not exists (
    select 1 from public.zones z where z.id = p_zone_id and z.deleted_at is null
  ) then
    raise exception 'La zone choisie est introuvable';
  end if;
end $$;

-- Met l'identifiant de connexion en accord avec le rôle :
-- commercial = téléphone seul, siège = e-mail seul.
create or replace function public.fn_appliquer_identifiants(
  p_id uuid,
  p_role public.role_utilisateur,
  p_email text,
  p_telephone text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_telephone constant text := substr(p_telephone, 2); -- sans le « + », comme le service de connexion
begin
  if p_role = 'commercial' then
    update auth.users u set
      email = null,
      email_confirmed_at = null,
      phone = v_telephone,
      phone_confirmed_at = coalesce(u.phone_confirmed_at, now()),
      raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
        || '{"provider": "phone", "providers": ["phone"]}'::jsonb,
      updated_at = now()
    where u.id = p_id
      and (u.email is not null or u.phone is distinct from v_telephone or u.phone_confirmed_at is null);

    delete from auth.identities i where i.user_id = p_id and i.provider <> 'phone';

    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), p_id, p_id::text, 'phone',
      jsonb_build_object('sub', p_id::text, 'phone', v_telephone, 'phone_verified', true, 'email_verified', false),
      now(), now(), now()
    )
    on conflict (provider_id, provider) do update
      set identity_data = excluded.identity_data, updated_at = now();
  else
    update auth.users u set
      email = p_email,
      email_confirmed_at = coalesce(u.email_confirmed_at, now()),
      phone = null,
      phone_confirmed_at = null,
      raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
        || '{"provider": "email", "providers": ["email"]}'::jsonb,
      updated_at = now()
    where u.id = p_id
      and (u.email is distinct from p_email or u.phone is not null or u.email_confirmed_at is null);

    delete from auth.identities i where i.user_id = p_id and i.provider <> 'email';

    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), p_id, p_id::text, 'email',
      jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true, 'phone_verified', false),
      now(), now(), now()
    )
    on conflict (provider_id, provider) do update
      set identity_data = excluded.identity_data, updated_at = now();
  end if;
end $$;

-- Crée le compte de connexion et sa fiche, sans contrôle de droits :
-- sert à creer_compte ci-dessous, aux comptes de test et à la création
-- du tout premier administrateur depuis l'éditeur SQL du serveur.
create or replace function public.fn_creer_compte(
  p_role public.role_utilisateur,
  p_nom_complet text,
  p_mot_de_passe text,
  p_email text default null,
  p_telephone text default null,
  p_langue public.langue_app default 'fr',
  p_code_agent text default null,
  p_zone_id uuid default null,
  p_superviseur_id uuid default null,
  p_provisoire boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id constant uuid := gen_random_uuid();
  v_nom constant text := nullif(btrim(regexp_replace(coalesce(p_nom_complet, ''), '\s+', ' ', 'g')), '');
  v_email constant text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_telephone constant text := public.fn_normaliser_telephone(p_telephone);
  v_code text := nullif(upper(btrim(coalesce(p_code_agent, ''))), '');
  v_commercial constant boolean := p_role = 'commercial';
begin
  if v_commercial and v_code is null then
    v_code := public.fn_prochain_code_agent();
  end if;

  perform public.fn_verifier_mot_de_passe(p_mot_de_passe);
  perform public.fn_verifier_compte(null, p_role, v_nom, v_email, v_telephone, v_code, p_zone_id, p_superviseur_id);

  insert into auth.users (
    instance_id, id, aud, role, email, phone, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
    case when v_commercial then null else v_email end,
    case when v_commercial then substr(v_telephone, 2) end,
    extensions.crypt(p_mot_de_passe, extensions.gen_salt('bf', 10)),
    '{}'::jsonb, jsonb_build_object('nom_complet', v_nom), now(), now(),
    '', '', '', ''
  );

  -- La fiche vient d'être créée par le déclencheur trg_creer_profil.
  update public.profiles set
    role = p_role,
    actif = true,
    nom_complet = v_nom,
    telephone = v_telephone,
    langue = coalesce(p_langue, 'fr'),
    code_agent = case when v_commercial then v_code end,
    zone_id = p_zone_id,
    superviseur_id = case when v_commercial then p_superviseur_id end,
    mot_de_passe_provisoire = coalesce(p_provisoire, true)
  where id = v_id;

  perform public.fn_appliquer_identifiants(v_id, p_role, v_email, v_telephone);
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 4. Gestion des comptes depuis le tableau de bord
-- ---------------------------------------------------------------------

create or replace function public.prochain_code_agent() returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_siege() then
    raise exception 'Action réservée au siège' using errcode = '42501';
  end if;
  return public.fn_prochain_code_agent();
end $$;

create or replace function public.creer_compte(
  p_role public.role_utilisateur,
  p_nom_complet text,
  p_mot_de_passe text,
  p_email text default null,
  p_telephone text default null,
  p_langue public.langue_app default 'fr',
  p_code_agent text default null,
  p_zone_id uuid default null,
  p_superviseur_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform public.fn_exiger_gestion(p_role);
  return public.fn_creer_compte(
    p_role, p_nom_complet, p_mot_de_passe, p_email, p_telephone,
    p_langue, p_code_agent, p_zone_id, p_superviseur_id, true
  );
end $$;

-- p_role laissé vide = rôle inchangé. Seul l'administrateur change un rôle.
create or replace function public.modifier_compte(
  p_id uuid,
  p_nom_complet text,
  p_email text default null,
  p_telephone text default null,
  p_langue public.langue_app default 'fr',
  p_code_agent text default null,
  p_zone_id uuid default null,
  p_superviseur_id uuid default null,
  p_role public.role_utilisateur default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_fiche public.profiles%rowtype;
  v_role public.role_utilisateur;
  v_nom constant text := nullif(btrim(regexp_replace(coalesce(p_nom_complet, ''), '\s+', ' ', 'g')), '');
  v_email constant text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_telephone constant text := public.fn_normaliser_telephone(p_telephone);
  v_code text := nullif(upper(btrim(coalesce(p_code_agent, ''))), '');
begin
  select * into v_fiche from public.profiles where id = p_id for update;
  if not found then
    raise exception 'Ce compte est introuvable';
  end if;

  perform public.fn_exiger_gestion(v_fiche.role, v_fiche.deleted_at is not null);
  v_role := coalesce(p_role, v_fiche.role);
  if v_role <> v_fiche.role and not public.est_admin() then
    raise exception 'Seul un administrateur peut changer le rôle d''un compte' using errcode = '42501';
  end if;

  if v_role = 'commercial' then
    v_code := coalesce(v_code, v_fiche.code_agent, public.fn_prochain_code_agent());
  else
    v_code := v_fiche.code_agent; -- conservé : il préfixe d'anciens numéros
  end if;

  perform public.fn_verifier_compte(p_id, v_role, v_nom, v_email, v_telephone, v_code, p_zone_id, p_superviseur_id);

  update public.profiles set
    role = v_role,
    nom_complet = v_nom,
    telephone = v_telephone,
    langue = coalesce(p_langue, langue),
    code_agent = v_code,
    zone_id = p_zone_id,
    superviseur_id = case when v_role = 'commercial' then p_superviseur_id end
  where id = p_id;

  perform public.fn_appliquer_identifiants(p_id, v_role, v_email, v_telephone);

  -- Changement de rôle : l'utilisateur doit se reconnecter.
  if v_role <> v_fiche.role then
    delete from auth.sessions s where s.user_id = p_id;
  end if;
end $$;

-- Désactiver coupe l'accès aussitôt ; les données restent.
create or replace function public.activer_compte(p_id uuid, p_actif boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_fiche public.profiles%rowtype;
begin
  select * into v_fiche from public.profiles where id = p_id for update;
  if not found then
    raise exception 'Ce compte est introuvable';
  end if;
  perform public.fn_exiger_gestion(v_fiche.role, v_fiche.deleted_at is not null);
  if v_fiche.deleted_at is not null then
    raise exception 'Ce compte est dans la corbeille : restaurez-le d''abord';
  end if;

  update public.profiles set actif = coalesce(p_actif, false) where id = p_id;

  if not coalesce(p_actif, false) then
    delete from auth.sessions s where s.user_id = p_id;
  end if;
end $$;

-- Nouveau mot de passe provisoire, à changer à la prochaine connexion.
create or replace function public.reinitialiser_mot_de_passe(p_id uuid, p_mot_de_passe text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_fiche public.profiles%rowtype;
begin
  select * into v_fiche from public.profiles where id = p_id for update;
  if not found then
    raise exception 'Ce compte est introuvable';
  end if;
  perform public.fn_exiger_gestion(v_fiche.role, v_fiche.deleted_at is not null);
  if p_id = auth.uid() then
    raise exception 'Pour changer votre propre mot de passe, passez par « Mon profil »';
  end if;
  perform public.fn_verifier_mot_de_passe(p_mot_de_passe);

  update auth.users u set
    encrypted_password = extensions.crypt(p_mot_de_passe, extensions.gen_salt('bf', 10)),
    updated_at = now()
  where u.id = p_id;

  delete from auth.sessions s where s.user_id = p_id;

  -- Après la mise à jour ci-dessus, qui vient de lever le drapeau.
  update public.profiles set mot_de_passe_provisoire = true where id = p_id;
end $$;

-- Corbeille : administrateur uniquement. L'historique est conservé.
create or replace function public.archiver_compte(p_id uuid, p_archiver boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_trouve boolean;
begin
  if not public.est_admin() then
    raise exception 'La corbeille est réservée à l''administrateur' using errcode = '42501';
  end if;

  if coalesce(p_archiver, true) then
    update public.profiles set deleted_at = now(), actif = false
    where id = p_id and deleted_at is null;
    v_trouve := found;
    delete from auth.sessions s where s.user_id = p_id;
  else
    -- Restauré, mais encore désactivé : on le réactive ensuite si besoin.
    update public.profiles set deleted_at = null where id = p_id and deleted_at is not null;
    v_trouve := found;
  end if;

  if not v_trouve then
    raise exception 'Ce compte est introuvable';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 5. Objectifs mensuels des commerciaux
-- ---------------------------------------------------------------------
create table public.objectifs_commerciaux (
  id uuid primary key default gen_random_uuid(),
  commercial_id uuid not null references public.profiles (id) on delete cascade,
  mois date not null check (extract(day from mois) = 1), -- premier jour du mois
  chiffre_affaires numeric(14, 2) not null default 0 check (chiffre_affaires >= 0),
  visites integer not null default 0 check (visites >= 0),
  nouveaux_revendeurs integer not null default 0 check (nouveaux_revendeurs >= 0),
  fixe_par uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (commercial_id, mois)
);

create trigger trg_maj_updated_at before update on public.objectifs_commerciaux
  for each row execute function public.fn_maj_updated_at();
create index objectifs_commerciaux_updated_at_idx on public.objectifs_commerciaux (updated_at);
create trigger trg_journal after insert or update or delete on public.objectifs_commerciaux
  for each row execute function public.fn_journaliser();

alter table public.objectifs_commerciaux enable row level security;

-- Le siège fixe les objectifs ; chaque commercial voit les siens.
create policy objectifs_commerciaux_lecture on public.objectifs_commerciaux for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and commercial_id = (select auth.uid()))
  );
create policy objectifs_commerciaux_ajout on public.objectifs_commerciaux for insert to authenticated
  with check ((select public.est_siege()));
create policy objectifs_commerciaux_modification on public.objectifs_commerciaux for update to authenticated
  using ((select public.est_siege())) with check ((select public.est_siege()));
create policy objectifs_commerciaux_suppression on public.objectifs_commerciaux for delete to authenticated
  using ((select public.est_admin()));

-- ---------------------------------------------------------------------
-- 6. Synthèse par commercial (liste et fiche du tableau de bord)
-- ---------------------------------------------------------------------
-- Une ligne par commercial, avec ses chiffres du mois en cours. La vue
-- respecte les droits de celui qui la lit : le siège voit tout le monde,
-- un commercial ne voit que sa propre ligne.
create view public.commerciaux_synthese with (security_invoker = true) as
with bornes as (
  select
    j.jour,
    j.debut_mois,
    (j.debut_mois + interval '1 month')::date as fin_mois,
    j.debut_mois::timestamp at time zone 'Africa/Niamey' as debut_mois_le,
    (j.debut_mois + interval '1 month') at time zone 'Africa/Niamey' as fin_mois_le
  from (
    select public.aujourdhui() as jour,
           date_trunc('month', public.aujourdhui()::timestamp)::date as debut_mois
  ) j
)
select
  p.id,
  p.nom_complet,
  p.telephone,
  p.code_agent,
  p.langue,
  p.photo_url,
  p.actif,
  p.mot_de_passe_provisoire,
  p.created_at,
  p.deleted_at,
  p.zone_id,
  z.nom as zone_nom,
  zr.region_id,
  rg.nom as region_nom,
  p.superviseur_id,
  s.nom_complet as superviseur_nom,
  (jo.id is not null) as journee_en_cours,
  jo.debut_le as journee_debut_le,
  greatest(
    (select max(g.capture_le) from public.positions_gps g where g.agent_id = p.id),
    (select max(vi.arrivee_le) from public.visites vi where vi.agent_id = p.id and vi.deleted_at is null),
    (select max(ja.debut_le) from public.journees_agent ja where ja.agent_id = p.id and ja.deleted_at is null)
  ) as derniere_activite,
  b.debut_mois as mois,
  cmd.ca_jour,
  cmd.ca_mois,
  cmd.commandes_mois,
  vis.visites_mois,
  cmd.visites_avec_commande_mois,
  nv.nouveaux_revendeurs_mois,
  enc.encaissements_mois,
  o.chiffre_affaires as objectif_ca,
  o.visites as objectif_visites,
  o.nouveaux_revendeurs as objectif_nouveaux_revendeurs,
  coalesce(pf.nb_revendeurs, 0) as nb_revendeurs,
  coalesce(pf.creances, 0) as creances_portefeuille,
  coalesce(st.quantite, 0) as stock_embarque,
  coalesce(st.nb_produits, 0) as stock_produits,
  coalesce(esp.montant, 0) as especes_a_reverser
from public.profiles p
cross join bornes b
left join public.zones z on z.id = p.zone_id
left join public.zones_regions zr on zr.zone_id = p.zone_id
left join public.zones rg on rg.id = zr.region_id
left join public.profiles s on s.id = p.superviseur_id
left join public.journees_agent jo
  on jo.agent_id = p.id and jo.jour = b.jour and jo.fin_le is null and jo.deleted_at is null
left join public.objectifs_commerciaux o on o.commercial_id = p.id and o.mois = b.debut_mois
left join lateral (
  select
    coalesce(sum(c.montant_total) filter (where c.date_commande = b.jour), 0) as ca_jour,
    coalesce(sum(c.montant_total), 0) as ca_mois,
    count(*) as commandes_mois,
    count(distinct c.visite_id) as visites_avec_commande_mois
  from public.commandes c
  where c.agent_id = p.id and c.deleted_at is null and c.statut not in ('devis', 'annulee')
    and c.date_commande >= b.debut_mois and c.date_commande < b.fin_mois
) cmd on true
left join lateral (
  select count(*) as visites_mois
  from public.visites vi
  where vi.agent_id = p.id and vi.deleted_at is null
    and vi.arrivee_le >= b.debut_mois_le and vi.arrivee_le < b.fin_mois_le
) vis on true
left join lateral (
  select count(*) as nouveaux_revendeurs_mois
  from public.revendeurs r
  where r.cree_par = p.id and r.deleted_at is null
    and r.created_at >= b.debut_mois_le and r.created_at < b.fin_mois_le
) nv on true
left join lateral (
  select coalesce(sum(pa.montant), 0) as encaissements_mois
  from public.paiements pa
  where pa.encaisse_par = p.id and pa.deleted_at is null and pa.statut <> 'rejete'
    and pa.encaisse_le >= b.debut_mois_le and pa.encaisse_le < b.fin_mois_le
) enc on true
-- Portefeuille : ses revendeurs et ce qu'ils doivent encore.
left join (
  select r.commercial_id, count(*) as nb_revendeurs, sum(coalesce(cr.total_du, 0)) as creances
  from public.revendeurs r
  left join public.creances_revendeurs cr on cr.revendeur_id = r.id
  where r.deleted_at is null and r.commercial_id is not null
  group by r.commercial_id
) pf on pf.commercial_id = p.id
-- Stock embarqué non rendu.
left join (
  select sa.emplacement_id, sum(sa.quantite) as quantite,
         count(distinct sa.produit_id) filter (where sa.quantite <> 0) as nb_produits
  from public.stock_actuel sa
  where sa.type_emplacement = 'agent'
  group by sa.emplacement_id
) st on st.emplacement_id = p.id
-- Espèces encaissées, pas encore confirmées par le siège.
left join (
  select pa.encaisse_par, sum(pa.montant) as montant
  from public.paiements pa
  join public.modes_paiement mp on mp.code = pa.mode_code
  where pa.deleted_at is null and pa.statut = 'en_attente' and mp.type = 'especes'
  group by pa.encaisse_par
) esp on esp.encaisse_par = p.id
where p.role = 'commercial';

-- ---------------------------------------------------------------------
-- 7. Droits
-- ---------------------------------------------------------------------
revoke all on public.objectifs_commerciaux, public.commerciaux_synthese from public, anon, authenticated;
grant select, insert, update, delete on public.objectifs_commerciaux to authenticated;
grant select on public.commerciaux_synthese to authenticated;
grant all on public.objectifs_commerciaux, public.commerciaux_synthese to service_role;

-- Toute nouvelle fonction est fermée, puis on ouvre celles du tableau de bord.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'fn_suivre_identifiants', 'fn_normaliser_telephone', 'fn_prochain_code_agent', 'fn_exiger_gestion',
        'fn_verifier_mot_de_passe', 'fn_verifier_compte', 'fn_appliquer_identifiants', 'fn_creer_compte',
        'prochain_code_agent', 'creer_compte', 'modifier_compte', 'activer_compte',
        'reinitialiser_mot_de_passe', 'archiver_compte'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
  end loop;
end $$;

grant execute on function
  public.prochain_code_agent,
  public.creer_compte,
  public.modifier_compte,
  public.activer_compte,
  public.reinitialiser_mot_de_passe,
  public.archiver_compte
to authenticated;
