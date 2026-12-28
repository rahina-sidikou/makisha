-- =====================================================================
-- Module 10b : vue d'ensemble (cahier, 4.4)
-- =====================================================================
-- Une seule lecture renvoie tout ce que la page affiche : chiffres clés de
-- la période et de la période précédente (même durée, juste avant),
-- ventes jour par jour, par produit, par région, objectif du mois,
-- classement des commerciaux, listes à traiter et fil du terrain.
-- Filtres : région (celle du revendeur, ou de la zone du commercial) et
-- superviseur (son équipe de commerciaux). Réservé au siège.

-- Une ligne (revendeur, commercial) entre-t-elle dans les filtres ?
create or replace function public.fn_dans_filtre(p_revendeur uuid, p_agent uuid, p_region uuid, p_superviseur uuid)
returns boolean language sql stable set search_path = '' as $$
  select (p_region is null or exists (
            select 1 from public.revendeurs r join public.zones_regions zr on zr.zone_id = r.zone_id
            where r.id = p_revendeur and zr.region_id = p_region))
     and (p_superviseur is null or exists (
            select 1 from public.profiles p where p.id = p_agent and p.superviseur_id = p_superviseur))
$$;

-- Un commercial entre-t-il dans les filtres (sa zone, son superviseur) ?
create or replace function public.fn_commercial_dans_filtre(p_agent uuid, p_region uuid, p_superviseur uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    left join public.zones_regions zr on zr.zone_id = p.zone_id
    where p.id = p_agent
      and (p_superviseur is null or p.superviseur_id = p_superviseur)
      and (p_region is null or zr.region_id = p_region)
  )
$$;

