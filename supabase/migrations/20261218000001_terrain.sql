-- =====================================================================
-- MAKISHA — module 3 : suivi du terrain
-- =====================================================================
-- Règles du cahier des charges (section 3.11) :
--   * preuve de passage : la base calcule elle-même la distance entre le
--     téléphone et le point de vente (celle envoyée par le téléphone est
--     ignorée) ; passage confirmé à moins de 200 m (réglage
--     visite_distance_max_m) ;
--   * passage non confirmé (trop loin, sans GPS, fausse position, point
--     de vente sans position) : photo de la boutique et motif obligatoires
--     pour terminer la visite ; le siège reçoit une alerte ;
--   * le pointage (heure, position, distance) ne se modifie jamais ; le
--     commercial ne retire pas une visite et ne déplace pas la position
--     de référence d'un revendeur ;
--   * une visite ne se termine pas sans résultat : une opération rattachée
--     (commande, livraison, encaissement, relevé de stock, nouveau
--     revendeur) ou un motif ;
--   * aucune position, aucune visite en dehors de la journée de travail.
--
-- Le tableau de bord lit les vues visites_detail, fil_activite,
-- bilans_journees et carte_revendeurs.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Types et colonnes
-- ---------------------------------------------------------------------
create type public.raison_non_confirme as enum ('trop_loin', 'sans_gps', 'fausse_position', 'pdv_sans_position');
create type public.motif_sans_resultat as enum ('boutique_fermee', 'gerant_absent', 'stock_suffisant', 'pas_argent', 'refus', 'autre');
alter type public.type_alerte add value if not exists 'passage_non_confirme';

alter table public.visites
  -- Application de fausse position détectée par le téléphone.
  add column position_fictive boolean not null default false,
  -- Calculés par la base à l'arrivée, jamais saisis.
  add column passage_confirme boolean not null default false,
  add column raison_non_confirme public.raison_non_confirme,
  -- Motif donné par le commercial quand le passage n'est pas confirmé.
  add column justification text,
  -- Rien n'a été fait pendant la visite : pourquoi.
  add column motif_sans_resultat public.motif_sans_resultat;

-- Une livraison faite pendant une visite s'y rattache, comme une commande
-- ou un encaissement.
alter table public.livraisons
  add column visite_id uuid references public.visites (id) on delete set null;

-- Une alerte « passage non confirmé » par visite.
alter table public.alertes
  add column visite_id uuid references public.visites (id) on delete cascade;

drop index public.alertes_ouvertes_uniques;
create unique index alertes_ouvertes_uniques on public.alertes (
  type,
  coalesce(revendeur_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(produit_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(lot_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(emplacement_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(commande_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(visite_id, '00000000-0000-0000-0000-000000000000'::uuid)
) where statut <> 'resolue';

create index on public.visites (journee_id);
create index on public.commandes (visite_id);
create index on public.paiements (visite_id);
create index on public.livraisons (visite_id);
create index on public.releves_stock (visite_id);

-- ---------------------------------------------------------------------
-- 2. Distance entre deux positions GPS (en mètres, à vol d'oiseau)
-- ---------------------------------------------------------------------
create or replace function public.distance_gps_m(
  p_lat1 double precision, p_lon1 double precision,
  p_lat2 double precision, p_lon2 double precision
) returns double precision
language sql immutable strict parallel safe set search_path = '' as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(p_lat2 - p_lat1) / 2), 2)
    + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lon2 - p_lon1) / 2), 2)
  )))
$$;

-- Réglage numérique (paramètres), avec une valeur par défaut.
create or replace function public.fn_parametre_nombre(p_cle text, p_defaut numeric) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select (p.valeur #>> '{}')::numeric from public.parametres p where p.cle = p_cle), p_defaut)
$$;

-- ---------------------------------------------------------------------
-- 3. Journée de travail
-- ---------------------------------------------------------------------
-- La journée ouverte d'un commercial à un moment donné (5 min de marge
-- pour les horloges des téléphones).
create or replace function public.fn_journee_a(p_agent uuid, p_moment timestamptz) returns uuid
language sql stable security definer set search_path = '' as $$
  select j.id from public.journees_agent j
  where j.agent_id = p_agent and j.deleted_at is null
    and j.debut_le <= p_moment + interval '5 minutes'
    and (j.fin_le is null or j.fin_le >= p_moment - interval '5 minutes')
  order by j.debut_le desc
  limit 1
$$;

