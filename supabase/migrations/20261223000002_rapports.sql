-- =====================================================================
-- Module 10c : rapports (cahier, 6.1)
-- =====================================================================
-- Une fonction par rapport, réservée au siège (les coûts de revient n'en
-- sortent pas). Chacune renvoie ses lignes en JSON ; le tableau de bord
-- les affiche, les imprime en PDF et les exporte en Excel. Filtres
-- communs : période, région (celle du revendeur), commercial, produit.

-- Siège seulement, période d'un jour à trois ans.
create or replace function public.fn_verifier_rapport(p_debut date, p_fin date) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not public.est_siege() then
    raise exception 'Les rapports sont réservés au siège' using errcode = '42501';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut or p_fin - p_debut > 1100 then
    raise exception 'Période invalide : un jour au moins, trois ans au plus' using errcode = '22023';
  end if;
end $$;

-- Lignes vendues (commandes ni devis ni annulées), avec leur coût de revient
-- au jour de la commande.
create or replace function public.fn_lignes_vendues(p_debut date, p_fin date, p_region uuid, p_commercial uuid, p_produit uuid)
returns table (
  commande_id uuid, date_commande date, revendeur_id uuid, revendeur_nom text, agent_id uuid, agent_nom text,
  region_id uuid, region_nom text, produit_id uuid, produit_nom text, unite text, categorie_id uuid, categorie_nom text,
  quantite numeric, montant numeric, cout numeric
) language sql stable set search_path = '' as $$
  select c.id, c.date_commande, c.revendeur_id, r.nom, c.agent_id, ag.nom_complet,
    zr.region_id, rg.nom, l.produit_id, p.nom, p.unite::text, p.categorie_id, cat.nom,
    l.quantite + l.quantite_gratuite, l.montant_ligne, (l.quantite + l.quantite_gratuite) * k.cout_unitaire
  from public.commandes c
  join public.commande_lignes l on l.commande_id = c.id and l.deleted_at is null
  join public.revendeurs r on r.id = c.revendeur_id
  left join public.zones_regions zr on zr.zone_id = r.zone_id
  left join public.zones rg on rg.id = zr.region_id
  left join public.profiles ag on ag.id = c.agent_id
  join public.produits p on p.id = l.produit_id
  left join public.categories_produit cat on cat.id = p.categorie_id
  left join lateral (
    select cp.cout_unitaire from public.couts_produits cp
    where cp.produit_id = l.produit_id and cp.date_debut <= c.date_commande
    order by cp.date_debut desc limit 1
  ) k on true
  where c.deleted_at is null and c.statut not in ('devis', 'annulee')
    and c.date_commande between p_debut and p_fin
    and (p_region is null or zr.region_id = p_region)
    and (p_commercial is null or c.agent_id = p_commercial)
    and (p_produit is null or l.produit_id = p_produit)
$$;

