-- =====================================================================
-- MAKISHA — module 4 : revendeurs
-- =====================================================================
-- Règles du cahier des charges (sections 3.2, 2.3 et 4.8) :
--   * chaque revendeur a un code (R00001…), donné par la base s'il n'est
--     pas fourni (création sur le téléphone, import) ;
--   * les numéros de téléphone sont enregistrés au même format (+227…),
--     ce qui permet de repérer les doublons ;
--   * un numéro déjà connu déclenche un avertissement, pas un refus ;
--   * le niveau, le statut, le crédit et l'attribution restent au siège
--     (déjà en place : fn_proteger_revendeur) ;
--   * la corbeille est réservée à l'administrateur.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Code, téléphones et corbeille
-- ---------------------------------------------------------------------
create sequence public.revendeurs_code_seq;

create or replace function public.fn_preparer_revendeur() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_direct constant boolean := auth.uid() is not null;
begin
  new.nom := btrim(new.nom);
  new.nom_gerant := nullif(btrim(new.nom_gerant), '');
  new.telephone := public.fn_normaliser_telephone(new.telephone);
  new.telephone_2 := public.fn_normaliser_telephone(new.telephone_2);
  if new.telephone is null then
    raise exception 'Le numéro de téléphone du revendeur est obligatoire' using errcode = '23502';
  end if;

  if tg_op = 'INSERT' then
    new.code := nullif(btrim(new.code), '');
    -- Pas de code fourni : le suivant, en sautant ceux déjà pris (import).
    if new.code is null then
      loop
        new.code := 'R' || lpad(nextval('public.revendeurs_code_seq')::text, 5, '0');
        exit when not exists (select 1 from public.revendeurs r where r.code = new.code);
      end loop;
    end if;
    return new;
  end if;

  -- Le code ne change que par le siège.
  if v_direct and not public.est_siege() then
    new.code := old.code;
  end if;

  if v_direct and new.deleted_at is distinct from old.deleted_at and not public.est_admin() then
    raise exception 'Seul l''administrateur met un revendeur à la corbeille ou l''en sort'
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger trg_preparer_revendeur before insert or update on public.revendeurs
  for each row execute function public.fn_preparer_revendeur();

-- Revendeurs déjà enregistrés : numéros au même format, puis un code.
update public.revendeurs
set telephone = public.fn_normaliser_telephone(telephone),
    telephone_2 = public.fn_normaliser_telephone(telephone_2);

update public.revendeurs r
set code = 'R' || lpad(nextval('public.revendeurs_code_seq')::text, 5, '0')
from (select id from public.revendeurs where code is null order by created_at) a
where r.id = a.id;

create index on public.revendeurs (telephone);

-- ---------------------------------------------------------------------
-- 2. Doublons : qui a déjà ce numéro ?
-- ---------------------------------------------------------------------
-- Ne renvoie que le nom et le code : de quoi prévenir, sans ouvrir la
-- fiche d'un revendeur d'un autre portefeuille.
create or replace function public.revendeurs_meme_telephone(p_telephone text, p_sauf uuid default null)
returns table (id uuid, code text, nom text, commercial_nom text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_telephone text;
begin
  if not public.est_equipe() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  begin
    v_telephone := public.fn_normaliser_telephone(p_telephone);
  exception when others then
    return; -- numéro incomplet : rien à comparer
  end;
  if v_telephone is null then
    return;
  end if;

  return query
  select r.id, r.code, r.nom, p.nom_complet
  from public.revendeurs r
  left join public.profiles p on p.id = r.commercial_id
  where (r.telephone = v_telephone or r.telephone_2 = v_telephone)
    and r.deleted_at is null
    and (p_sauf is null or r.id <> p_sauf)
  order by r.nom
  limit 5;
end $$;

-- ---------------------------------------------------------------------
-- 3. Synthèse par revendeur (liste et fiche du tableau de bord)
-- ---------------------------------------------------------------------
create view public.revendeurs_synthese with (security_invoker = true) as
select
  r.id,
  r.code,
  r.nom,
  r.nom_gerant,
  r.telephone,
  r.telephone_2,
  r.type_pdv,
  r.adresse,
  r.latitude,
  r.longitude,
  r.precision_gps_m,
  r.zone_id,
  z.nom as zone_nom,
  zr.region_id,
  rg.nom as region_nom,
  zd.departement_id,
  r.commercial_id,
  p.nom_complet as commercial_nom,
  p.code_agent,
  r.niveau,
  r.statut,
  r.plafond_credit,
  r.delai_paiement_jours,
  r.langue,
  r.notes,
  r.photo_url,
  r.cree_par,
  c.nom_complet as cree_par_nom,
  r.created_at,
  r.updated_at,
  r.deleted_at,
  coalesce(cr.total_du, 0) as encours,
  coalesce(cr.total_en_retard, 0) as en_retard,
  coalesce(cr.jours_retard_max, 0) as jours_retard,
  cr.prochaine_echeance,
  greatest(r.plafond_credit - coalesce(cr.total_du, 0), 0) as credit_disponible,
  a.derniere_commande_le,
  a.derniere_visite_le,
  coalesce(a.nb_commandes_30j, 0) as nb_commandes_30j,
  coalesce(a.ca_30j, 0) as ca_30j,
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
left join public.zones rg on rg.id = zr.region_id
left join public.zones_departements zd on zd.zone_id = r.zone_id
left join public.profiles p on p.id = r.commercial_id
left join public.profiles c on c.id = r.cree_par
left join public.creances_revendeurs cr on cr.revendeur_id = r.id
left join public.activite_revendeurs a on a.revendeur_id = r.id
-- Jamais commandé : on compte depuis l'enregistrement du revendeur.
cross join lateral (
  select coalesce(a.jours_sans_commande,
                  public.aujourdhui() - (r.created_at at time zone 'Africa/Niamey')::date) as jours_sans_commande
) x
cross join lateral (
  select coalesce((select (pr.valeur #>> '{}')::int from public.parametres pr where pr.cle = 'revendeur_inactif_jours'), 30) as seuil
) s;

-- ---------------------------------------------------------------------
-- 4. Droits
-- ---------------------------------------------------------------------
revoke all on public.revendeurs_synthese from public, anon, authenticated;
grant select on public.revendeurs_synthese to authenticated;
grant all on public.revendeurs_synthese to service_role;

revoke all on sequence public.revendeurs_code_seq from public, anon, authenticated;
grant usage on sequence public.revendeurs_code_seq to service_role;

revoke all on function public.fn_preparer_revendeur() from public, anon, authenticated;
revoke all on function public.revendeurs_meme_telephone(text, uuid) from public, anon;
grant execute on function public.fn_preparer_revendeur() to service_role;
grant execute on function public.revendeurs_meme_telephone(text, uuid) to authenticated, service_role;