-- Chiffres d'une période.
create or replace function public.fn_chiffres_periode(p_debut date, p_fin date, p_region uuid, p_superviseur uuid)
returns jsonb language sql stable set search_path = '' as $$
  with ventes as (
    select c.id, c.montant_total, c.visite_id
    from public.commandes c
    where c.deleted_at is null and c.statut not in ('devis', 'annulee')
      and c.date_commande between p_debut and p_fin
      and public.fn_dans_filtre(c.revendeur_id, c.agent_id, p_region, p_superviseur)
  ),
  encaisse as (
    select pa.montant, mp.type
    from public.paiements pa
    join public.modes_paiement mp on mp.code = pa.mode_code
    where pa.deleted_at is null and pa.statut <> 'rejete'
      and (pa.encaisse_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
      and public.fn_dans_filtre(pa.revendeur_id, pa.encaisse_par, p_region, p_superviseur)
  )
  select jsonb_build_object(
    'ca', (select coalesce(sum(montant_total), 0) from ventes),
    'commandes', (select count(*) from ventes),
    'visites_commande', (select count(distinct visite_id) from ventes),
    'marge', (
      select coalesce(sum(v.marge), 0) from public.ventes_quotidiennes v
      where v.jour between p_debut and p_fin
        and (p_region is null or v.region_id = p_region)
        and (p_superviseur is null or exists (
              select 1 from public.profiles p where p.id = v.agent_id and p.superviseur_id = p_superviseur))
    ),
    'encaissements', (select coalesce(sum(montant), 0) from encaisse),
    'mobile_money', (select coalesce(sum(montant) filter (where type = 'mobile_money'), 0) from encaisse),
    'visites', (
      select count(*) from public.visites v
      where v.deleted_at is null
        and (v.arrivee_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
        and public.fn_dans_filtre(v.revendeur_id, v.agent_id, p_region, p_superviseur)
    ),
    'commerciaux_actifs', (
      select count(distinct j.agent_id) from public.journees_agent j
      where j.deleted_at is null and j.jour between p_debut and p_fin
        and public.fn_commercial_dans_filtre(j.agent_id, p_region, p_superviseur)
    )
  )
$$;

create or replace function public.vue_ensemble(p_debut date, p_fin date, p_region uuid default null, p_superviseur uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_jours constant int := p_fin - p_debut + 1;
  v_mois constant date := date_trunc('month', public.aujourdhui())::date;
begin
  if not public.est_siege() then
    raise exception 'La vue d''ensemble est réservée au siège' using errcode = '42501';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut or v_jours > 366 then
    raise exception 'Période invalide : un jour au moins, un an au plus' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'actuel', public.fn_chiffres_periode(p_debut, p_fin, p_region, p_superviseur),
    'precedent', public.fn_chiffres_periode(p_debut - v_jours, p_debut - 1, p_region, p_superviseur),

    'commerciaux_total', (
      select count(*) from public.profiles p
      where p.role = 'commercial' and p.actif and p.deleted_at is null
        and public.fn_commercial_dans_filtre(p.id, p_region, p_superviseur)
    ),

    -- Créances et alertes : l'état d'aujourd'hui, pas celui de la période.
    'creances', (
      select jsonb_build_object('total', coalesce(sum(cr.total_du), 0), 'retard', coalesce(sum(cr.total_en_retard), 0))
      from public.creances_liste cr
      where (p_region is null or cr.region_id = p_region)
        and (p_superviseur is null or exists (
              select 1 from public.profiles p where p.id = cr.commercial_id and p.superviseur_id = p_superviseur))
    ),
    'alertes', (
      select jsonb_build_object('ouvertes', count(*), 'critiques', count(*) filter (where a.gravite = 'critique'))
      from public.alertes a
      where a.statut <> 'resolue' and public.fn_dans_filtre(a.revendeur_id, a.agent_id, p_region, p_superviseur)
    ),

    -- Ventes jour par jour (jours sans vente compris), sur 7 jours au moins
    -- pour qu'une seule journée se lise dans sa semaine.
    'serie', (
      select coalesce(jsonb_agg(jsonb_build_object('jour', d.jour, 'ca', coalesce(x.ca, 0)) order by d.jour), '[]'::jsonb)
      from (select g::date as jour from generate_series(least(p_debut, p_fin - 6)::timestamp, p_fin::timestamp, interval '1 day') g) d
      left join (
        select c.date_commande as jour, sum(c.montant_total) as ca
        from public.commandes c
        where c.deleted_at is null and c.statut not in ('devis', 'annulee')
          and c.date_commande between least(p_debut, p_fin - 6) and p_fin
          and public.fn_dans_filtre(c.revendeur_id, c.agent_id, p_region, p_superviseur)
        group by c.date_commande
      ) x on x.jour = d.jour
    ),

    -- Les 10 produits les plus vendus (en chiffre d'affaires).
    'produits', (
      select coalesce(jsonb_agg(t order by t.ca desc), '[]'::jsonb) from (
        select p.id, p.nom, p.unite, sum(v.chiffre_affaires) as ca, sum(v.quantite) as quantite
        from public.ventes_quotidiennes v
        join public.produits p on p.id = v.produit_id
        where v.jour between p_debut and p_fin
          and (p_region is null or v.region_id = p_region)
          and (p_superviseur is null or exists (
                select 1 from public.profiles pr where pr.id = v.agent_id and pr.superviseur_id = p_superviseur))
        group by p.id, p.nom, p.unite
        order by ca desc
        limit 10
      ) t
    ),

    'regions', (
      select coalesce(jsonb_agg(t order by t.ca desc), '[]'::jsonb) from (
        select v.region_id as id, z.nom, sum(v.chiffre_affaires) as ca
        from public.ventes_quotidiennes v
        left join public.zones z on z.id = v.region_id
        where v.jour between p_debut and p_fin
          and (p_region is null or v.region_id = p_region)
          and (p_superviseur is null or exists (
                select 1 from public.profiles pr where pr.id = v.agent_id and pr.superviseur_id = p_superviseur))
        group by v.region_id, z.nom
      ) t
    ),

    -- Objectif du mois en cours (somme des objectifs des commerciaux retenus).
    'objectif', (
      select jsonb_build_object(
        'mois', v_mois,
        'objectif', coalesce(sum(o.chiffre_affaires), 0),
        'realise', coalesce((
          select sum(c.montant_total) from public.commandes c
          where c.deleted_at is null and c.statut not in ('devis', 'annulee')
            and c.date_commande >= v_mois and c.date_commande < (v_mois + interval '1 month')::date
            and c.agent_id in (
              select o2.commercial_id from public.objectifs_commerciaux o2
              where o2.mois = v_mois and public.fn_commercial_dans_filtre(o2.commercial_id, p_region, p_superviseur))
        ), 0)
      )
      from public.objectifs_commerciaux o
      where o.mois = v_mois and public.fn_commercial_dans_filtre(o.commercial_id, p_region, p_superviseur)
    ),

    -- Classement des commerciaux sur la période.
    'classement', (
      select coalesce(jsonb_agg(t order by t.ca desc, t.nom), '[]'::jsonb) from (
        select p.id, p.nom_complet as nom,
          coalesce(cmd.ca, 0) as ca, coalesce(cmd.nb, 0) as commandes, coalesce(vis.nb, 0) as visites,
          o.chiffre_affaires as objectif_mois,
          coalesce(mois.ca, 0) as ca_mois
        from public.profiles p
        left join lateral (
          select sum(c.montant_total) as ca, count(*) as nb from public.commandes c
          where c.agent_id = p.id and c.deleted_at is null and c.statut not in ('devis', 'annulee')
            and c.date_commande between p_debut and p_fin
            and (p_region is null or public.fn_dans_filtre(c.revendeur_id, c.agent_id, p_region, null))
        ) cmd on true
        left join lateral (
          select count(*) as nb from public.visites v
          where v.agent_id = p.id and v.deleted_at is null
            and (v.arrivee_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
            and (p_region is null or public.fn_dans_filtre(v.revendeur_id, v.agent_id, p_region, null))
        ) vis on true
        left join lateral (
          select sum(c.montant_total) as ca from public.commandes c
          where c.agent_id = p.id and c.deleted_at is null and c.statut not in ('devis', 'annulee')
            and c.date_commande >= v_mois and c.date_commande < (v_mois + interval '1 month')::date
        ) mois on true
        left join public.objectifs_commerciaux o on o.commercial_id = p.id and o.mois = v_mois
        where p.role = 'commercial' and p.deleted_at is null
          and (p.actif or coalesce(cmd.nb, 0) > 0)
          and public.fn_commercial_dans_filtre(p.id, p_region, p_superviseur)
      ) t
    ),

    'dernieres_commandes', (
      select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb) from (
        select c.id, c.numero, c.statut, c.date_commande, c.montant_total, c.created_at,
          r.nom as revendeur_nom, ag.nom_complet as agent_nom
        from public.commandes c
        join public.revendeurs r on r.id = c.revendeur_id
        left join public.profiles ag on ag.id = c.agent_id
        where c.deleted_at is null and c.statut <> 'annulee'
          and public.fn_dans_filtre(c.revendeur_id, c.agent_id, p_region, p_superviseur)
        order by c.created_at desc
        limit 5
      ) t
    ),

    'a_valider', (
      select jsonb_build_object(
        'nombre', count(*),
        'montant', coalesce(sum(t.montant), 0),
        'liste', coalesce(jsonb_agg(t order by t.encaisse_le) filter (where t.rang <= 5), '[]'::jsonb)
      ) from (
        select pa.id, pa.numero, pa.montant, pa.encaisse_le, r.nom as revendeur_nom, mp.libelle as mode_libelle,
          ag.nom_complet as encaisse_par_nom, row_number() over (order by pa.encaisse_le) as rang
        from public.paiements pa
        join public.revendeurs r on r.id = pa.revendeur_id
        join public.modes_paiement mp on mp.code = pa.mode_code
        left join public.profiles ag on ag.id = pa.encaisse_par
        where pa.deleted_at is null and pa.statut = 'en_attente'
          and public.fn_dans_filtre(pa.revendeur_id, pa.encaisse_par, p_region, p_superviseur)
      ) t
    ),

    'alertes_critiques', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) from (
        select a.* from public.alertes_liste a
        where a.statut <> 'resolue' and a.gravite = 'critique'
          and public.fn_dans_filtre(a.revendeur_id, a.agent_id, p_region, p_superviseur)
        order by a.created_at desc
        limit 5
      ) t
    ),

    -- Dernières actions des commerciaux.
    'fil', (
      select coalesce(jsonb_agg(t order by t.moment desc), '[]'::jsonb) from (
        select f.*, ag.nom_complet as agent_nom
        from public.fil_activite f
        join public.profiles ag on ag.id = f.agent_id
        -- Début ou fin de journée : pas de revendeur, on regarde le commercial.
        where case when f.revendeur_id is null
                then public.fn_commercial_dans_filtre(f.agent_id, p_region, p_superviseur)
                else public.fn_dans_filtre(f.revendeur_id, f.agent_id, p_region, p_superviseur) end
        order by f.moment desc
        limit 12
      ) t
    )
  );
end $$;

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
revoke all on function
  public.fn_dans_filtre(uuid, uuid, uuid, uuid),
  public.fn_commercial_dans_filtre(uuid, uuid, uuid),
  public.fn_chiffres_periode(date, date, uuid, uuid)
from public, anon, authenticated;
grant execute on function
  public.fn_dans_filtre(uuid, uuid, uuid, uuid),
  public.fn_commercial_dans_filtre(uuid, uuid, uuid),
  public.fn_chiffres_periode(date, date, uuid, uuid)
to service_role;

revoke all on function public.vue_ensemble(date, date, uuid, uuid) from public, anon;
grant execute on function public.vue_ensemble(date, date, uuid, uuid) to authenticated, service_role;