-- ---------------------------------------------------------------------
-- 1. Ventes et marges : regroupées par jour, semaine, mois, produit,
--    catégorie, région, commercial ou revendeur.
-- ---------------------------------------------------------------------
create or replace function public.rapport_ventes(p_debut date, p_fin date, p_axe text,
  p_region uuid default null, p_commercial uuid default null, p_produit uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_temps constant boolean := p_axe in ('jour', 'semaine', 'mois');
begin
  perform public.fn_verifier_rapport(p_debut, p_fin);
  if p_axe is null or p_axe not in ('jour', 'semaine', 'mois', 'produit', 'categorie', 'region', 'commercial', 'revendeur') then
    raise exception 'Regroupement inconnu' using errcode = '22023';
  end if;

  return (
    select coalesce(jsonb_agg(t order by case when v_temps then t.cle end, t.ca desc), '[]'::jsonb)
    from (
      select g.cle, max(g.libelle) as libelle,
        count(distinct g.commande_id) as commandes,
        -- Une quantité n'a de sens que pour un seul produit.
        case when count(distinct g.produit_id) = 1 then sum(g.quantite) end as quantite,
        case when count(distinct g.produit_id) = 1 then max(g.unite) end as unite,
        sum(g.montant) as ca,
        sum(g.cout) as cout,
        sum(g.montant - g.cout) as marge,
        coalesce(sum(g.montant) filter (where g.cout is not null), 0) as ca_avec_cout,
        bool_or(g.cout is null) as cout_manquant
      from (
        select l.*,
          case p_axe
            when 'jour' then l.date_commande::text
            when 'semaine' then date_trunc('week', l.date_commande)::date::text
            when 'mois' then to_char(l.date_commande, 'YYYY-MM')
            when 'produit' then l.produit_id::text
            when 'categorie' then coalesce(l.categorie_id::text, '')
            when 'region' then coalesce(l.region_id::text, '')
            when 'commercial' then coalesce(l.agent_id::text, '')
            else l.revendeur_id::text
          end as cle,
          case p_axe
            when 'produit' then l.produit_nom
            when 'categorie' then l.categorie_nom
            when 'region' then l.region_nom
            when 'commercial' then l.agent_nom
            when 'revendeur' then l.revendeur_nom
          end as libelle
        from public.fn_lignes_vendues(p_debut, p_fin, p_region, p_commercial, p_produit) l
      ) g
      group by g.cle
    ) t
  );
end $$;

-- ---------------------------------------------------------------------
-- 2. Performance des commerciaux
-- ---------------------------------------------------------------------
create or replace function public.rapport_commerciaux(p_debut date, p_fin date,
  p_region uuid default null, p_commercial uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.fn_verifier_rapport(p_debut, p_fin);
  return (
    select coalesce(jsonb_agg(t order by t.ca desc, t.nom), '[]'::jsonb) from (
      select p.id, p.nom_complet as nom, p.code_agent as code, z.nom as zone,
        coalesce(cmd.ca, 0) as ca, coalesce(cmd.nb, 0) as commandes,
        coalesce(vis.nb, 0) as visites, coalesce(cmd.visites_commande, 0) as visites_commande,
        coalesce(nv.nb, 0) as nouveaux_revendeurs, coalesce(enc.montant, 0) as encaissements,
        obj.ca as objectif, coalesce(obj.realise, 0) as ca_objectif
      from public.profiles p
      left join public.zones z on z.id = p.zone_id
      left join public.zones_regions zr on zr.zone_id = p.zone_id
      left join lateral (
        select sum(c.montant_total) as ca, count(*) as nb, count(distinct c.visite_id) as visites_commande
        from public.commandes c
        left join public.revendeurs r on r.id = c.revendeur_id
        left join public.zones_regions rz on rz.zone_id = r.zone_id
        where c.agent_id = p.id and c.deleted_at is null and c.statut not in ('devis', 'annulee')
          and c.date_commande between p_debut and p_fin
          and (p_region is null or rz.region_id = p_region)
      ) cmd on true
      left join lateral (
        select count(*) as nb from public.visites v
        left join public.revendeurs r on r.id = v.revendeur_id
        left join public.zones_regions rz on rz.zone_id = r.zone_id
        where v.agent_id = p.id and v.deleted_at is null
          and (v.arrivee_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
          and (p_region is null or rz.region_id = p_region)
      ) vis on true
      left join lateral (
        select count(*) as nb from public.revendeurs r
        where r.cree_par = p.id and r.deleted_at is null
          and (r.created_at at time zone 'Africa/Niamey')::date between p_debut and p_fin
      ) nv on true
      left join lateral (
        select sum(pa.montant) as montant from public.paiements pa
        where pa.encaisse_par = p.id and pa.deleted_at is null and pa.statut <> 'rejete'
          and (pa.encaisse_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
      ) enc on true
      -- Objectif des mois de la période, et ventes de ces seuls mois.
      left join lateral (
        select sum(o.chiffre_affaires) as ca,
          (select sum(c.montant_total) from public.commandes c
           where c.agent_id = p.id and c.deleted_at is null and c.statut not in ('devis', 'annulee')
             and c.date_commande between p_debut and p_fin
             and date_trunc('month', c.date_commande)::date in (
               select o2.mois from public.objectifs_commerciaux o2
               where o2.commercial_id = p.id and o2.mois between date_trunc('month', p_debut)::date and p_fin)) as realise
        from public.objectifs_commerciaux o
        where o.commercial_id = p.id and o.mois between date_trunc('month', p_debut)::date and p_fin
      ) obj on true
      where p.role = 'commercial' and p.deleted_at is null
        and (p_commercial is null or p.id = p_commercial)
        and (p_region is null or zr.region_id = p_region or coalesce(cmd.nb, 0) > 0)
        and (p.actif or coalesce(cmd.nb, 0) > 0 or coalesce(vis.nb, 0) > 0)
    ) t
  );
end $$;

-- ---------------------------------------------------------------------
-- 3. Performance des zones : par région ou par département
-- ---------------------------------------------------------------------
create or replace function public.rapport_zones(p_debut date, p_fin date, p_niveau text default 'region',
  p_commercial uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.fn_verifier_rapport(p_debut, p_fin);
  if p_niveau not in ('region', 'departement') then
    raise exception 'Niveau inconnu' using errcode = '22023';
  end if;
  return (
    with rev as (
      select r.id, r.created_at, r.commercial_id,
        case when p_niveau = 'region' then zr.region_id else zd.departement_id end as zone_id
      from public.revendeurs r
      left join public.zones_regions zr on zr.zone_id = r.zone_id
      left join public.zones_departements zd on zd.zone_id = r.zone_id
      where r.deleted_at is null
    )
    select coalesce(jsonb_agg(t order by t.ca desc, t.nom), '[]'::jsonb) from (
      select z.id, z.nom,
        (select rg.nom from public.zones_regions x join public.zones rg on rg.id = x.region_id where x.zone_id = z.id) as region,
        coalesce(cmd.ca, 0) as ca, coalesce(cmd.nb, 0) as commandes, coalesce(cmd.actifs, 0) as revendeurs_actifs,
        coalesce(vis.nb, 0) as visites, coalesce(cmd.visites_commande, 0) as visites_commande,
        coalesce(port.total, 0) as revendeurs_total, coalesce(port.nouveaux, 0) as nouveaux_revendeurs,
        coalesce(enc.montant, 0) as encaissements
      from public.zones z
      left join lateral (
        select sum(c.montant_total) as ca, count(*) as nb, count(distinct c.revendeur_id) as actifs,
          count(distinct c.visite_id) as visites_commande
        from public.commandes c join rev on rev.id = c.revendeur_id and rev.zone_id = z.id
        where c.deleted_at is null and c.statut not in ('devis', 'annulee') and c.date_commande between p_debut and p_fin
          and (p_commercial is null or c.agent_id = p_commercial)
      ) cmd on true
      left join lateral (
        select count(*) as nb from public.visites v join rev on rev.id = v.revendeur_id and rev.zone_id = z.id
        where v.deleted_at is null and (v.arrivee_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
          and (p_commercial is null or v.agent_id = p_commercial)
      ) vis on true
      left join lateral (
        select count(*) as total,
          count(*) filter (where (rev.created_at at time zone 'Africa/Niamey')::date between p_debut and p_fin) as nouveaux
        from rev where rev.zone_id = z.id and (p_commercial is null or rev.commercial_id = p_commercial)
      ) port on true
      left join lateral (
        select sum(pa.montant) as montant from public.paiements pa join rev on rev.id = pa.revendeur_id and rev.zone_id = z.id
        where pa.deleted_at is null and pa.statut <> 'rejete'
          and (pa.encaisse_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
          and (p_commercial is null or pa.encaisse_par = p_commercial)
      ) enc on true
      where z.niveau::text = p_niveau and z.deleted_at is null
        and (coalesce(port.total, 0) > 0 or coalesce(cmd.nb, 0) > 0)
    ) t
  );
end $$;

-- ---------------------------------------------------------------------
-- 4. Saisonnalité : mois par mois, comparé à l'année précédente
-- ---------------------------------------------------------------------
create or replace function public.rapport_saisonnalite(p_annee int,
  p_region uuid default null, p_commercial uuid default null, p_produit uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.fn_verifier_rapport(make_date(p_annee - 1, 1, 1), make_date(p_annee, 12, 31));
  return (
    with ventes as (
      select extract(year from l.date_commande)::int as annee, extract(month from l.date_commande)::int as mois,
        sum(l.montant) as ca, sum(l.quantite) as quantite
      from public.fn_lignes_vendues(make_date(p_annee - 1, 1, 1), make_date(p_annee, 12, 31), p_region, p_commercial, p_produit) l
      group by 1, 2
    )
    select jsonb_agg(jsonb_build_object(
      'mois', m,
      'ca', coalesce(a.ca, 0), 'ca_precedente', coalesce(b.ca, 0),
      'quantite', coalesce(a.quantite, 0), 'quantite_precedente', coalesce(b.quantite, 0)
    ) order by m)
    from generate_series(1, 12) m
    left join ventes a on a.annee = p_annee and a.mois = m
    left join ventes b on b.annee = p_annee - 1 and b.mois = m
  );
end $$;

-- ---------------------------------------------------------------------
-- 5. Créances : par revendeur et par ancienneté, taux de recouvrement des
--    ventes de la période (payé / vendu).
-- ---------------------------------------------------------------------
create or replace function public.rapport_creances(p_debut date, p_fin date,
  p_region uuid default null, p_commercial uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.fn_verifier_rapport(p_debut, p_fin);
  return (
    with vendu as (
      select c.revendeur_id, sum(c.montant_total) as facture, sum(least(c.montant_paye, c.montant_total)) as paye
      from public.commandes c
      where c.deleted_at is null and c.statut not in ('devis', 'annulee') and c.date_commande between p_debut and p_fin
      group by c.revendeur_id
    )
    select coalesce(jsonb_agg(t order by t.total_du desc, t.facture desc), '[]'::jsonb) from (
      select r.id, r.nom, r.code, z.nom as zone, co.nom_complet as commercial,
        coalesce(v.facture, 0) as facture, coalesce(v.paye, 0) as paye,
        coalesce(cr.total_du, 0) as total_du, coalesce(cr.a_echoir, 0) as a_echoir,
        coalesce(cr.retard_30, 0) as retard_30, coalesce(cr.retard_60, 0) as retard_60,
        coalesce(cr.retard_90, 0) as retard_90, coalesce(cr.retard_plus, 0) as retard_plus,
        coalesce(cr.jours_retard_max, 0) as jours_retard_max
      from public.revendeurs r
      left join vendu v on v.revendeur_id = r.id
      left join public.creances_liste cr on cr.revendeur_id = r.id
      left join public.zones z on z.id = r.zone_id
      left join public.zones_regions zr on zr.zone_id = r.zone_id
      left join public.profiles co on co.id = r.commercial_id
      where r.deleted_at is null
        and (coalesce(v.facture, 0) > 0 or coalesce(cr.total_du, 0) > 0)
        and (p_region is null or zr.region_id = p_region)
        and (p_commercial is null or r.commercial_id = p_commercial)
    ) t
  );
end $$;

-- ---------------------------------------------------------------------
-- 6. Stock : état, valeur, sorties, lots proches de la péremption, pertes
-- ---------------------------------------------------------------------
create or replace function public.rapport_stock(p_debut date, p_fin date, p_produit uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_jours constant int := coalesce((select (pr.valeur #>> '{}')::int from public.parametres pr where pr.cle = 'peremption_alerte_jours'), 30);
begin
  perform public.fn_verifier_rapport(p_debut, p_fin);
  return (
    select coalesce(jsonb_agg(t order by t.nom), '[]'::jsonb) from (
      select p.id, p.nom, p.code, p.unite, p.seuil_stock_bas,
        coalesce(s.entrepot, 0) as entrepot, coalesce(s.commerciaux, 0) as commerciaux,
        coalesce(s.total, 0) as total, coalesce(s.valeur, 0) as valeur,
        coalesce(m.sorties, 0) as sorties, coalesce(m.pertes, 0) as pertes, coalesce(m.pertes_valeur, 0) as pertes_valeur,
        coalesce(l.lots, 0) as lots_proches
      from public.produits p
      left join lateral (
        select sum(se.quantite) filter (where se.type_emplacement = 'entrepot') as entrepot,
          sum(se.quantite) filter (where se.type_emplacement = 'agent') as commerciaux,
          sum(se.quantite) as total, sum(se.valeur) filter (where se.quantite > 0) as valeur
        from public.stock_emplacements se
        where se.produit_id = p.id and se.type_emplacement in ('entrepot', 'agent')
      ) s on true
      left join lateral (
        select sum(mv.quantite) filter (where mv.type = 'livraison') as sorties,
          sum(mv.quantite) filter (where mv.type in ('perte', 'peremption')) as pertes,
          sum(mv.quantite * k.cout_unitaire) filter (where mv.type in ('perte', 'peremption')) as pertes_valeur
        from public.mouvements_stock mv
        left join lateral (
          select cp.cout_unitaire from public.couts_produits cp
          where cp.produit_id = mv.produit_id and cp.date_debut <= (mv.effectue_le at time zone 'Africa/Niamey')::date
          order by cp.date_debut desc limit 1
        ) k on true
        where mv.produit_id = p.id and (mv.effectue_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
      ) m on true
      left join lateral (
        select count(*) as lots from public.lots_stock ls
        where ls.produit_id = p.id and ls.quantite > 0 and ls.date_peremption <= public.aujourdhui() + v_jours
      ) l on true
      where p.deleted_at is null and (p_produit is null or p.id = p_produit)
    ) t
  );
end $$;

-- ---------------------------------------------------------------------
-- 7. Activité terrain : par commercial
-- ---------------------------------------------------------------------
create or replace function public.rapport_terrain(p_debut date, p_fin date,
  p_region uuid default null, p_commercial uuid default null, p_jours int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.fn_verifier_rapport(p_debut, p_fin);
  return (
    select coalesce(jsonb_agg(t order by t.nom), '[]'::jsonb) from (
      select p.id, p.nom_complet as nom, p.code_agent as code,
        coalesce(j.jours, 0) as jours, j.debut_moyen, j.fin_moyenne,
        coalesce(v.visites, 0) as visites, coalesce(v.confirmes, 0) as confirmes,
        coalesce(v.non_confirmes, 0) as non_confirmes, coalesce(v.sans_resultat, 0) as sans_resultat,
        v.duree_moyenne, coalesce(v.points_de_vente, 0) as points_de_vente,
        mo.motifs, coalesce(pf.portefeuille, 0) as portefeuille, coalesce(pf.non_visites, 0) as non_visites
      from public.profiles p
      left join public.zones_regions zr on zr.zone_id = p.zone_id
      left join lateral (
        select count(*) as jours,
          to_char(make_interval(secs => avg(extract(epoch from (jo.debut_le at time zone 'Africa/Niamey')::time))), 'HH24:MI') as debut_moyen,
          to_char(make_interval(secs => avg(extract(epoch from (jo.fin_le at time zone 'Africa/Niamey')::time))), 'HH24:MI') as fin_moyenne
        from public.journees_agent jo
        where jo.agent_id = p.id and jo.deleted_at is null and jo.jour between p_debut and p_fin
      ) j on true
      left join lateral (
        select count(*) as visites,
          count(*) filter (where vi.passage_confirme) as confirmes,
          count(*) filter (where not vi.passage_confirme) as non_confirmes,
          count(*) filter (where vi.motif_sans_resultat is not null) as sans_resultat,
          round(avg(extract(epoch from vi.depart_le - vi.arrivee_le) / 60) filter (where vi.depart_le is not null)) as duree_moyenne,
          count(distinct vi.revendeur_id) as points_de_vente
        from public.visites vi
        left join public.revendeurs r on r.id = vi.revendeur_id
        left join public.zones_regions rz on rz.zone_id = r.zone_id
        where vi.agent_id = p.id and vi.deleted_at is null
          and (vi.arrivee_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
          and (p_region is null or rz.region_id = p_region)
      ) v on true
      left join lateral (
        select jsonb_object_agg(x.motif, x.n) as motifs from (
          select vi.motif_sans_resultat::text as motif, count(*) as n from public.visites vi
          where vi.agent_id = p.id and vi.deleted_at is null and vi.motif_sans_resultat is not null
            and (vi.arrivee_le at time zone 'Africa/Niamey')::date between p_debut and p_fin
          group by 1
        ) x
      ) mo on true
      -- Revendeurs de son portefeuille sans visite depuis N jours.
      left join lateral (
        select count(*) as portefeuille,
          count(*) filter (where not exists (
            select 1 from public.visites vi where vi.revendeur_id = r.id and vi.deleted_at is null
              and (vi.arrivee_le at time zone 'Africa/Niamey')::date > public.aujourdhui() - p_jours
          )) as non_visites
        from public.revendeurs r
        where r.commercial_id = p.id and r.deleted_at is null and r.statut <> 'inactif'
      ) pf on true
      where p.role = 'commercial' and p.deleted_at is null
        and (p_commercial is null or p.id = p_commercial)
        and (p_region is null or zr.region_id = p_region or coalesce(v.visites, 0) > 0)
        and (p.actif or coalesce(j.jours, 0) > 0)
    ) t
  );
end $$;

-- ---------------------------------------------------------------------
-- 8. Prévision de la demande (indicative) : pour chacun des trois mois à
--    venir, les quantités du même mois l'an dernier, corrigées de la
--    tendance (trois derniers mois comparés aux mêmes mois un an plus tôt,
--    entre ×0,5 et ×2) ; sans historique, la moyenne des trois derniers mois.
-- ---------------------------------------------------------------------
create or replace function public.rapport_prevision(p_region uuid default null, p_produit uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_mois constant date := date_trunc('month', public.aujourdhui())::date;
begin
  perform public.fn_verifier_rapport((v_mois - interval '15 months')::date, public.aujourdhui());
  return jsonb_build_object(
    'mois', jsonb_build_array((v_mois + interval '1 month')::date, (v_mois + interval '2 months')::date, (v_mois + interval '3 months')::date),
    'lignes', (
      with hist as (
        select l.produit_id, date_trunc('month', l.date_commande)::date as mois, sum(l.quantite) as quantite
        from public.fn_lignes_vendues((v_mois - interval '15 months')::date, (v_mois - interval '1 day')::date, p_region, null, p_produit) l
        group by 1, 2
      ),
      base as (
        select p.id, p.nom, p.unite,
          coalesce((select sum(h.quantite) from hist h where h.produit_id = p.id
                    and h.mois between (v_mois - interval '3 months')::date and (v_mois - interval '1 month')::date), 0) as recent,
          coalesce((select sum(h.quantite) from hist h where h.produit_id = p.id
                    and h.mois between (v_mois - interval '15 months')::date and (v_mois - interval '13 months')::date), 0) as recent_an_passe
        from public.produits p
        where p.deleted_at is null and p.actif and (p_produit is null or p.id = p_produit)
      )
      select coalesce(jsonb_agg(t order by t.nom), '[]'::jsonb) from (
        select b.id, b.nom, b.unite,
          case when b.recent_an_passe > 0 then round(least(2, greatest(.5, b.recent / b.recent_an_passe)), 2) end as tendance,
          (
            select jsonb_agg(
              case when an_passe.q > 0
                then ceil(an_passe.q * case when b.recent_an_passe > 0 then least(2, greatest(.5, b.recent / b.recent_an_passe)) else 1 end)
                else ceil(b.recent / 3)
              end order by k)
            from generate_series(1, 3) k
            cross join lateral (
              select coalesce(sum(h.quantite), 0) as q from hist h
              where h.produit_id = b.id and h.mois = (v_mois + make_interval(months => k - 12))::date
            ) an_passe
          ) as quantites,
          (
            select jsonb_agg(coalesce((select sum(h.quantite) from hist h
              where h.produit_id = b.id and h.mois = (v_mois + make_interval(months => k - 12))::date), 0) order by k)
            from generate_series(1, 3) k
          ) as an_passe
        from base b
      ) t
    )
  );
end $$;

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
revoke all on function
  public.fn_verifier_rapport(date, date),
  public.fn_lignes_vendues(date, date, uuid, uuid, uuid)
from public, anon, authenticated;
grant execute on function
  public.fn_verifier_rapport(date, date),
  public.fn_lignes_vendues(date, date, uuid, uuid, uuid)
to service_role;

revoke all on function
  public.rapport_ventes(date, date, text, uuid, uuid, uuid),
  public.rapport_commerciaux(date, date, uuid, uuid),
  public.rapport_zones(date, date, text, uuid),
  public.rapport_saisonnalite(int, uuid, uuid, uuid),
  public.rapport_creances(date, date, uuid, uuid),
  public.rapport_stock(date, date, uuid),
  public.rapport_terrain(date, date, uuid, uuid, int),
  public.rapport_prevision(uuid, uuid)
from public, anon;
grant execute on function
  public.rapport_ventes(date, date, text, uuid, uuid, uuid),
  public.rapport_commerciaux(date, date, uuid, uuid),
  public.rapport_zones(date, date, text, uuid),
  public.rapport_saisonnalite(int, uuid, uuid, uuid),
  public.rapport_creances(date, date, uuid, uuid),
  public.rapport_stock(date, date, uuid),
  public.rapport_terrain(date, date, uuid, uuid, int),
  public.rapport_prevision(uuid, uuid)
to authenticated, service_role;
