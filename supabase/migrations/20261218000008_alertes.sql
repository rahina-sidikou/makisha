-- =====================================================================
-- Module 10a : alertes (cahier, 3.13 et 4.6)
-- =====================================================================
-- Les alertes sont créées par la base, jamais à la main. Le siège les
-- marque « vues » ou « résolues » ; il ne change rien d'autre. Ce module
-- ajoute la dernière alerte du cahier encore absente : revendeur inactif.

-- ---------------------------------------------------------------------
-- 1. Suivi d'une alerte : vue, résolue (date et auteur)
-- ---------------------------------------------------------------------
create or replace function public.fn_preparer_alerte() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Un utilisateur ne change que le statut ; le texte vient de la base.
  if auth.uid() is not null and (new.type, new.gravite, new.titre, new.message, new.revendeur_id, new.produit_id,
      new.lot_id, new.emplacement_id, new.commande_id, new.agent_id, new.visite_id, new.created_at)
    is distinct from (old.type, old.gravite, old.titre, old.message, old.revendeur_id, old.produit_id,
      old.lot_id, old.emplacement_id, old.commande_id, old.agent_id, old.visite_id, old.created_at) then
    raise exception 'Seul le statut d''une alerte se modifie' using errcode = '42501';
  end if;
  if new.statut is distinct from old.statut then
    if old.statut = 'resolue' then
      raise exception 'Cette alerte est déjà résolue' using errcode = '23514';
    end if;
    if new.statut = 'resolue' then
      -- Résolue par la base : la date est déjà posée, pas d'auteur.
      if new.resolue_le is null then
        new.resolue_par := auth.uid();
      end if;
      new.resolue_le := coalesce(new.resolue_le, now());
    end if;
  end if;
  return new;
end $$;

create trigger trg_preparer_alerte before update on public.alertes
  for each row execute function public.fn_preparer_alerte();

