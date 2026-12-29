-- =====================================================================
-- Module 14 : branchements externes (cahier, 3.9, 3.10, 5.3 et 7.3)
-- =====================================================================
-- Envoi automatique des relances par SMS et WhatsApp, vérification
-- automatique du Mobile Money, relevé consultable par le revendeur.
-- Tout est éteint par défaut : l'administrateur allume chaque branchement
-- dans les réglages, une fois le contrat signé et le fournisseur branché
-- (fonctions Edge, supabase/functions). Tant que rien n'est branché, les
-- relances se font en un clic depuis le tableau de bord, comme avant.
-- Aucune clé ici : elles restent dans les secrets des fonctions Edge, qui
-- appellent la base avec le rôle service_role.

-- ---------------------------------------------------------------------
-- 1. Réglages : un interrupteur par branchement, tous éteints
-- ---------------------------------------------------------------------
insert into public.parametres (cle, valeur, description) values
  ('integration_sms', 'false', 'Relances envoyées automatiquement par SMS (fournisseur SMS branché)'),
  ('integration_whatsapp', 'false', 'Relances envoyées automatiquement par WhatsApp (fournisseur WhatsApp branché)'),
  ('integration_mobile_money', 'false', 'Encaissement Mobile Money confirmé automatiquement quand l''opérateur le notifie'),
  ('integration_consultation', 'false', 'Lien de consultation du relevé, envoyé par le siège à chaque revendeur'),
  ('integration_consultation_jours', '90', 'Un lien de consultation reste valable ce nombre de jours')
on conflict (cle) do nothing;

create or replace function public.fn_verifier_parametre_integration() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_jours numeric;
begin
  if new.cle in ('integration_sms', 'integration_whatsapp', 'integration_mobile_money', 'integration_consultation')
    and jsonb_typeof(new.valeur) <> 'boolean' then
    raise exception 'Ce réglage est « oui » ou « non »' using errcode = '23514';
  end if;
  if new.cle = 'integration_consultation_jours' then
    if jsonb_typeof(new.valeur) <> 'number' then
      raise exception 'Ce réglage est un nombre' using errcode = '23514';
    end if;
    v_jours := (new.valeur #>> '{}')::numeric;
    if v_jours <> trunc(v_jours) or v_jours not between 1 and 365 then
      raise exception 'Valeur hors limites : entre 1 et 365' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger trg_verifier_parametre_integration before insert or update on public.parametres
  for each row when (new.cle like 'integration\_%')
  execute function public.fn_verifier_parametre_integration();

-- Vrai si l'administrateur a allumé ce branchement.
create or replace function public.fn_integration_active(p_cle text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select p.valeur = 'true'::jsonb from public.parametres p where p.cle = p_cle), false)
$$;

-- TX 123-a → TX123-A : la référence saisie par le commercial et celle de
-- l'opérateur se comparent sans les espaces ni la casse.
create or replace function public.fn_reference_normalisee(p_reference text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(p_reference, '\s', '', 'g'))
$$;

-- ---------------------------------------------------------------------
-- 2. Envoi automatique des relances (SMS, WhatsApp)
-- ---------------------------------------------------------------------
-- La fonction Edge « envoyer-relances » passe régulièrement : elle prend
-- les relances à envoyer, les confie au fournisseur, puis note le
-- résultat. Une relance prise ne l'est pas une deuxième fois par un envoi
-- lancé en même temps ; si rien n'est noté dans les 15 minutes (coupure),
-- elle est reprise.
alter table public.relances
  add column envoi_pris_le timestamptz,
  add column envoi_essais integer not null default 0;

-- Les relances échues des canaux allumés ET branchés (p_canaux : ceux pour
-- lesquels la fonction Edge a un fournisseur). Avec ce qu'il faut pour un
-- modèle de message WhatsApp (nom, numéro, montant, échéance).
create or replace function public.fn_relances_a_envoyer(p_canaux text[], p_limite integer default 50)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_canaux public.canal_relance[];
  v_resultat jsonb;
