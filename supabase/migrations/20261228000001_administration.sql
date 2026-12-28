-- =====================================================================
-- Module 11 : administration (cahier, 3.1, 3.14 et 4.14)
-- =====================================================================
-- Zones, modes de paiement, réglages, journal d'activité et corbeille.
-- L'administrateur seul ; le journal se lit, il ne s'écrit jamais à la main.

-- ---------------------------------------------------------------------
-- 1. Zones : l'arbre région → département → commune → quartier
-- ---------------------------------------------------------------------
-- Régions et départements sont préchargés ; on ajoute des communes (sous
-- un département) et des quartiers (sous une commune). Une zone ne change
-- ni de niveau ni de place ; elle se renomme et se positionne. Elle ne va
-- à la corbeille que vide : ni sous-zone, ni revendeur, ni commercial.
create or replace function public.fn_preparer_zone() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_parent public.niveau_zone;
begin
  new.nom := btrim(regexp_replace(new.nom, '\s+', ' ', 'g'));
  if new.nom = '' then
    raise exception 'Donnez un nom à la zone' using errcode = '23514';
  end if;
  if (new.latitude is null) <> (new.longitude is null)
    or new.latitude not between 11 and 24 or new.longitude not between 0 and 16 then
    raise exception 'Position hors du Niger : vérifiez la latitude et la longitude' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      if not public.est_siege() then
        raise exception 'Seul le siège ajoute une zone' using errcode = '42501';
      end if;
      select z.niveau into v_parent from public.zones z where z.id = new.parent_id and z.deleted_at is null;
      if not ((new.niveau = 'commune' and v_parent = 'departement') or (new.niveau = 'quartier' and v_parent = 'commune')) then
        raise exception 'On ajoute une commune dans un département, ou un quartier dans une commune' using errcode = '23514';
      end if;
    end if;
    return new;
  end if;

  if new.niveau <> old.niveau or new.parent_id is distinct from old.parent_id then
    raise exception 'Une zone ne change ni de niveau ni de place dans l''arbre' using errcode = '23514';
  end if;

  if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null then
    if not public.est_admin() then
      raise exception 'Seul l''administrateur met à la corbeille ou en sort' using errcode = '42501';
    end if;
    if new.deleted_at is not null then
      if old.niveau in ('region', 'departement') then
        raise exception 'Les régions et départements du Niger ne vont pas à la corbeille' using errcode = '23514';
      end if;
      if exists (select 1 from public.zones z where z.parent_id = old.id and z.deleted_at is null)
        or exists (select 1 from public.revendeurs r where r.zone_id = old.id and r.deleted_at is null)
        or exists (select 1 from public.profiles p where p.zone_id = old.id and p.deleted_at is null) then
        raise exception 'Cette zone contient encore des quartiers, des revendeurs ou des commerciaux' using errcode = '23514';
      end if;
    elsif exists (select 1 from public.zones z where z.id = old.parent_id and z.deleted_at is not null) then
      raise exception 'Sortez d''abord de la corbeille la zone qui la contient' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger trg_preparer_zone before insert or update on public.zones
  for each row execute function public.fn_preparer_zone();

-- Les zones avec leur parent, leur région et ce qu'elles contiennent.
create view public.zones_arbre with (security_invoker = true) as
select
  z.id, z.parent_id, z.niveau, z.nom, z.code, z.latitude, z.longitude, z.deleted_at,
  zr.region_id,
  (select count(*) from public.zones e where e.parent_id = z.id and e.deleted_at is null) as nb_sous_zones,
  (select count(*) from public.revendeurs r where r.zone_id = z.id and r.deleted_at is null) as nb_revendeurs,
  (select count(*) from public.profiles p where p.zone_id = z.id and p.deleted_at is null) as nb_comptes
from public.zones z
left join public.zones_regions zr on zr.zone_id = z.id;

-- ---------------------------------------------------------------------
-- 2. Modes de paiement : un libellé, un code stable, un au moins actif
-- ---------------------------------------------------------------------
create or replace function public.fn_preparer_mode_paiement() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.libelle := btrim(new.libelle);
  if new.libelle = '' then
    raise exception 'Donnez un nom au mode de paiement' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    new.code := lower(btrim(new.code));
    if new.code !~ '^[a-z][a-z0-9_]{1,29}$' then
      raise exception 'Code du mode : lettres minuscules, chiffres et « _ », 2 à 30 caractères' using errcode = '23514';
    end if;
  elsif new.code <> old.code then
    raise exception 'Le code d''un mode de paiement ne change pas' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_preparer_mode_paiement before insert or update on public.modes_paiement
  for each row execute function public.fn_preparer_mode_paiement();

-- Après coup : il reste toujours un mode actif.
create or replace function public.fn_garder_un_mode() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.modes_paiement m where m.actif) then
    raise exception 'Gardez au moins un mode de paiement actif' using errcode = '23514';
  end if;
  return null;
end $$;

create trigger trg_garder_un_mode after update or delete on public.modes_paiement
  for each statement execute function public.fn_garder_un_mode();

