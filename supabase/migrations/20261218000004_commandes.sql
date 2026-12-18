-- =====================================================================
-- MAKISHA — module 6 : commandes
-- =====================================================================
-- Règles du cahier des charges (sections 3.5 et 3.6) :
--   * le prix de chaque ligne vient du tarif (module 5) : prix, remise,
--     produits offerts et promotion sont calculés par la base, jamais
--     saisis ; les totaux de la commande aussi (déjà en place) ;
--   * statuts : devis → confirmée → en préparation → (livraison) ;
--     « en livraison » et « livrée » viennent uniquement d'une livraison ;
--     une annulation exige un motif ;
--   * un revendeur suspendu ne passe pas de nouvelle commande ;
--   * plafond de crédit dépassé ou échéance en retard : la vente est
--     conservée (le téléphone a pu la faire hors ligne) et le siège
--     reçoit une alerte ;
--   * numéro : donné par le téléphone (C07-2026-00123) ; pour une
--     commande saisie au bureau, la base donne S-2026-00001.
-- =====================================================================

alter type public.type_alerte add value if not exists 'plafond_depasse';

alter table public.commandes
  add column motif_annulation text,
  add column annulee_le timestamptz,
  add column annulee_par uuid references public.profiles (id) on delete set null;

create sequence public.commandes_siege_seq;

-- Coordonnées de l'entreprise imprimées sur les documents (modifiables au
-- module Administration).
insert into public.parametres (cle, valeur, description) values
  ('entreprise_nom', '"Makisha"', 'Nom de l''entreprise sur les devis, bons de livraison et factures'),
  ('entreprise_adresse', '"Niamey, Niger"', 'Adresse de l''entreprise sur les documents'),
  ('entreprise_telephone', '""', 'Téléphone de l''entreprise sur les documents'),
  ('entreprise_identifiant', '""', 'NIF ou RCCM de l''entreprise sur les documents')
on conflict (cle) do nothing;

-- ---------------------------------------------------------------------
-- 1. Création et changements de statut
-- ---------------------------------------------------------------------
create or replace function public.fn_preparer_commande() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_direct constant boolean := auth.uid() is not null and pg_trigger_depth() = 1;
begin
  if tg_op = 'INSERT' then
    -- Saisie au bureau : numéro donné par la base.
    if nullif(btrim(new.numero), '') is null then
      new.numero := 'S-' || to_char(new.date_commande, 'YYYY') || '-'
        || lpad(nextval('public.commandes_siege_seq')::text, 5, '0');
    end if;

    if exists (select 1 from public.revendeurs r where r.id = new.revendeur_id and r.statut = 'suspendu') then
      raise exception 'Ce revendeur est suspendu : aucune nouvelle commande tant que le siège n''a pas levé la suspension'
        using errcode = '23514';
    end if;

    if new.statut in ('en_livraison', 'livree') and v_direct then
      raise exception 'Une commande devient « en livraison » ou « livrée » par sa livraison, jamais à la main'
        using errcode = '42501';
    end if;
    if new.statut = 'annulee' then
      raise exception 'Une commande ne se crée pas déjà annulée' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.revendeur_id <> old.revendeur_id then
    raise exception 'Le revendeur d''une commande ne change pas : annulez-la et créez-en une autre'
      using errcode = '23514';
  end if;

  if new.statut is distinct from old.statut and v_direct then
    if old.statut = 'devis' and new.statut not in ('confirmee', 'annulee') then
      raise exception 'Un devis devient une commande confirmée, ou il est annulé' using errcode = '23514';
    end if;
    if new.statut in ('en_livraison', 'livree') then
      raise exception 'Une commande devient « en livraison » ou « livrée » par sa livraison, jamais à la main'
        using errcode = '42501';
    end if;
    if new.statut = 'devis' then
      raise exception 'Une commande confirmée ne redevient pas un devis' using errcode = '23514';
    end if;
    if old.statut in ('livree', 'annulee') and not public.est_siege() then
      raise exception 'Une commande livrée ou annulée ne se modifie plus sur le terrain' using errcode = '42501';
    end if;
  end if;

  if new.statut = 'annulee' and old.statut <> 'annulee' then
    if nullif(btrim(new.motif_annulation), '') is null then
      raise exception 'Indiquez le motif de l''annulation' using errcode = '23514';
    end if;
    new.annulee_le := now();
    new.annulee_par := auth.uid();
  elsif new.statut <> 'annulee' and old.statut = 'annulee' then
    -- Remise en route par le siège : on efface l'annulation.
    new.motif_annulation := null;
    new.annulee_le := null;
    new.annulee_par := null;
  end if;
  return new;
end $$;

create trigger trg_preparer_commande before insert or update on public.commandes
  for each row execute function public.fn_preparer_commande();