begin
  select coalesce(array_agg(distinct c::public.canal_relance), '{}') into v_canaux
  from unnest(p_canaux) c
  where c in ('sms', 'whatsapp') and public.fn_integration_active('integration_' || c);
  if cardinality(v_canaux) = 0 then
    return '[]'::jsonb;
  end if;

  with prises as (
    select x.id from public.relances x
    join public.revendeurs r on r.id = x.revendeur_id and r.deleted_at is null
    where x.statut = 'planifiee' and x.canal = any (v_canaux) and x.planifiee_le <= now()
      and (x.envoi_pris_le is null or x.envoi_pris_le < now() - interval '15 minutes')
    order by x.planifiee_le
    limit least(greatest(coalesce(p_limite, 50), 1), 200)
    for update of x skip locked
  ), maj as (
    update public.relances x set envoi_pris_le = now(), envoi_essais = x.envoi_essais + 1
    from prises where x.id = prises.id
    returning x.id, x.canal, x.destinataire, x.message, x.revendeur_id, x.commande_id, x.planifiee_le
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'canal', m.canal,
    'destinataire', m.destinataire,
    'message', m.message,
    'langue', r.langue,
    'revendeur_nom', r.nom,
    'commande_numero', c.numero,
    'reste_du', case when c.id is not null then c.montant_total - c.montant_paye end,
    'date_echeance', c.date_echeance,
    'jours_retard', case when c.date_echeance is not null then greatest(public.aujourdhui() - c.date_echeance, 0) end,
    'avant_echeance', coalesce(m.planifiee_le::date < c.date_echeance, false)
  ) order by m.planifiee_le), '[]'::jsonb)
  into v_resultat
  from maj m
  join public.revendeurs r on r.id = m.revendeur_id
  left join public.commandes c on c.id = m.commande_id;
  return v_resultat;
end $$;

-- Le fournisseur a accepté le message (sa référence est gardée), ou l'a
-- refusé. Une panne passagère (p_definitif = false) laisse la relance à
-- envoyer : elle est reprise au passage suivant, 3 essais au plus.
-- Renvoie le statut de la relance après coup.
create or replace function public.fn_resultat_envoi_relance(
  p_relance uuid, p_envoyee boolean, p_reference text default null, p_erreur text default null, p_definitif boolean default true
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_erreur constant text := left(coalesce(nullif(btrim(p_erreur), ''), 'Refusé par le fournisseur'), 500);
begin
  select x.statut, x.envoi_essais into v from public.relances x where x.id = p_relance for update;
  if not found then
    raise exception 'Relance introuvable' using errcode = '22023';
  end if;
  -- Payée, annulée ou envoyée à la main pendant l'envoi : on n'y touche plus.
  if v.statut <> 'planifiee' then
    return v.statut::text;
  end if;

  if p_envoyee then
    update public.relances
    set statut = 'envoyee', envoyee_le = now(), reference_fournisseur = nullif(btrim(p_reference), ''),
        erreur = null, envoi_pris_le = null
    where id = p_relance;
    return 'envoyee';
  end if;
  if not coalesce(p_definitif, true) and v.envoi_essais < 3 then
    update public.relances set erreur = v_erreur where id = p_relance;
    return 'planifiee';
  end if;
  update public.relances set statut = 'echouee', erreur = v_erreur, envoi_pris_le = null where id = p_relance;
  return 'echouee';
end $$;

-- ---------------------------------------------------------------------
-- 3. Vérification automatique du Mobile Money
-- ---------------------------------------------------------------------
-- L'opérateur prévient Makisha à chaque transaction reçue (fonction Edge
-- « notification-mobile-money », signature vérifiée). La notification est
-- gardée telle quelle, puis rapprochée de l'encaissement saisi par le
-- commercial (même mode, même référence) : tout correspond, il est
-- confirmé ; sinon elle reste « non rapprochée » et le siège la voit.
-- Jamais de confirmation si le montant diffère, jamais deux fois.
create type public.statut_notification_paiement as enum ('recue', 'rapprochee', 'non_rapprochee', 'doublon', 'classee');