-- Début et fin de journée : posés une fois, jamais corrigés.
create or replace function public.fn_proteger_journee() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.agent_id is distinct from old.agent_id
    or new.jour is distinct from old.jour
    or new.debut_le is distinct from old.debut_le
    or new.debut_latitude is distinct from old.debut_latitude
    or new.debut_longitude is distinct from old.debut_longitude
    or (old.fin_le is not null and (
      new.fin_le is distinct from old.fin_le
      or new.fin_latitude is distinct from old.fin_latitude
      or new.fin_longitude is distinct from old.fin_longitude
    ))
  then
    raise exception 'L''heure et la position de début ou de fin de journée ne se modifient pas'
      using errcode = '42501';
  end if;

  if new.fin_le < new.debut_le then
    raise exception 'La fin de journée précède son début' using errcode = '23514';
  end if;

  if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null and not public.est_siege() then
    raise exception 'Seul le siège peut retirer une journée' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger trg_proteger_journee before update on public.journees_agent
  for each row execute function public.fn_proteger_journee();

-- Aucune position en dehors de la journée de travail.
create or replace function public.fn_verifier_position() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- La position d'un collègue est refusée plus loin, par les règles d'accès.
  if auth.uid() is not null and new.agent_id <> auth.uid() then
    return new;
  end if;

  if public.fn_journee_a(new.agent_id, new.capture_le) is null then
    raise exception 'Aucune position n''est enregistrée en dehors de la journée de travail'
      using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_verifier_position before insert on public.positions_gps
  for each row execute function public.fn_verifier_position();

-- ---------------------------------------------------------------------
-- 4. Visites : preuve de passage et résultat
-- ---------------------------------------------------------------------
-- Une visite se termine avec un résultat, et avec photo + motif si le
-- passage n'est pas confirmé.
create or replace function public.fn_verifier_fin_visite(p_visite public.visites) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_visite.depart_le < p_visite.arrivee_le then
    raise exception 'L''heure de départ précède l''heure d''arrivée' using errcode = '23514';
  end if;

  if not p_visite.passage_confirme
    and (nullif(btrim(p_visite.justification), '') is null or p_visite.photo_url is null)
  then
    raise exception 'Passage non confirmé : une photo de la boutique et un motif sont obligatoires'
      using errcode = '23514';
  end if;

  if p_visite.motif_sans_resultat is null and not (
    exists (select 1 from public.commandes c
            where c.visite_id = p_visite.id and c.deleted_at is null and c.statut <> 'annulee')
    or exists (select 1 from public.paiements pa
               where pa.visite_id = p_visite.id and pa.deleted_at is null and pa.statut <> 'rejete')
    or exists (select 1 from public.livraisons l
               where l.visite_id = p_visite.id and l.deleted_at is null)
    or exists (select 1 from public.releves_stock rs
               where rs.visite_id = p_visite.id and rs.deleted_at is null)
    -- Nouveau revendeur enregistré le jour de la visite.
    or exists (select 1 from public.revendeurs r
               where r.id = p_visite.revendeur_id and r.cree_par = p_visite.agent_id
                 and (r.created_at at time zone 'Africa/Niamey')::date
                   = (p_visite.arrivee_le at time zone 'Africa/Niamey')::date)
  ) then
    raise exception 'Une visite ne se termine pas sans résultat : indiquez ce qui a été fait ou le motif'
      using errcode = '23514';
  end if;
end $$;

-- À l'arrivée : la base mesure la distance et décide si le passage est confirmé.
create or replace function public.fn_pointer_visite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_lat double precision;
  v_lon double precision;
begin
  select r.latitude, r.longitude into v_lat, v_lon
  from public.revendeurs r where r.id = new.revendeur_id;

  -- Toujours recalculée ici : la distance envoyée par le téléphone est ignorée.
  new.distance_pdv_m := case
    when new.latitude is not null and new.longitude is not null and v_lat is not null and v_lon is not null
    then round(public.distance_gps_m(new.latitude, new.longitude, v_lat, v_lon))
  end;
  new.raison_non_confirme := case
    when new.position_fictive then 'fausse_position'
    when new.latitude is null or new.longitude is null then 'sans_gps'
    when v_lat is null or v_lon is null then 'pdv_sans_position'
    when new.distance_pdv_m > public.fn_parametre_nombre('visite_distance_max_m', 200) then 'trop_loin'
  end::public.raison_non_confirme;
  new.passage_confirme := new.raison_non_confirme is null;

  -- Une visite a lieu pendant une journée de travail.
  new.journee_id := public.fn_journee_a(new.agent_id, new.arrivee_le);
  if new.journee_id is null then
    raise exception 'Démarrez la journée avant de pointer une visite' using errcode = '23514';
  end if;

  if new.depart_le is not null then
    perform public.fn_verifier_fin_visite(new);
  end if;
  return new;