-- ---------------------------------------------------------------------
-- 2. Le prix de chaque ligne vient du tarif
-- ---------------------------------------------------------------------
create or replace function public.fn_tarifer_ligne() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_commande record;
  v_tarif record;
begin
  -- Ligne retirée : rien à tarifer.
  if new.deleted_at is not null then
    return new;
  end if;

  -- Ni le produit ni la quantité ne changent : le prix enregistré reste,
  -- quoi qu'on essaie d'y écrire.
  if tg_op = 'UPDATE' and new.produit_id = old.produit_id and new.quantite = old.quantite
    and new.commande_id = old.commande_id and old.deleted_at is null
  then
    new.prix_unitaire := old.prix_unitaire;
    new.remise := old.remise;
    new.quantite_gratuite := old.quantite_gratuite;
    new.promotion_id := old.promotion_id;
    return new;
  end if;

  select c.date_commande, r.niveau, r.zone_id into v_commande
  from public.commandes c
  join public.revendeurs r on r.id = c.revendeur_id
  where c.id = new.commande_id;

  if tg_op = 'INSERT' or new.produit_id <> old.produit_id then
    if not exists (
      select 1 from public.produits p where p.id = new.produit_id and p.actif and p.deleted_at is null
    ) then
      raise exception 'Ce produit n''est plus en vente' using errcode = '23514';
    end if;
  end if;

  select * into v_tarif
  from public.tarif_calcule(new.produit_id, v_commande.niveau, v_commande.zone_id, new.quantite, v_commande.date_commande);

  new.prix_unitaire := v_tarif.prix_unitaire;
  new.remise := v_tarif.remise;
  new.quantite_gratuite := v_tarif.quantite_gratuite;
  new.promotion_id := v_tarif.promotion_id;
  return new;
end $$;

create trigger trg_tarifer_ligne before insert or update on public.commande_lignes
  for each row execute function public.fn_tarifer_ligne();

-- ---------------------------------------------------------------------
-- 3. Plafond de crédit dépassé ou retard : alerte pour le siège
-- ---------------------------------------------------------------------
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
        then 'Commande ' || new.numero || ' alors que ' || v_retard::bigint || ' FCFA sont en retard.'
        else 'Commande ' || new.numero || ' : le revendeur doit ' || v_du::bigint || ' FCFA pour un plafond de '
             || v_revendeur.plafond_credit::bigint || ' FCFA.'
      end,
      new.revendeur_id, null, new.agent_id
    )
    on conflict do nothing;
  end if;
  return null;
end $$;

create trigger trg_surveiller_credit after update of montant_total, statut on public.commandes
  for each row execute function public.fn_surveiller_credit();

-- ---------------------------------------------------------------------
-- 4. Enregistrer une commande en une fois (tableau de bord)
-- ---------------------------------------------------------------------
-- p_commande : revendeur_id, agent_id, type, statut (devis ou confirmee),
-- date_livraison_souhaitee, notes. p_lignes : [{produit_id, quantite}].
-- Les droits sont ceux de la personne connectée (règles d'accès).
create or replace function public.enregistrer_commande(p_id uuid, p_commande jsonb, p_lignes jsonb)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_ligne jsonb;
begin
  if jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Une commande contient au moins un produit' using errcode = '23514';
  end if;

  if v_id is null then
    insert into public.commandes (revendeur_id, agent_id, type, statut, date_livraison_souhaitee, notes)
    values (
      (p_commande ->> 'revendeur_id')::uuid,
      nullif(p_commande ->> 'agent_id', '')::uuid,
      coalesce(p_commande ->> 'type', 'prevente')::public.type_commande,
      coalesce(p_commande ->> 'statut', 'confirmee')::public.statut_commande,
      nullif(p_commande ->> 'date_livraison_souhaitee', '')::date,
      nullif(btrim(p_commande ->> 'notes'), '')
    )
    returning id into v_id;
  else
    update public.commandes c
    set agent_id = nullif(p_commande ->> 'agent_id', '')::uuid,
        type = coalesce(p_commande ->> 'type', c.type::text)::public.type_commande,
        date_livraison_souhaitee = nullif(p_commande ->> 'date_livraison_souhaitee', '')::date,
        notes = nullif(btrim(p_commande ->> 'notes'), '')
    where c.id = v_id;
    if not found then
      raise exception 'Commande introuvable ou non modifiable' using errcode = '42501';
    end if;
    -- Les anciennes lignes sont retirées (tracé au journal), puis remplacées.
    update public.commande_lignes set deleted_at = now()
    where commande_id = v_id and deleted_at is null;
  end if;

  for v_ligne in select * from jsonb_array_elements(p_lignes) loop
    insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire)
    values (v_id, (v_ligne ->> 'produit_id')::uuid, (v_ligne ->> 'quantite')::numeric, 0);
  end loop;
  return v_id;
end $$;