create table public.notifications_mobile_money (
  id uuid primary key default gen_random_uuid(),
  operateur text not null, -- adaptateur qui l'a reçue : airtel, moov…
  identifiant_operateur text, -- numéro de la notification chez l'opérateur (renvois)
  mode_code text not null references public.modes_paiement (code) on update cascade,
  reference_transaction text not null,
  montant numeric(14, 2) not null check (montant > 0),
  telephone text, -- numéro du payeur
  effectuee_le timestamptz, -- heure de la transaction chez l'opérateur
  contenu jsonb not null default '{}', -- le message reçu, tel quel
  statut public.statut_notification_paiement not null default 'recue',
  motif text, -- pourquoi elle n'est pas rapprochée
  paiement_id uuid references public.paiements (id) on delete set null,
  traitee_le timestamptz,
  classee_par uuid references public.profiles (id) on delete set null,
  recue_le timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Une notification renvoyée par l'opérateur n'est gardée qu'une fois.
create unique index notifications_mobile_money_renvoi
  on public.notifications_mobile_money (operateur, identifiant_operateur) where identifiant_operateur is not null;
create index on public.notifications_mobile_money (mode_code, reference_transaction);
create index on public.notifications_mobile_money (statut, recue_le desc);
create index on public.notifications_mobile_money (paiement_id);

create trigger trg_maj_updated_at before update on public.notifications_mobile_money
  for each row execute function public.fn_maj_updated_at();

-- Rapprocher une notification. Renvoie son statut.
create or replace function public.fn_rapprocher_notification_mobile_money(p_notification uuid)
returns public.statut_notification_paiement
language plpgsql security definer set search_path = '' as $$
declare
  n record;
  p record;
  v_doublon uuid;
  v_statut public.statut_notification_paiement := 'non_rapprochee';
  v_motif text;
begin
  select x.* into n from public.notifications_mobile_money x where x.id = p_notification for update;
  if n.id is null then
    raise exception 'Notification introuvable' using errcode = '22023';
  end if;
  if n.statut in ('rapprochee', 'doublon', 'classee') then
    return n.statut;
  end if;
  if not public.fn_integration_active('integration_mobile_money') then
    update public.notifications_mobile_money
    set statut = 'non_rapprochee', motif = 'Vérification automatique éteinte (réglages)', traitee_le = now()
    where id = n.id;
    return 'non_rapprochee';
  end if;

  -- L'encaissement saisi avec cette référence (un non rejeté d'abord),
  -- verrouillé : deux notifications simultanées ne le confirment pas deux fois.
  select x.id, x.numero, x.montant, x.statut, x.telephone_payeur into p
  from public.paiements x
  where x.deleted_at is null and x.mode_code = n.mode_code
    and public.fn_reference_normalisee(x.reference_transaction) = public.fn_reference_normalisee(n.reference_transaction)
  order by x.statut = 'rejete', x.encaisse_le desc
  limit 1
  for update;

  -- La même transaction a déjà été rapprochée : c'est un renvoi.
  select x.paiement_id into v_doublon
  from public.notifications_mobile_money x
  where x.id <> n.id and x.statut = 'rapprochee' and x.mode_code = n.mode_code
    and public.fn_reference_normalisee(x.reference_transaction) = public.fn_reference_normalisee(n.reference_transaction)
  limit 1;
  if found then
    update public.notifications_mobile_money
    set statut = 'doublon', motif = 'Transaction déjà reçue', paiement_id = v_doublon, traitee_le = now()
    where id = n.id;
    return 'doublon';
  end if;

  if p.id is null then
    v_motif := 'Aucun encaissement saisi avec cette référence';
  elsif p.statut = 'rejete' then
    v_motif := 'L''encaissement ' || coalesce(p.numero, '') || ' a été rejeté par le siège : à revoir';
  elsif p.montant <> n.montant then
    v_motif := 'Montant différent : ' || public.fn_texte_montant(n.montant) || ' reçus par l''opérateur, '
      || public.fn_texte_montant(p.montant) || ' saisis';
  elsif right(regexp_replace(coalesce(p.telephone_payeur, ''), '\D', '', 'g'), 8) <> ''
    and right(regexp_replace(coalesce(n.telephone, ''), '\D', '', 'g'), 8) <> ''
    and right(regexp_replace(p.telephone_payeur, '\D', '', 'g'), 8) <> right(regexp_replace(n.telephone, '\D', '', 'g'), 8) then
    v_motif := 'Téléphone du payeur différent de celui saisi';
  else
    v_statut := 'rapprochee';
    if p.statut = 'en_attente' then
      -- Sans utilisateur connecté : « confirmé par » reste vide.
      update public.paiements set statut = 'confirme' where id = p.id;
    else
      v_motif := 'Déjà confirmé par le siège';
    end if;
  end if;

  update public.notifications_mobile_money
  set statut = v_statut, motif = v_motif, paiement_id = p.id, traitee_le = now()
  where id = n.id;
  return v_statut;