end $$;

create trigger trg_pointer_visite before insert on public.visites
  for each row execute function public.fn_pointer_visite();

-- Ensuite : le pointage ne bouge plus ; une visite terminée est figée
-- (seules les notes restent modifiables par le commercial).
create or replace function public.fn_proteger_visite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_direct constant boolean := auth.uid() is not null and not public.est_siege();
begin
  if new.revendeur_id is distinct from old.revendeur_id
    or new.agent_id is distinct from old.agent_id
    or new.journee_id is distinct from old.journee_id
    or new.arrivee_le is distinct from old.arrivee_le
    or new.latitude is distinct from old.latitude
    or new.longitude is distinct from old.longitude
    or new.precision_gps_m is distinct from old.precision_gps_m
    or new.position_fictive is distinct from old.position_fictive
    or new.distance_pdv_m is distinct from old.distance_pdv_m
    or new.passage_confirme is distinct from old.passage_confirme
    or new.raison_non_confirme is distinct from old.raison_non_confirme
    or (old.depart_le is not null and new.depart_le is distinct from old.depart_le)
  then
    raise exception 'Le pointage d''une visite (heure, position, distance) ne se modifie pas'
      using errcode = '42501';
  end if;

  if v_direct and new.deleted_at is distinct from old.deleted_at then
    raise exception 'Seul le siège peut retirer une visite' using errcode = '42501';
  end if;

  if v_direct and old.depart_le is not null
    and (to_jsonb(new) - array['notes', 'updated_at']) <> (to_jsonb(old) - array['notes', 'updated_at'])
  then
    raise exception 'Une visite terminée ne se modifie plus' using errcode = '42501';
  end if;

  if old.depart_le is null and new.depart_le is not null then
    perform public.fn_verifier_fin_visite(new);
  end if;
  return new;
end $$;

create trigger trg_proteger_visite before update on public.visites
  for each row execute function public.fn_proteger_visite();

-- Passage non confirmé : alerte pour le siège (sauf point de vente encore
-- sans position, qui apparaît dans la liste « à compléter » de la carte).
create or replace function public.fn_alerter_passage() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nom text;
begin
  if new.raison_non_confirme in ('trop_loin', 'sans_gps', 'fausse_position') then
    select r.nom into v_nom from public.revendeurs r where r.id = new.revendeur_id;

    insert into public.alertes (type, gravite, titre, message, revendeur_id, agent_id, visite_id)
    values (
      'passage_non_confirme',
      case when new.raison_non_confirme = 'fausse_position' then 'critique' else 'attention' end::public.gravite_alerte,
      'Passage non confirmé chez ' || v_nom,
      case new.raison_non_confirme
        when 'trop_loin' then 'Visite pointée à ' || new.distance_pdv_m::int || ' m du point de vente.'
        when 'sans_gps' then 'Visite pointée sans position GPS.'
        else 'Fausse position GPS détectée sur le téléphone.'
      end,
      new.revendeur_id, new.agent_id, new.id
    )
    on conflict do nothing;
  end if;
  return null;
end $$;

create trigger trg_alerter_passage after insert on public.visites
  for each row execute function public.fn_alerter_passage();

-- Le commercial pose la position d'un point de vente qui n'en a pas,
-- mais ne la déplace jamais.
create or replace function public.fn_proteger_position_revendeur() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and not public.est_siege()
    and old.latitude is not null and old.longitude is not null
    and (
      new.latitude is distinct from old.latitude
      or new.longitude is distinct from old.longitude
      or new.precision_gps_m is distinct from old.precision_gps_m
    )
  then
    raise exception 'Seul le siège peut déplacer la position d''un point de vente'
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger trg_proteger_position_revendeur before update on public.revendeurs
  for each row execute function public.fn_proteger_position_revendeur();

-- ---------------------------------------------------------------------
-- 5. Vues du tableau de bord
-- ---------------------------------------------------------------------
-- Département de chaque zone (filtre de la carte).
create view public.zones_departements with (security_invoker = true) as
with recursive arbre as (
  select z.id as zone_id, z.id as ancetre_id, z.parent_id, z.niveau
  from public.zones z
  union all
  select a.zone_id, z.id, z.parent_id, z.niveau
  from arbre a
  join public.zones z on z.id = a.parent_id
)
select zone_id, ancetre_id as departement_id from arbre where niveau = 'departement';