-- ---------------------------------------------------------------------
-- 2. Revendeur inactif : aucune commande depuis N jours (réglage
--    revendeur_inactif_jours, 30 par défaut). Vérifié chaque matin ; une
--    nouvelle commande ferme l'alerte aussitôt. Une seule alerte par
--    période d'inactivité : résolue à la main, elle ne revient pas le
--    lendemain.
-- ---------------------------------------------------------------------
create or replace function public.fn_surveiller_inactifs() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_seuil constant int := coalesce((select (p.valeur #>> '{}')::int from public.parametres p where p.cle = 'revendeur_inactif_jours'), 30);
  v_nombre int;
begin
  insert into public.alertes (type, gravite, titre, message, revendeur_id, agent_id)
  select 'revendeur_inactif',
    case when s.jours_sans_commande >= 2 * v_seuil then 'attention' else 'info' end::public.gravite_alerte,
    'Revendeur inactif : ' || s.nom,
    case when s.derniere_commande_le is null
      then 'Aucune commande depuis son enregistrement, il y a ' || s.jours_sans_commande || ' jours.'
      else 'Aucune commande depuis ' || s.jours_sans_commande || ' jours (dernière le ' || to_char(s.derniere_commande_le, 'DD/MM/YYYY') || ').'
    end,
    s.id, s.commercial_id
  from public.revendeurs_synthese s
  where s.deleted_at is null and s.statut = 'actif' and s.jours_sans_commande >= v_seuil
    and not exists (
      select 1 from public.alertes a
      where a.type = 'revendeur_inactif' and a.revendeur_id = s.id
        and (a.created_at at time zone 'Africa/Niamey')::date >= coalesce(s.derniere_commande_le, '-infinity'::date)
    )
  on conflict do nothing;
  get diagnostics v_nombre = row_count;

  -- Revendeur reparti, suspendu ou mis à la corbeille : l'alerte se ferme.
  update public.alertes a set statut = 'resolue', resolue_le = now()
  where a.type = 'revendeur_inactif' and a.statut <> 'resolue'
    and not exists (
      select 1 from public.revendeurs_synthese s
      where s.id = a.revendeur_id and s.deleted_at is null and s.statut = 'actif' and s.jours_sans_commande >= v_seuil
    );
  return v_nombre;
end $$;

create or replace function public.fn_reveiller_revendeur() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.alertes a set statut = 'resolue', resolue_le = now()
  where a.type = 'revendeur_inactif' and a.revendeur_id = new.revendeur_id and a.statut <> 'resolue';
  return null;
end $$;

create trigger trg_reveiller_revendeur after insert or update of statut on public.commandes
  for each row when (new.statut not in ('devis', 'annulee'))
  execute function public.fn_reveiller_revendeur();

-- Chaque matin à 6 h 45 (Niamey), après les péremptions et les relances.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $cron$select cron.schedule('makisha-inactifs', '45 5 * * *', 'select public.fn_surveiller_inactifs()')$cron$;
  end if;
end $$;

-- Alerte de plafond : montants écrits « 530 000 FCFA ».
create or replace function public.fn_surveiller_credit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_revendeur record;
  v_du numeric;
  v_retard numeric;
begin
  if new.statut in ('devis', 'annulee') or new.deleted_at is not null or new.montant_paye >= new.montant_total then
    return null;
  end if;

  select r.nom, r.plafond_credit into v_revendeur from public.revendeurs r where r.id = new.revendeur_id;
  select coalesce(cr.total_du, 0), coalesce(cr.total_en_retard, 0) into v_du, v_retard
  from public.creances_revendeurs cr where cr.revendeur_id = new.revendeur_id;
  v_du := coalesce(v_du, 0);
  v_retard := coalesce(v_retard, 0);

  if v_du > v_revendeur.plafond_credit or v_retard > 0 then
    insert into public.alertes (type, gravite, titre, message, revendeur_id, commande_id, agent_id)
    values (
      'plafond_depasse', 'attention',
      'Vente à crédit au-delà de la limite pour ' || v_revendeur.nom,
      case when v_retard > 0
        then 'Commande ' || new.numero || ' alors que ' || public.fn_texte_montant(v_retard) || ' sont en retard.'
        else 'Commande ' || new.numero || ' : le revendeur doit ' || public.fn_texte_montant(v_du) || ' pour un plafond de '
             || public.fn_texte_montant(v_revendeur.plafond_credit) || '.'
      end,
      new.revendeur_id, null, new.agent_id
    )
    on conflict do nothing;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------
-- 3. Liste des alertes, avec le nom de l'élément concerné
-- ---------------------------------------------------------------------
create view public.alertes_liste with (security_invoker = true) as
select
  a.id,
  a.type,
  a.gravite,
  a.titre,
  a.message,
  a.statut,
  a.created_at,
  a.updated_at,
  a.resolue_le,
  rp.nom_complet as resolue_par_nom,
  a.revendeur_id,
  r.nom as revendeur_nom,
  a.produit_id,
  p.nom as produit_nom,
  a.lot_id,
  l.numero_lot,
  a.emplacement_id,
  coalesce(en.nom, pe.nom_complet) as emplacement_nom,
  en.id is not null as emplacement_entrepot,
  a.commande_id,
  c.numero as commande_numero,
  a.agent_id,
  ag.nom_complet as agent_nom,
  a.visite_id
from public.alertes a
left join public.revendeurs r on r.id = a.revendeur_id
left join public.produits p on p.id = a.produit_id
left join public.lots l on l.id = a.lot_id
left join public.entrepots en on en.id = a.emplacement_id
left join public.profiles pe on pe.id = a.emplacement_id
left join public.commandes c on c.id = a.commande_id
left join public.profiles ag on ag.id = a.agent_id
left join public.profiles rp on rp.id = a.resolue_par;

-- ---------------------------------------------------------------------
-- 4. Droits
-- ---------------------------------------------------------------------
revoke all on public.alertes_liste from public, anon, authenticated;
grant select on public.alertes_liste to authenticated;
grant all on public.alertes_liste to service_role;

revoke all on function
  public.fn_preparer_alerte(),
  public.fn_surveiller_inactifs(),
  public.fn_reveiller_revendeur()
from public, anon, authenticated;
grant execute on function
  public.fn_preparer_alerte(),
  public.fn_surveiller_inactifs(),
  public.fn_reveiller_revendeur()
to service_role;