end $$;

-- Une notification reçue de la fonction Edge : gardée puis rapprochée.
-- p : operateur, identifiant_operateur, mode_code, reference_transaction,
-- montant, telephone, effectuee_le, contenu. Renvoie {id, statut, renvoi}.
create or replace function public.fn_recevoir_notification_mobile_money(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_operateur constant text := lower(nullif(btrim(p ->> 'operateur'), ''));
  v_identifiant constant text := nullif(btrim(p ->> 'identifiant_operateur'), '');
  v_reference constant text := nullif(btrim(p ->> 'reference_transaction'), '');
  v_montant numeric;
  v_effectuee timestamptz;
  v_id uuid;
  v_statut public.statut_notification_paiement;
begin
  if v_operateur is null then
    raise exception 'Opérateur manquant' using errcode = '22023';
  end if;
  if not exists (select 1 from public.modes_paiement m where m.code = p ->> 'mode_code' and m.reference_obligatoire) then
    raise exception 'Mode de paiement inconnu ou sans référence de transaction' using errcode = '22023';
  end if;
  if v_reference is null then
    raise exception 'Référence de transaction manquante' using errcode = '22023';
  end if;
  v_montant := case when jsonb_typeof(p -> 'montant') = 'number' then (p ->> 'montant')::numeric end;
  if v_montant is null or v_montant <= 0 then
    raise exception 'Montant invalide' using errcode = '22023';
  end if;
  -- Une heure illisible n'empêche pas de garder la notification.
  begin
    v_effectuee := nullif(p ->> 'effectuee_le', '')::timestamptz;
  exception when others then
    v_effectuee := null;
  end;

  insert into public.notifications_mobile_money
    (operateur, identifiant_operateur, mode_code, reference_transaction, montant, telephone, effectuee_le, contenu)
  values (
    v_operateur, v_identifiant, p ->> 'mode_code', v_reference, v_montant,
    nullif(btrim(p ->> 'telephone'), ''), v_effectuee,
    coalesce(p -> 'contenu', '{}'::jsonb)
  )
  on conflict (operateur, identifiant_operateur) where identifiant_operateur is not null do nothing
  returning id into v_id;

  -- La même notification renvoyée par l'opérateur : rien de plus.
  if v_id is null then
    select x.id, x.statut into v_id, v_statut from public.notifications_mobile_money x
    where x.operateur = v_operateur and x.identifiant_operateur = v_identifiant;
    return jsonb_build_object('id', v_id, 'statut', v_statut, 'renvoi', true);
  end if;
  v_statut := public.fn_rapprocher_notification_mobile_money(v_id);
  return jsonb_build_object('id', v_id, 'statut', v_statut, 'renvoi', false);
end $$;

-- La notification arrive souvent avant l'encaissement (le commercial
-- envoie ses saisies quand le réseau revient) : toutes les 10 minutes, les
-- notifications de la semaine encore non rapprochées sont réessayées.
create or replace function public.fn_rapprocher_notifications_en_attente() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_nombre int := 0;
begin
  if not public.fn_integration_active('integration_mobile_money') then
    return 0;
  end if;
  for v_id in
    select x.id from public.notifications_mobile_money x
    where x.statut in ('recue', 'non_rapprochee') and x.recue_le > now() - interval '7 days'
    order by x.recue_le
  loop
    if public.fn_rapprocher_notification_mobile_money(v_id) in ('rapprochee', 'doublon') then
      v_nombre := v_nombre + 1;
    end if;
  end loop;
  return v_nombre;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $cron$select cron.schedule('makisha-rapprochement-mobile-money', '*/10 * * * *',
      'select public.fn_rapprocher_notifications_en_attente()')$cron$;
  end if;