-- ---------------------------------------------------------------------
-- 3. Réglages : valeurs contrôlées, logo de l'entreprise
-- ---------------------------------------------------------------------
-- Le logo est gardé en image intégrée (data:image/…), 300 Ko au plus :
-- les documents l'affichent même sans service de stockage.
insert into public.parametres (cle, valeur, description) values
  ('entreprise_logo', '""', 'Logo de l''entreprise sur les documents (image intégrée)')
on conflict (cle) do nothing;

create or replace function public.fn_verifier_parametre() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_bornes constant jsonb := '{
    "revendeur_inactif_jours": [7, 365], "peremption_alerte_jours": [1, 365],
    "gps_intervalle_minutes": [1, 120], "visite_distance_max_m": [20, 5000],
    "relance_jours_avant": [0, 30], "relance_intervalle_jours": [1, 60]
  }';
  v_nombre numeric;
  v_texte text;
begin
  if v_bornes ? new.cle then
    if jsonb_typeof(new.valeur) <> 'number' then
      raise exception 'Ce réglage est un nombre' using errcode = '23514';
    end if;
    v_nombre := (new.valeur #>> '{}')::numeric;
    if v_nombre <> trunc(v_nombre)
      or v_nombre < (v_bornes -> new.cle ->> 0)::numeric or v_nombre > (v_bornes -> new.cle ->> 1)::numeric then
      raise exception 'Valeur hors limites : entre % et %', v_bornes -> new.cle ->> 0, v_bornes -> new.cle ->> 1
        using errcode = '23514';
    end if;
  elsif new.cle like 'entreprise\_%' or new.cle like 'relance\_modele\_%' then
    if jsonb_typeof(new.valeur) <> 'string' then
      raise exception 'Ce réglage est un texte' using errcode = '23514';
    end if;
    v_texte := new.valeur #>> '{}';
    if new.cle = 'entreprise_logo' then
      if v_texte <> '' and (v_texte !~ '^data:image/(png|jpeg|webp);base64,' or length(v_texte) > 400000) then
        raise exception 'Logo : une image PNG, JPEG ou WebP de 300 Ko au plus' using errcode = '23514';
      end if;
    elsif new.cle = 'entreprise_nom' and btrim(v_texte) = '' then
      raise exception 'Le nom de l''entreprise ne peut pas être vide' using errcode = '23514';
    elsif length(v_texte) > 1000 then
      raise exception 'Texte trop long (1 000 caractères au plus)' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger trg_verifier_parametre before insert or update on public.parametres
  for each row execute function public.fn_verifier_parametre();

-- ---------------------------------------------------------------------
-- 4. Journal d'activité, lisible : qui, quand, quoi, avant / après
-- ---------------------------------------------------------------------
create view public.journal_liste with (security_invoker = true) as
select
  j.id, j.created_at, j.action, j.table_nom, j.enregistrement_id, j.utilisateur_id,
  u.nom_complet as utilisateur_nom, u.role as utilisateur_role,
  coalesce(j.apres ->> 'numero', j.avant ->> 'numero', j.apres ->> 'nom_complet', j.avant ->> 'nom_complet',
           j.apres ->> 'nom', j.avant ->> 'nom', j.apres ->> 'libelle', j.avant ->> 'libelle',
           j.apres ->> 'cle', j.avant ->> 'cle', j.apres ->> 'numero_lot', j.avant ->> 'numero_lot') as libelle,
  j.avant, j.apres
from public.journal_activite j
left join public.profiles u on u.id = j.utilisateur_id;

-- ---------------------------------------------------------------------
-- 5. Corbeille : tout ce qui a été retiré des écrans, au même endroit
-- ---------------------------------------------------------------------
create view public.corbeille with (security_invoker = true) as
select x.type, x.id, x.libelle, x.detail, x.deleted_at,
  (select u.nom_complet from public.journal_activite j join public.profiles u on u.id = j.utilisateur_id
   where j.table_nom = x.table_nom and j.enregistrement_id = x.id::text and j.action = 'UPDATE'
     and j.apres ->> 'deleted_at' is not null and j.avant ->> 'deleted_at' is null
   order by j.created_at desc limit 1) as supprime_par
from (
  select 'revendeur' as type, 'revendeurs' as table_nom, r.id, r.nom as libelle, r.code as detail, r.deleted_at
  from public.revendeurs r where r.deleted_at is not null
  union all
  select 'compte', 'profiles', p.id, p.nom_complet, p.role::text, p.deleted_at
  from public.profiles p where p.deleted_at is not null
  union all
  select 'produit', 'produits', p.id, p.nom, p.code, p.deleted_at
  from public.produits p where p.deleted_at is not null
  union all
  select 'categorie', 'categories_produit', c.id, c.nom, null, c.deleted_at
  from public.categories_produit c where c.deleted_at is not null
  union all
  select 'promotion', 'promotions', p.id, p.nom, null, p.deleted_at
  from public.promotions p where p.deleted_at is not null
  union all
  select 'zone', 'zones', z.id, z.nom, z.niveau::text, z.deleted_at
  from public.zones z where z.deleted_at is not null
  union all
  select 'entrepot', 'entrepots', e.id, e.nom, null, e.deleted_at
  from public.entrepots e where e.deleted_at is not null
) x;

-- Tables de la corbeille, par type.
create or replace function public.fn_table_corbeille(p_type text) returns text
language sql immutable set search_path = '' as $$
  select case p_type
    when 'revendeur' then 'revendeurs' when 'compte' then 'profiles' when 'produit' then 'produits'
    when 'categorie' then 'categories_produit' when 'promotion' then 'promotions'
    when 'zone' then 'zones' when 'entrepot' then 'entrepots'
  end
$$;

-- Sortir de la corbeille : les règles de chaque table s'appliquent.
create or replace function public.restaurer(p_type text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_table constant text := public.fn_table_corbeille(p_type);
  v_nombre int;
begin
  if not public.est_admin() then
    raise exception 'Seul l''administrateur sort un élément de la corbeille' using errcode = '42501';
  end if;
  if v_table is null then
    raise exception 'Type d''élément inconnu' using errcode = '22023';
  end if;
  if p_type = 'compte' then
    perform public.archiver_compte(p_id, false);
    return;
  end if;
  execute format('update public.%I set deleted_at = null where id = $1 and deleted_at is not null', v_table) using p_id;
  get diagnostics v_nombre = row_count;
  if v_nombre = 0 then
    raise exception 'Cet élément n''est pas dans la corbeille' using errcode = '23514';
  end if;
end $$;

-- Effacer pour de bon : seulement ce qui n'a laissé aucune trace (vente,
-- visite, paiement, mouvement…). Sinon il reste dans la corbeille, pour
-- l'historique. La suppression elle-même est gardée par le journal.
create or replace function public.supprimer_definitivement(p_type text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_table constant text := public.fn_table_corbeille(p_type);
  v_nombre int;
begin
  if not public.est_admin() then
    raise exception 'Seul l''administrateur supprime définitivement' using errcode = '42501';
  end if;
  if v_table is null then
    raise exception 'Type d''élément inconnu' using errcode = '22023';
  end if;
  if p_id = auth.uid() then
    raise exception 'Vous ne pouvez pas supprimer votre propre compte' using errcode = '23514';
  end if;
  execute format('select count(*) from public.%I where id = $1 and deleted_at is not null', v_table) into v_nombre using p_id;
  if v_nombre = 0 then
    raise exception 'Mettez d''abord l''élément à la corbeille' using errcode = '23514';
  end if;
  -- Une zone vide de tout : ni revendeur, ni compte, même à la corbeille.
  if p_type = 'zone' and (
    exists (select 1 from public.zones z where z.parent_id = p_id)
    or exists (select 1 from public.revendeurs r where r.zone_id = p_id)
    or exists (select 1 from public.profiles p where p.zone_id = p_id)
    or exists (select 1 from public.entrepots e where e.zone_id = p_id)
    or exists (select 1 from public.promotions pr where pr.zone_id = p_id)
  ) then
    raise exception 'Cette zone a servi (revendeurs, comptes, promotions…) : elle reste dans la corbeille' using errcode = '23514';
  end if;
  begin
    if p_type = 'compte' then
      -- Le compte de connexion part avec sa fiche.
      if exists (select 1 from public.journal_activite j where j.utilisateur_id = p_id) then
        raise foreign_key_violation;
      end if;
      delete from public.profiles where id = p_id;
      delete from auth.users where id = p_id;
    else
      execute format('delete from public.%I where id = $1', v_table) using p_id;
    end if;
  exception when foreign_key_violation then
    raise exception 'Cet élément a servi (ventes, visites, paiements, stock…) : il reste dans la corbeille pour garder l''historique'
      using errcode = '23514';
  end;
end $$;

-- ---------------------------------------------------------------------
-- 6. Droits
-- ---------------------------------------------------------------------
revoke all on public.zones_arbre, public.journal_liste, public.corbeille from public, anon, authenticated;
grant select on public.zones_arbre, public.journal_liste, public.corbeille to authenticated;
grant all on public.zones_arbre, public.journal_liste, public.corbeille to service_role;

revoke all on function
  public.fn_preparer_zone(),
  public.fn_preparer_mode_paiement(),
  public.fn_garder_un_mode(),
  public.fn_verifier_parametre(),
  public.fn_table_corbeille(text)
from public, anon, authenticated;
grant execute on function
  public.fn_preparer_zone(),
  public.fn_preparer_mode_paiement(),
  public.fn_garder_un_mode(),
  public.fn_verifier_parametre(),
  public.fn_table_corbeille(text)
to service_role;

revoke all on function public.restaurer(text, uuid), public.supprimer_definitivement(text, uuid) from public, anon;
grant execute on function public.restaurer(text, uuid), public.supprimer_definitivement(text, uuid) to authenticated, service_role;