-- Visites avec leur preuve de passage et ce qui s'y est fait.
create view public.visites_detail with (security_invoker = true) as
select
  v.id,
  v.revendeur_id,
  v.agent_id,
  v.journee_id,
  v.objet,
  (v.arrivee_le at time zone 'Africa/Niamey')::date as jour,
  v.arrivee_le,
  v.depart_le,
  case when v.depart_le is not null
       then round(extract(epoch from v.depart_le - v.arrivee_le) / 60)::int end as duree_minutes,
  v.latitude,
  v.longitude,
  v.precision_gps_m,
  v.distance_pdv_m,
  v.position_fictive,
  v.passage_confirme,
  v.raison_non_confirme,
  v.justification,
  v.photo_url,
  v.motif_sans_resultat,
  v.notes,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.latitude as revendeur_latitude,
  r.longitude as revendeur_longitude,
  z.nom as zone_nom,
  p.nom_complet as agent_nom,
  p.code_agent,
  coalesce(c.nb, 0) as nb_commandes,
  coalesce(c.montant, 0) as montant_commandes,
  coalesce(e.montant, 0) as montant_encaisse,
  e.modes as modes_encaissement,
  coalesce(l.nb, 0) as nb_livraisons,
  coalesce(rs.nb, 0) > 0 as releve_stock,
  coalesce(
    r.cree_par = v.agent_id
    and (r.created_at at time zone 'Africa/Niamey')::date = (v.arrivee_le at time zone 'Africa/Niamey')::date,
    false
  ) as nouveau_revendeur
from public.visites v
join public.revendeurs r on r.id = v.revendeur_id
left join public.zones z on z.id = r.zone_id
left join public.profiles p on p.id = v.agent_id
left join lateral (
  select count(*) as nb, sum(c1.montant_total) as montant
  from public.commandes c1
  where c1.visite_id = v.id and c1.deleted_at is null and c1.statut <> 'annulee'
) c on true
left join lateral (
  select sum(pa.montant) as montant, string_agg(distinct mp.libelle, ', ') as modes
  from public.paiements pa
  join public.modes_paiement mp on mp.code = pa.mode_code
  where pa.visite_id = v.id and pa.deleted_at is null and pa.statut <> 'rejete'
) e on true
left join lateral (
  select count(*) as nb from public.livraisons l1
  where l1.visite_id = v.id and l1.deleted_at is null
) l on true
left join lateral (
  select count(*) as nb from public.releves_stock rs1
  where rs1.visite_id = v.id and rs1.deleted_at is null
) rs on true
where v.deleted_at is null;

-- Fil d'activité : tout ce que fait un commercial, dans l'ordre.
create view public.fil_activite with (security_invoker = true) as
select f.*, (f.moment at time zone 'Africa/Niamey')::date as jour
from (
  select j.agent_id, j.debut_le as moment, 'debut_journee'::text as type,
         null::uuid as revendeur_id, null::text as revendeur_nom, null::uuid as visite_id,
         null::numeric as montant, null::text as libelle, null::boolean as confirme,
         null::real as distance_m, null::int as duree_minutes, null::text as motif
  from public.journees_agent j
  where j.deleted_at is null
  union all
  select j.agent_id, j.fin_le, 'fin_journee', null, null, null, null, null, null, null, null, null
  from public.journees_agent j
  where j.deleted_at is null and j.fin_le is not null
  union all
  select v.agent_id, v.arrivee_le, 'arrivee', v.revendeur_id, v.revendeur_nom, v.id,
         null, null, v.passage_confirme, v.distance_pdv_m, null, v.raison_non_confirme::text
  from public.visites_detail v
  union all
  select v.agent_id, v.depart_le, 'depart', v.revendeur_id, v.revendeur_nom, v.id,
         null, null, null, null, v.duree_minutes, v.motif_sans_resultat::text
  from public.visites_detail v
  where v.depart_le is not null
  union all
  select c.agent_id, c.saisie_le, 'commande', c.revendeur_id, r.nom, c.visite_id,
         c.montant_total, c.numero, null, null, null, null
  from public.commandes c
  join public.revendeurs r on r.id = c.revendeur_id
  where c.deleted_at is null and c.statut <> 'annulee' and c.agent_id is not null
  union all
  select pa.encaisse_par, pa.encaisse_le, 'encaissement', pa.revendeur_id, r.nom, pa.visite_id,
         pa.montant, mp.libelle, null, null, null, null
  from public.paiements pa
  join public.revendeurs r on r.id = pa.revendeur_id
  join public.modes_paiement mp on mp.code = pa.mode_code
  where pa.deleted_at is null and pa.statut <> 'rejete' and pa.encaisse_par is not null
  union all
  select l.livreur_id, l.livree_le, 'livraison', l.revendeur_id, r.nom, l.visite_id,
         null, l.statut::text, null, null, null, null
  from public.livraisons l
  join public.revendeurs r on r.id = l.revendeur_id
  where l.deleted_at is null and l.livree_le is not null and l.livreur_id is not null
  union all
  select rs.agent_id, rs.releve_le, 'releve_stock', rs.revendeur_id, r.nom, rs.visite_id,
         null, null, null, null, null, null
  from public.releves_stock rs
  join public.revendeurs r on r.id = rs.revendeur_id
  where rs.deleted_at is null and rs.agent_id is not null
  union all
  select r.cree_par, r.created_at, 'nouveau_revendeur', r.id, r.nom, null,
         null, null, null, null, null, null
  from public.revendeurs r
  where r.deleted_at is null and r.cree_par is not null
  union all
  select t.agent_id, a.updated_at, 'arret_saute', a.revendeur_id, r.nom, a.visite_id,
         null, null, null, null, null, null
  from public.tournee_arrets a
  join public.tournees t on t.id = a.tournee_id
  join public.revendeurs r on r.id = a.revendeur_id
  where a.deleted_at is null and a.statut = 'saute'
) f;