end $$;

-- Le siège a traité une notification non rapprochée (encaissement
-- confirmé à la main, erreur de l'opérateur…) : elle quitte la liste.
create or replace function public.classer_notification_mobile_money(p_notification uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_siege() then
    raise exception 'Seul le siège traite les notifications des opérateurs' using errcode = '42501';
  end if;
  update public.notifications_mobile_money
  set statut = 'classee', classee_par = auth.uid(), traitee_le = now()
  where id = p_notification and statut in ('recue', 'non_rapprochee');
  if not found then
    raise exception 'Cette notification est déjà traitée' using errcode = '23514';
  end if;
end $$;

create view public.notifications_mobile_money_liste with (security_invoker = true) as
select
  n.id,
  n.operateur,
  n.mode_code,
  m.libelle as mode_libelle,
  n.reference_transaction,
  n.montant,
  n.telephone,
  n.effectuee_le,
  n.recue_le,
  n.statut,
  n.motif,
  n.paiement_id,
  p.numero as paiement_numero,
  p.montant as paiement_montant,
  p.statut as paiement_statut,
  p.revendeur_id,
  r.nom as revendeur_nom,
  n.traitee_le,
  c.nom_complet as classee_par_nom
from public.notifications_mobile_money n
join public.modes_paiement m on m.code = n.mode_code
left join public.paiements p on p.id = n.paiement_id
left join public.revendeurs r on r.id = p.revendeur_id
left join public.profiles c on c.id = n.classee_par;

-- ---------------------------------------------------------------------
-- 4. Relevé consultable par le revendeur, sans compte
-- ---------------------------------------------------------------------
-- Le siège crée un lien secret pour un revendeur et le lui envoie
-- (WhatsApp). Le jeton est montré une seule fois : la base n'en garde que
-- l'empreinte. Un lien expire, se révoque, et un nouveau remplace l'ancien.
create table public.liens_consultation (
  id uuid primary key default gen_random_uuid(),
  revendeur_id uuid not null references public.revendeurs (id) on delete cascade,
  jeton_hache text not null unique, -- empreinte SHA-256 du jeton
  expire_le timestamptz not null,
  revoque_le timestamptz,
  revoque_par uuid references public.profiles (id) on delete set null,
  derniere_consultation_le timestamptz,
  nb_consultations integer not null default 0,
  cree_par uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index liens_consultation_un_actif on public.liens_consultation (revendeur_id) where revoque_le is null;

create trigger trg_maj_updated_at before update on public.liens_consultation
  for each row execute function public.fn_maj_updated_at();

create or replace function public.fn_empreinte_jeton(p_jeton text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_jeton, 'UTF8')), 'hex')
$$;

-- Nouveau lien : renvoie {id, jeton, expire_le}. Le jeton n'est plus
-- jamais lisible ensuite.
create or replace function public.creer_lien_consultation(p_revendeur uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_jours constant int := coalesce(
    (select (p.valeur #>> '{}')::int from public.parametres p where p.cle = 'integration_consultation_jours'), 90);
  v_jeton text;
  v_id uuid;
  v_expire timestamptz;
begin
  if not public.est_siege() then
    raise exception 'Seul le siège crée un lien de consultation' using errcode = '42501';
  end if;
  if not public.fn_integration_active('integration_consultation') then
    raise exception 'Les liens de consultation ne sont pas activés : l''administrateur les allume dans les réglages'
      using errcode = '23514';
  end if;
  if not exists (select 1 from public.revendeurs r where r.id = p_revendeur and r.deleted_at is null) then
    raise exception 'Revendeur introuvable' using errcode = '23514';
  end if;

  update public.liens_consultation set revoque_le = now(), revoque_par = auth.uid()
  where revendeur_id = p_revendeur and revoque_le is null;
  -- 32 octets tirés au hasard (256 bits) : impossible à deviner, même
  -- par des millions d'essais.
  v_jeton := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.liens_consultation (revendeur_id, jeton_hache, expire_le)
  values (p_revendeur, public.fn_empreinte_jeton(v_jeton), now() + make_interval(days => v_jours))
  returning id, expire_le into v_id, v_expire;
  return jsonb_build_object('id', v_id, 'jeton', v_jeton, 'expire_le', v_expire);
end $$;

-- Révoquer le lien d'un revendeur. Renvoie le nombre de liens révoqués.
create or replace function public.revoquer_lien_consultation(p_revendeur uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_nombre int;
begin
  if not public.est_siege() then
    raise exception 'Seul le siège révoque un lien de consultation' using errcode = '42501';
  end if;
  update public.liens_consultation set revoque_le = now(), revoque_par = auth.uid()
  where revendeur_id = p_revendeur and revoque_le is null;
  get diagnostics v_nombre = row_count;
  return v_nombre;
end $$;

create view public.liens_consultation_liste with (security_invoker = true) as
select
  l.id,
  l.revendeur_id,
  l.expire_le,
  l.revoque_le,
  (l.revoque_le is null and l.expire_le > now()) as actif,
  l.derniere_consultation_le,
  l.nb_consultations,
  l.cree_par,
  p.nom_complet as cree_par_nom,
  l.created_at
from public.liens_consultation l
left join public.profiles p on p.id = l.cree_par;

-- Le relevé d'un revendeur, pour la page publique /releve/:jeton (sans
-- connexion). Seulement : son nom, ses commandes non soldées, ses derniers
-- encaissements. Rien d'autre (ni plafond de crédit, ni commercial, ni
-- autre revendeur). Toujours la même réponse vide, quelle que soit la
-- raison du refus (jeton inconnu, révoqué, expiré, relevés éteints) :
-- essayer des jetons au hasard n'apprend rien.
create or replace function public.releve_revendeur(p_jeton text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_lien record;
begin
  if p_jeton is null or p_jeton !~ '^[A-Za-z0-9_-]{43}$' or not public.fn_integration_active('integration_consultation') then
    return null;
  end if;
  select l.id, l.revendeur_id, l.expire_le into v_lien
  from public.liens_consultation l
  join public.revendeurs r on r.id = l.revendeur_id and r.deleted_at is null
  where l.jeton_hache = public.fn_empreinte_jeton(p_jeton) and l.revoque_le is null and l.expire_le > now();
  if v_lien.id is null then
    return null;
  end if;

  update public.liens_consultation
  set derniere_consultation_le = now(), nb_consultations = nb_consultations + 1
  where id = v_lien.id;

  return (
    select jsonb_build_object(
      'revendeur', r.nom,
      'entreprise', (select p.valeur #>> '{}' from public.parametres p where p.cle = 'entreprise_nom'),
      'entreprise_telephone', nullif((select p.valeur #>> '{}' from public.parametres p where p.cle = 'entreprise_telephone'), ''),
      'genere_le', now(),
      'valable_jusqu_au', v_lien.expire_le,
      'total_du', coalesce((select sum(c.reste_du) from public.commandes_a_payer c where c.revendeur_id = r.id), 0),
      'total_en_retard', coalesce((select sum(c.reste_du) from public.commandes_a_payer c
                                   where c.revendeur_id = r.id and c.jours_retard > 0), 0),
      'commandes', coalesce((
        select jsonb_agg(jsonb_build_object(
          'numero', c.numero,
          'date_commande', c.date_commande,
          'montant_total', c.montant_total,
          'montant_paye', c.montant_paye,
          'reste_du', c.reste_du,
          'date_echeance', c.date_echeance,
          'jours_retard', c.jours_retard
        ) order by c.date_echeance nulls last, c.date_commande, c.numero)
        from public.commandes_a_payer c where c.revendeur_id = r.id
      ), '[]'::jsonb),
      'paiements', coalesce((
        select jsonb_agg(jsonb_build_object(
          'numero', x.numero,
          'encaisse_le', x.encaisse_le,
          'montant', x.montant,
          'mode', x.libelle,
          'reference_transaction', x.reference_transaction,
          'statut', x.statut
        ) order by x.encaisse_le desc)
        from (
          select p.numero, p.encaisse_le, p.montant, m.libelle, p.reference_transaction, p.statut
          from public.paiements p join public.modes_paiement m on m.code = p.mode_code
          where p.revendeur_id = r.id and p.deleted_at is null
          order by p.encaisse_le desc
          limit 10
        ) x
      ), '[]'::jsonb)
    )
    from public.revendeurs r where r.id = v_lien.revendeur_id
  );
end $$;

-- ---------------------------------------------------------------------
-- 5. Droits
-- ---------------------------------------------------------------------
-- Tables tenues par la base : le siège lit, personne n'écrit à la main.
-- L'empreinte des jetons ne se lit pas, même par le siège.
alter table public.notifications_mobile_money enable row level security;
alter table public.liens_consultation enable row level security;

revoke all on public.notifications_mobile_money, public.liens_consultation from public, anon, authenticated;
grant select on public.notifications_mobile_money to authenticated;
grant select (id, revendeur_id, expire_le, revoque_le, revoque_par, derniere_consultation_le, nb_consultations,
  cree_par, created_at, updated_at) on public.liens_consultation to authenticated;
grant all on public.notifications_mobile_money, public.liens_consultation to service_role;

create policy notifications_mobile_money_lecture on public.notifications_mobile_money for select to authenticated
  using ((select public.est_siege()));
create policy liens_consultation_lecture on public.liens_consultation for select to authenticated
  using ((select public.est_siege()));

revoke all on public.notifications_mobile_money_liste, public.liens_consultation_liste from public, anon, authenticated;
grant select on public.notifications_mobile_money_liste, public.liens_consultation_liste to authenticated;
grant all on public.notifications_mobile_money_liste, public.liens_consultation_liste to service_role;

-- Fonctions internes : la base elle-même et les fonctions Edge (service_role).
revoke all on function
  public.fn_verifier_parametre_integration(),
  public.fn_integration_active(text),
  public.fn_reference_normalisee(text),
  public.fn_relances_a_envoyer(text[], integer),
  public.fn_resultat_envoi_relance(uuid, boolean, text, text, boolean),
  public.fn_rapprocher_notification_mobile_money(uuid),
  public.fn_recevoir_notification_mobile_money(jsonb),
  public.fn_rapprocher_notifications_en_attente(),
  public.fn_empreinte_jeton(text)
from public, anon, authenticated;
grant execute on function
  public.fn_verifier_parametre_integration(),
  public.fn_integration_active(text),
  public.fn_reference_normalisee(text),
  public.fn_relances_a_envoyer(text[], integer),
  public.fn_resultat_envoi_relance(uuid, boolean, text, text, boolean),
  public.fn_rapprocher_notification_mobile_money(uuid),
  public.fn_recevoir_notification_mobile_money(jsonb),
  public.fn_rapprocher_notifications_en_attente(),
  public.fn_empreinte_jeton(text)
to service_role;

-- Le siège (les règles sont vérifiées dans chaque fonction).
revoke all on function
  public.classer_notification_mobile_money(uuid),
  public.creer_lien_consultation(uuid),
  public.revoquer_lien_consultation(uuid)
from public, anon;
grant execute on function
  public.classer_notification_mobile_money(uuid),
  public.creer_lien_consultation(uuid),
  public.revoquer_lien_consultation(uuid)
to authenticated, service_role;

-- La seule fonction ouverte sans connexion : le jeton fait office de clé.
revoke all on function public.releve_revendeur(text) from public, authenticated;
grant execute on function public.releve_revendeur(text) to anon, service_role;