-- Un devis devient une commande : date du jour, prix du jour.
create or replace function public.confirmer_devis(p_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.commandes c
  set statut = 'confirmee',
      date_commande = public.aujourdhui(),
      date_echeance = public.aujourdhui() + coalesce((select r.delai_paiement_jours from public.revendeurs r where r.id = c.revendeur_id), 0)
  where c.id = p_id and c.statut = 'devis';
  if not found then
    raise exception 'Ce devis est introuvable ou déjà confirmé' using errcode = '23514';
  end if;
  -- Prix du jour : chaque ligne est retirée puis saisie de nouveau.
  with anciennes as (
    update public.commande_lignes set deleted_at = now()
    where commande_id = p_id and deleted_at is null
    returning produit_id, quantite
  )
  insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire)
  select p_id, a.produit_id, a.quantite, 0 from anciennes a;
end $$;

-- ---------------------------------------------------------------------
-- 5. Vues du tableau de bord
-- ---------------------------------------------------------------------
create view public.commandes_liste with (security_invoker = true) as
select
  c.id,
  c.numero,
  c.type,
  c.statut,
  c.date_commande,
  c.date_livraison_souhaitee,
  c.date_echeance,
  c.montant_brut,
  c.montant_remise,
  c.montant_total,
  c.montant_paye,
  c.statut_paiement,
  greatest(c.montant_total - c.montant_paye, 0) as reste_du,
  (c.statut not in ('devis', 'annulee') and c.montant_paye < c.montant_total
    and c.date_echeance < public.aujourdhui()) as en_retard,
  c.motif_annulation,
  c.annulee_le,
  an.nom_complet as annulee_par_nom,
  c.notes,
  c.saisie_le,
  c.created_at,
  c.visite_id,
  c.latitude,
  c.longitude,
  c.revendeur_id,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.telephone as revendeur_telephone,
  r.adresse as revendeur_adresse,
  r.zone_id,
  z.nom as zone_nom,
  zr.region_id,
  c.agent_id,
  ag.nom_complet as agent_nom,
  ag.code_agent,
  c.cree_par,
  cp.nom_complet as cree_par_nom,
  (select count(*) from public.commande_lignes l where l.commande_id = c.id and l.deleted_at is null) as nb_lignes
from public.commandes c
join public.revendeurs r on r.id = c.revendeur_id
left join public.zones z on z.id = r.zone_id
left join public.zones_regions zr on zr.zone_id = r.zone_id
left join public.profiles ag on ag.id = c.agent_id
left join public.profiles cp on cp.id = c.cree_par
left join public.profiles an on an.id = c.annulee_par
where c.deleted_at is null;

create view public.commande_lignes_detail with (security_invoker = true) as
select
  l.id,
  l.commande_id,
  l.produit_id,
  p.code as produit_code,
  p.nom as produit_nom,
  p.unite,
  l.quantite,
  l.quantite_gratuite,
  l.prix_unitaire,
  l.remise,
  l.montant_ligne,
  l.promotion_id,
  pr.nom as promotion_nom,
  l.created_at
from public.commande_lignes l
join public.produits p on p.id = l.produit_id
left join public.promotions pr on pr.id = l.promotion_id
where l.deleted_at is null;

create view public.commande_paiements with (security_invoker = true) as
select
  a.id,
  a.commande_id,
  a.montant,
  pa.id as paiement_id,
  pa.numero,
  pa.encaisse_le,
  pa.statut,
  mp.libelle as mode,
  ep.nom_complet as encaisse_par_nom
from public.paiement_affectations a
join public.paiements pa on pa.id = a.paiement_id
join public.modes_paiement mp on mp.code = pa.mode_code
left join public.profiles ep on ep.id = pa.encaisse_par
where a.deleted_at is null and pa.deleted_at is null;

-- ---------------------------------------------------------------------
-- 6. Droits
-- ---------------------------------------------------------------------
revoke all on public.commandes_liste, public.commande_lignes_detail, public.commande_paiements
  from public, anon, authenticated;
grant select on public.commandes_liste, public.commande_lignes_detail, public.commande_paiements to authenticated;
grant all on public.commandes_liste, public.commande_lignes_detail, public.commande_paiements to service_role;

revoke all on sequence public.commandes_siege_seq from public, anon, authenticated;
grant usage on sequence public.commandes_siege_seq to service_role;

revoke all on function public.fn_preparer_commande() from public, anon, authenticated;
revoke all on function public.fn_tarifer_ligne() from public, anon, authenticated;
revoke all on function public.fn_surveiller_credit() from public, anon, authenticated;
revoke all on function public.enregistrer_commande(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.confirmer_devis(uuid) from public, anon;
grant execute on function public.fn_preparer_commande(), public.fn_tarifer_ligne(), public.fn_surveiller_credit()
  to service_role;
grant execute on function public.enregistrer_commande(uuid, jsonb, jsonb), public.confirmer_devis(uuid)
  to authenticated, service_role;