-- Bilan de chaque journée, calculé à la demande.
create view public.bilans_journees with (security_invoker = true) as
select
  j.id,
  j.agent_id,
  j.jour,
  j.debut_le,
  j.fin_le,
  j.debut_latitude,
  j.debut_longitude,
  j.fin_latitude,
  j.fin_longitude,
  case when j.fin_le is not null
       then round(extract(epoch from j.fin_le - j.debut_le) / 60)::int end as duree_minutes,
  coalesce(v.nb, 0) as nb_visites,
  coalesce(v.confirmees, 0) as visites_confirmees,
  coalesce(v.nb, 0) - coalesce(v.confirmees, 0) as visites_non_confirmees,
  coalesce(v.sans_resultat, 0) as visites_sans_resultat,
  coalesce(v.motifs, '{}'::jsonb) as motifs_sans_resultat,
  coalesce(c.nb, 0) as nb_commandes,
  coalesce(c.montant, 0) as montant_commandes,
  coalesce(e.total, 0) as montant_encaisse,
  coalesce(e.par_mode, '{}'::jsonb) as encaissements_par_mode,
  coalesce(l.nb, 0) as nb_livraisons,
  coalesce(n.nb, 0) as nouveaux_revendeurs,
  coalesce(a.faits, 0) as arrets_faits,
  coalesce(a.sautes, 0) as arrets_sautes,
  coalesce(g.nb, 0) as nb_positions,
  coalesce(g.km, 0) as km_parcourus
from public.journees_agent j
left join lateral (
  select
    count(*) as nb,
    count(*) filter (where vi.passage_confirme) as confirmees,
    count(*) filter (where vi.motif_sans_resultat is not null) as sans_resultat,
    (select jsonb_object_agg(m.motif, m.nb)
     from (select vm.motif_sans_resultat::text as motif, count(*) as nb
           from public.visites vm
           where vm.journee_id = j.id and vm.deleted_at is null and vm.motif_sans_resultat is not null
           group by vm.motif_sans_resultat) m) as motifs
  from public.visites vi
  where vi.journee_id = j.id and vi.deleted_at is null
) v on true
left join lateral (
  select count(*) as nb, sum(c1.montant_total) as montant
  from public.commandes c1
  where c1.agent_id = j.agent_id and c1.date_commande = j.jour
    and c1.deleted_at is null and c1.statut not in ('devis', 'annulee')
) c on true
left join lateral (
  select sum(x.montant) as total, jsonb_object_agg(x.libelle, x.montant) as par_mode
  from (
    select mp.libelle, sum(pa.montant) as montant
    from public.paiements pa
    join public.modes_paiement mp on mp.code = pa.mode_code
    where pa.encaisse_par = j.agent_id and pa.deleted_at is null and pa.statut <> 'rejete'
      and (pa.encaisse_le at time zone 'Africa/Niamey')::date = j.jour
    group by mp.libelle
  ) x
) e on true
left join lateral (
  select count(*) as nb from public.livraisons l1
  where l1.livreur_id = j.agent_id and l1.deleted_at is null and l1.statut in ('livree', 'partielle')
    and (l1.livree_le at time zone 'Africa/Niamey')::date = j.jour
) l on true
left join lateral (
  select count(*) as nb from public.revendeurs r
  where r.cree_par = j.agent_id and r.deleted_at is null
    and (r.created_at at time zone 'Africa/Niamey')::date = j.jour
) n on true
left join lateral (
  select count(*) filter (where ta.statut = 'fait') as faits,
         count(*) filter (where ta.statut = 'saute') as sautes
  from public.tournee_arrets ta
  join public.tournees t on t.id = ta.tournee_id
  where t.agent_id = j.agent_id and t.jour = j.jour and t.deleted_at is null and ta.deleted_at is null
) a on true
-- Kilomètres à vol d'oiseau entre les positions successives.
left join lateral (
  select count(*) as nb, round((coalesce(sum(d.metres), 0) / 1000)::numeric, 1) as km
  from (
    select public.distance_gps_m(
      lag(g1.latitude) over w, lag(g1.longitude) over w, g1.latitude, g1.longitude
    ) as metres
    from public.positions_gps g1
    where g1.agent_id = j.agent_id
      and g1.capture_le >= j.debut_le - interval '5 minutes'
      and (j.fin_le is null or g1.capture_le <= j.fin_le + interval '5 minutes')
    window w as (order by g1.capture_le)
  ) d
) g on true
where j.deleted_at is null;

-- Revendeurs sur la carte, avec la couleur de leur état.
create view public.carte_revendeurs with (security_invoker = true) as
select
  r.id,
  r.code,
  r.nom,
  r.nom_gerant,
  r.telephone,
  r.type_pdv,
  r.latitude,
  r.longitude,
  r.zone_id,
  z.nom as zone_nom,
  zr.region_id,
  zd.departement_id,
  r.commercial_id,
  p.nom_complet as commercial_nom,
  r.niveau,
  r.statut,
  coalesce(cr.total_du, 0) as total_du,
  coalesce(cr.total_en_retard, 0) as total_en_retard,
  coalesce(cr.jours_retard_max, 0) as jours_retard_max,
  a.derniere_commande_le,
  a.derniere_visite_le,
  x.jours_sans_commande,
  case
    when r.statut = 'suspendu' then 'suspendu'
    when coalesce(cr.total_en_retard, 0) > 0 then 'retard'
    when r.statut = 'inactif' or x.jours_sans_commande >= s.seuil then 'inactif'
    else 'normal'
  end as etat
from public.revendeurs r
left join public.zones z on z.id = r.zone_id
left join public.zones_regions zr on zr.zone_id = r.zone_id
left join public.zones_departements zd on zd.zone_id = r.zone_id
left join public.profiles p on p.id = r.commercial_id
left join public.creances_revendeurs cr on cr.revendeur_id = r.id
left join public.activite_revendeurs a on a.revendeur_id = r.id
-- Jamais commandé : on compte depuis l'enregistrement du revendeur.
cross join lateral (
  select coalesce(a.jours_sans_commande,
                  public.aujourdhui() - (r.created_at at time zone 'Africa/Niamey')::date) as jours_sans_commande
) x
cross join lateral (
  select coalesce((select (pr.valeur #>> '{}')::int from public.parametres pr where pr.cle = 'revendeur_inactif_jours'), 30) as seuil
) s
where r.deleted_at is null;

-- ---------------------------------------------------------------------
-- 6. Droits
-- ---------------------------------------------------------------------
revoke all on public.zones_departements, public.visites_detail, public.fil_activite,
  public.bilans_journees, public.carte_revendeurs
from public, anon, authenticated;
grant select on public.zones_departements, public.visites_detail, public.fil_activite,
  public.bilans_journees, public.carte_revendeurs
to authenticated;
grant all on public.zones_departements, public.visites_detail, public.fil_activite,
  public.bilans_journees, public.carte_revendeurs
to service_role;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'distance_gps_m', 'fn_parametre_nombre', 'fn_journee_a', 'fn_proteger_journee', 'fn_verifier_position',
        'fn_verifier_fin_visite', 'fn_pointer_visite', 'fn_proteger_visite', 'fn_alerter_passage',
        'fn_proteger_position_revendeur'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
  end loop;
end $$;

-- Utilisée par les vues (kilomètres parcourus).
grant execute on function public.distance_gps_m to authenticated;
