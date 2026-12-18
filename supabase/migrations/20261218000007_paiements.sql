-- =====================================================================
-- Module 9 : paiements, créances, relances (cahier, 3.9, 3.10 et 4.13)
-- =====================================================================
-- Le commercial enregistre un encaissement « en attente » ; le siège le
-- confirme ou le rejette (avec un motif). Un encaissement compte comme payé
-- dès sa saisie ; rejeté, les commandes redeviennent impayées. Il se répartit
-- par défaut sur les commandes les plus anciennes. Les relances (rappel
-- avant l'échéance, puis à intervalle réglable) sont préparées chaque jour
-- par la base et s'arrêtent dès que la commande est payée.

-- ---------------------------------------------------------------------
-- 1. Réglages : rythme et modèles des relances (modifiables par l'admin)
-- ---------------------------------------------------------------------
-- Les modèles en haoussa et en zarma restent vides tant que l'entreprise ne
-- les a pas écrits : le message part alors en français.
insert into public.parametres (cle, valeur, description) values
  ('relance_jours_avant', '3', 'Rappel envoyé ce nombre de jours avant l''échéance'),
  ('relance_intervalle_jours', '7', 'Après l''échéance, une relance tous les … jours tant que ce n''est pas payé'),
  ('relance_modele_avant_fr', to_jsonb('Bonjour {revendeur}, petit rappel de {entreprise} : la commande {numero} ({montant}) est à payer avant le {echeance}. Merci !'::text),
   'Rappel avant l''échéance, en français'),
  ('relance_modele_apres_fr', to_jsonb('Bonjour {revendeur}, la commande {numero} de {entreprise} est en retard de {jours} jours : il reste {montant} à payer. Merci de régulariser.'::text),
   'Relance après l''échéance, en français'),
  ('relance_modele_avant_ha', '""', 'Rappel avant l''échéance, en haoussa'),
  ('relance_modele_apres_ha', '""', 'Relance après l''échéance, en haoussa'),
  ('relance_modele_avant_dje', '""', 'Rappel avant l''échéance, en zarma'),
  ('relance_modele_apres_dje', '""', 'Relance après l''échéance, en zarma')
on conflict (cle) do nothing;

create sequence public.recus_siege_seq;

-- ---------------------------------------------------------------------
-- 2. Règles d'un encaissement
-- ---------------------------------------------------------------------
create or replace function public.fn_preparer_paiement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_mode record;
begin
  if tg_op = 'INSERT' then
    -- Reçu saisi au bureau : numéro donné par la base.
    if nullif(btrim(new.numero), '') is null then
      new.numero := 'R-' || to_char(public.aujourdhui(), 'YYYY') || '-'
        || lpad(nextval('public.recus_siege_seq')::text, 5, '0');
    end if;
    select m.libelle, m.actif, m.reference_obligatoire into v_mode from public.modes_paiement m where m.code = new.mode_code;
    if not v_mode.actif then
      raise exception 'Ce mode de paiement n''est plus proposé' using errcode = '23514';
    end if;
    if v_mode.reference_obligatoire and nullif(btrim(new.reference_transaction), '') is null then
      raise exception 'Indiquez la référence de la transaction : elle est obligatoire pour %', v_mode.libelle
        using errcode = '23514';
    end if;
    -- Sur le terrain, la photo du reçu accompagne la référence (cahier, 3.9).
    if public.est_commercial() and v_mode.reference_obligatoire and new.recu_url is null then
      raise exception 'Ajoutez la photo du reçu de la transaction' using errcode = '23514';
    end if;
    new.reference_transaction := nullif(btrim(new.reference_transaction), '');
    if new.statut <> 'en_attente' then
      new.valide_par := coalesce(auth.uid(), new.valide_par);
      new.valide_le := coalesce(new.valide_le, now());
    end if;
  elsif new.statut is distinct from old.statut then
    if new.statut = 'en_attente' then
      raise exception 'Un encaissement confirmé ou rejeté ne revient pas « en attente »' using errcode = '23514';
    end if;
    if new.statut = 'rejete' and nullif(btrim(new.motif_rejet), '') is null then
      raise exception 'Indiquez le motif du rejet' using errcode = '23514';
    end if;
    if new.statut = 'confirme' then
      new.motif_rejet := null;
    end if;
    new.valide_par := coalesce(auth.uid(), new.valide_par);
    new.valide_le := now();
  end if;
  if new.statut = 'rejete' and nullif(btrim(new.motif_rejet), '') is null then
    raise exception 'Indiquez le motif du rejet' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_preparer_paiement before insert or update on public.paiements
  for each row execute function public.fn_preparer_paiement();

-- Ce qui reste à payer sur chaque commande d'un revendeur, de la plus
-- ancienne échéance à la plus récente.
create or replace view public.commandes_a_payer with (security_invoker = true) as
select
  c.id,
  c.numero,
  c.revendeur_id,
  c.agent_id,
  c.date_commande,
  c.date_echeance,
  c.montant_total,
  c.montant_paye,
  c.montant_total - c.montant_paye as reste_du,
  greatest(public.aujourdhui() - c.date_echeance, 0) as jours_retard
from public.commandes c
where c.deleted_at is null and c.statut not in ('devis', 'annulee') and c.montant_paye < c.montant_total;

-- Répartir ce qui n'est pas encore réparti d'un encaissement sur les
-- commandes impayées les plus anciennes. Renvoie le montant réparti.
create or replace function public.imputer_paiement(p_paiement uuid) returns numeric
language plpgsql set search_path = '' as $$
declare
  v_paiement record;
  v_reste numeric;
  v_part numeric;
  v_total numeric := 0;
  v_commande record;
begin
  select p.id, p.revendeur_id, p.montant, p.statut into v_paiement
  from public.paiements p where p.id = p_paiement and p.deleted_at is null;
  if v_paiement is null then
    raise exception 'Encaissement introuvable' using errcode = '42501';
  end if;
  if v_paiement.statut = 'rejete' then
    raise exception 'Un encaissement rejeté ne se répartit pas' using errcode = '23514';
  end if;
  v_reste := v_paiement.montant - coalesce((
    select sum(a.montant) from public.paiement_affectations a where a.paiement_id = p_paiement and a.deleted_at is null
  ), 0);

  -- Une commande déjà en partie payée par cet encaissement voit sa part complétée.
  for v_commande in
    select c.id, c.reste_du from public.commandes_a_payer c
    where c.revendeur_id = v_paiement.revendeur_id
    order by c.date_echeance nulls last, c.date_commande, c.numero
  loop
    exit when v_reste <= 0;
    v_part := least(v_reste, v_commande.reste_du);
    insert into public.paiement_affectations as a (paiement_id, commande_id, montant) values (p_paiement, v_commande.id, v_part)
    on conflict (paiement_id, commande_id) do update
      set montant = case when a.deleted_at is null then a.montant else 0 end + excluded.montant, deleted_at = null;
    v_reste := v_reste - v_part;
    v_total := v_total + v_part;
  end loop;
  return v_total;
end $$;

-- Encaissement reçu au bureau : il est confirmé d'office (le siège a
-- l'argent ou a vérifié la transaction), puis réparti.
-- p_paiement : revendeur_id, montant, mode_code, reference_transaction,
-- telephone_payeur, encaisse_le, notes. p_repartition : [{commande_id,
-- montant}] ; vide = sur les commandes les plus anciennes.
create or replace function public.enregistrer_paiement(p_paiement jsonb, p_repartition jsonb default null) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_ligne jsonb;
begin
  if not public.est_siege() then
    raise exception 'Seul le siège enregistre un paiement reçu au bureau' using errcode = '42501';
  end if;
  insert into public.paiements (revendeur_id, montant, mode_code, reference_transaction, telephone_payeur, encaisse_le, notes, statut)
  values (
    (p_paiement ->> 'revendeur_id')::uuid,
    (p_paiement ->> 'montant')::numeric,
    p_paiement ->> 'mode_code',
    nullif(btrim(p_paiement ->> 'reference_transaction'), ''),
    nullif(btrim(p_paiement ->> 'telephone_payeur'), ''),
    coalesce(nullif(p_paiement ->> 'encaisse_le', '')::timestamptz, now()),
    nullif(btrim(p_paiement ->> 'notes'), ''),
    'confirme'
  )
  returning id into v_id;

  if p_repartition is not null and jsonb_array_length(p_repartition) > 0 then
    for v_ligne in select * from jsonb_array_elements(p_repartition) loop
      if (v_ligne ->> 'montant')::numeric > 0 then
        insert into public.paiement_affectations (paiement_id, commande_id, montant)
        values (v_id, (v_ligne ->> 'commande_id')::uuid, (v_ligne ->> 'montant')::numeric);
      end if;
    end loop;
  else
    perform public.imputer_paiement(v_id);
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 3. Relances et alerte « impayé »
-- ---------------------------------------------------------------------
-- 92 500 FCFA
create or replace function public.fn_texte_montant(p_montant numeric) returns text
language sql immutable set search_path = '' as $$
  select replace(to_char(round(p_montant), 'FM999,999,999,999'), ',', ' ') || ' FCFA'
$$;

-- Le message d'une relance, dans la langue du revendeur (français si le
-- modèle n'est pas encore écrit dans sa langue).
create or replace function public.message_relance(p_commande uuid, p_avant boolean) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v record;
  v_modele text;
  v_entreprise text := coalesce((select p.valeur #>> '{}' from public.parametres p where p.cle = 'entreprise_nom'), 'Makisha');
  v_moment constant text := case when p_avant then 'avant' else 'apres' end;
begin
  select c.numero, c.date_echeance, c.montant_total - c.montant_paye as reste, r.nom, r.langue
  into v from public.commandes c join public.revendeurs r on r.id = c.revendeur_id where c.id = p_commande;
  select nullif(p.valeur #>> '{}', '') into v_modele from public.parametres p
  where p.cle = 'relance_modele_' || v_moment || '_' || v.langue::text;
  if v_modele is null then
    select p.valeur #>> '{}' into v_modele from public.parametres p where p.cle = 'relance_modele_' || v_moment || '_fr';
  end if;
  return replace(replace(replace(replace(replace(replace(coalesce(v_modele, ''),
    '{revendeur}', v.nom),
    '{numero}', v.numero),
    '{montant}', public.fn_texte_montant(v.reste)),
    '{echeance}', coalesce(to_char(v.date_echeance, 'DD/MM/YYYY'), '—')),
    '{jours}', greatest(public.aujourdhui() - v.date_echeance, 0)::text),
    '{entreprise}', v_entreprise);
end $$;

-- Chaque jour : rappels avant l'échéance, relances après, alertes
-- « impayé ». Renvoie le nombre de relances préparées.
create or replace function public.fn_planifier_relances() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_avant constant int := coalesce((select (p.valeur #>> '{}')::int from public.parametres p where p.cle = 'relance_jours_avant'), 3);
  v_intervalle constant int := greatest(coalesce((select (p.valeur #>> '{}')::int from public.parametres p where p.cle = 'relance_intervalle_jours'), 7), 1);
  v_commande record;
  v_nombre int := 0;
begin
  for v_commande in
    select c.id, c.numero, c.revendeur_id, c.agent_id, c.reste_du, c.date_echeance, c.jours_retard,
           r.nom as revendeur_nom, r.telephone
    from public.commandes_a_payer c
    join public.revendeurs r on r.id = c.revendeur_id and r.deleted_at is null
    where c.date_echeance is not null
  loop
    -- Rappel avant l'échéance (une seule fois).
    if v_commande.date_echeance > public.aujourdhui()
      and v_commande.date_echeance - public.aujourdhui() <= v_avant
      and not exists (select 1 from public.relances x where x.commande_id = v_commande.id and x.statut <> 'annulee')
    then
      insert into public.relances (revendeur_id, commande_id, canal, destinataire, message)
      values (v_commande.revendeur_id, v_commande.id, 'whatsapp', v_commande.telephone,
              public.message_relance(v_commande.id, true));
      v_nombre := v_nombre + 1;
    end if;

    if v_commande.jours_retard > 0 then
      -- Relance après l'échéance, puis à intervalle réglable.
      if not exists (
        select 1 from public.relances x
        where x.commande_id = v_commande.id and x.statut <> 'annulee'
          and x.planifiee_le > now() - make_interval(days => v_intervalle)
          and x.planifiee_le::date >= v_commande.date_echeance
      ) then
        insert into public.relances (revendeur_id, commande_id, canal, destinataire, message)
        values (v_commande.revendeur_id, v_commande.id, 'whatsapp', v_commande.telephone,
                public.message_relance(v_commande.id, false));
        v_nombre := v_nombre + 1;
      end if;
      -- Alerte « impayé » (une ouverte par commande).
      insert into public.alertes (type, gravite, titre, message, revendeur_id, commande_id, agent_id)
      values ('impaye', case when v_commande.jours_retard > 30 then 'critique' else 'attention' end::public.gravite_alerte,
        'Impayé : ' || v_commande.numero || ' (' || v_commande.revendeur_nom || ')',
        'En retard de ' || v_commande.jours_retard || ' jours : ' || public.fn_texte_montant(v_commande.reste_du) || ' à payer.',
        v_commande.revendeur_id, v_commande.id, v_commande.agent_id)
      on conflict do nothing;
    end if;
  end loop;

  -- Plus rien à payer : les alertes « impayé » se ferment.
  update public.alertes a set statut = 'resolue', resolue_le = now()
  where a.type = 'impaye' and a.statut <> 'resolue'
    and not exists (select 1 from public.commandes_a_payer c where c.id = a.commande_id and c.jours_retard > 0);
  return v_nombre;
end $$;

-- Commande payée : ses relances prévues s'arrêtent, son alerte se ferme.
create or replace function public.fn_suivre_paiement_commande() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.montant_paye >= new.montant_total and new.montant_total > 0 then
    update public.relances x set statut = 'annulee', erreur = 'Commande payée'
    where x.commande_id = new.id and x.statut = 'planifiee';
    update public.alertes a set statut = 'resolue', resolue_le = now()
    where a.type = 'impaye' and a.commande_id = new.id and a.statut <> 'resolue';
  else
    -- Paiement partiel, confirmé ou rejeté : les messages préparés par
    -- Makisha annoncent le nouveau reste à payer.
    update public.relances x
    set message = public.message_relance(new.id, x.planifiee_le::date < new.date_echeance)
    where x.commande_id = new.id and x.statut = 'planifiee' and x.cree_par is null;
  end if;
  return null;
end $$;

create trigger trg_suivre_paiement_commande after update of montant_paye on public.commandes
  for each row when (new.montant_paye is distinct from old.montant_paye)
  execute function public.fn_suivre_paiement_commande();

-- Relance envoyée, échouée ou annulée : la date et l'auteur suivent.
create or replace function public.fn_preparer_relance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if nullif(btrim(new.message), '') is null then
      raise exception 'Le message de la relance est vide' using errcode = '23514';
    end if;
    if exists (select 1 from public.commandes c where c.id = new.commande_id and c.revendeur_id <> new.revendeur_id) then
      raise exception 'Cette commande n''est pas celle de ce revendeur' using errcode = '23514';
    end if;
  elsif new.statut is distinct from old.statut then
    if old.statut <> 'planifiee' then
      raise exception 'Cette relance est déjà traitée' using errcode = '23514';
    end if;
    if new.statut = 'envoyee' then
      new.envoyee_le := coalesce(new.envoyee_le, now());
    end if;
    if new.statut = 'echouee' and nullif(btrim(new.erreur), '') is null then
      raise exception 'Indiquez pourquoi la relance a échoué' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger trg_preparer_relance before insert or update on public.relances
  for each row execute function public.fn_preparer_relance();

-- Une relance envoyée remplace celles du jour encore à envoyer pour la
-- même commande : le revendeur ne reçoit pas deux fois le même message.
create or replace function public.fn_suivre_relance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'envoyee' and new.commande_id is not null then
    update public.relances x set statut = 'annulee', erreur = 'Déjà relancé'
    where x.commande_id = new.commande_id and x.id <> new.id and x.statut = 'planifiee'
      and x.planifiee_le::date <= public.aujourdhui();
  end if;
  return null;
end $$;

create trigger trg_suivre_relance after insert or update of statut on public.relances
  for each row execute function public.fn_suivre_relance();

-- Chaque matin à 6 h 30 (Niamey). pg_cron existe sur Supabase, pas dans la
-- base jetable des tests, où cette étape est sautée.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $cron$select cron.schedule('makisha-relances', '30 5 * * *', 'select public.fn_planifier_relances()')$cron$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. Vues du tableau de bord
-- ---------------------------------------------------------------------
create view public.paiements_liste with (security_invoker = true) as
select
  p.id,
  p.numero,
  p.revendeur_id,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.telephone as revendeur_telephone,
  z.nom as zone_nom,
  zr.region_id,
  p.montant,
  p.mode_code,
  m.libelle as mode_libelle,
  m.type as mode_type,
  p.reference_transaction,
  p.telephone_payeur,
  p.statut,
  p.recu_url,
  p.encaisse_par,
  e.nom_complet as encaisse_par_nom,
  (e.role = 'commercial') as par_commercial,
  p.encaisse_le,
  p.valide_par,
  v.nom_complet as valide_par_nom,
  p.valide_le,
  p.motif_rejet,
  p.notes,
  p.visite_id,
  coalesce(a.reparti, 0) as reparti,
  p.montant - coalesce(a.reparti, 0) as non_reparti,
  coalesce(a.nb, 0) as nb_commandes
from public.paiements p
join public.revendeurs r on r.id = p.revendeur_id
join public.modes_paiement m on m.code = p.mode_code
left join public.zones z on z.id = r.zone_id
left join public.zones_regions zr on zr.zone_id = r.zone_id
left join public.profiles e on e.id = p.encaisse_par
left join public.profiles v on v.id = p.valide_par
left join lateral (
  select sum(x.montant) as reparti, count(*) as nb from public.paiement_affectations x
  where x.paiement_id = p.id and x.deleted_at is null
) a on true
where p.deleted_at is null;

create view public.paiement_repartition with (security_invoker = true) as
select
  a.id,
  a.paiement_id,
  a.commande_id,
  c.numero as commande_numero,
  c.date_commande,
  c.date_echeance,
  c.montant_total,
  c.montant_total - c.montant_paye as reste_du,
  a.montant
from public.paiement_affectations a
join public.commandes c on c.id = a.commande_id
where a.deleted_at is null;

-- Espèces encaissées par chaque commercial et pas encore confirmées.
create view public.especes_a_reverser with (security_invoker = true) as
select
  p.encaisse_par as agent_id,
  a.nom_complet as agent_nom,
  a.code_agent,
  sum(p.montant) as montant,
  count(*) as nb,
  min(p.encaisse_le) as depuis
from public.paiements p
join public.modes_paiement m on m.code = p.mode_code and m.type = 'especes'
join public.profiles a on a.id = p.encaisse_par and a.role = 'commercial'
where p.deleted_at is null and p.statut = 'en_attente'
group by p.encaisse_par, a.nom_complet, a.code_agent;

-- Créances par revendeur, avec leur ancienneté.
create view public.creances_liste with (security_invoker = true) as
select
  r.id as revendeur_id,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.telephone as revendeur_telephone,
  r.langue,
  r.statut as revendeur_statut,
  r.plafond_credit,
  z.nom as zone_nom,
  zr.region_id,
  r.commercial_id,
  co.nom_complet as commercial_nom,
  sum(e.reste_du) as total_du,
  coalesce(sum(e.reste_du) filter (where e.jours_retard = 0), 0) as a_echoir,
  coalesce(sum(e.reste_du) filter (where e.jours_retard between 1 and 30), 0) as retard_30,
  coalesce(sum(e.reste_du) filter (where e.jours_retard between 31 and 60), 0) as retard_60,
  coalesce(sum(e.reste_du) filter (where e.jours_retard between 61 and 90), 0) as retard_90,
  coalesce(sum(e.reste_du) filter (where e.jours_retard > 90), 0) as retard_plus,
  coalesce(sum(e.reste_du) filter (where e.jours_retard > 0), 0) as total_en_retard,
  max(e.jours_retard) as jours_retard_max,
  min(e.date_echeance) filter (where e.reste_du > 0 and e.jours_retard = 0) as prochaine_echeance,
  (select max(x.envoyee_le) from public.relances x where x.revendeur_id = r.id and x.statut = 'envoyee') as derniere_relance_le
from public.echeancier e
join public.revendeurs r on r.id = e.revendeur_id and r.deleted_at is null
left join public.zones z on z.id = r.zone_id
left join public.zones_regions zr on zr.zone_id = r.zone_id
left join public.profiles co on co.id = r.commercial_id
where e.reste_du > 0
group by r.id, r.nom, r.code, r.telephone, r.langue, r.statut, r.plafond_credit, z.nom, zr.region_id, r.commercial_id, co.nom_complet;

-- Échéancier des commandes à payer.
create view public.echeancier_detail with (security_invoker = true) as
select
  e.commande_id,
  e.numero,
  e.revendeur_id,
  r.nom as revendeur_nom,
  r.telephone as revendeur_telephone,
  e.agent_id,
  a.nom_complet as agent_nom,
  e.date_echeance,
  e.montant,
  e.reste_du,
  e.jours_retard
from public.echeancier e
join public.revendeurs r on r.id = e.revendeur_id and r.deleted_at is null
left join public.profiles a on a.id = e.agent_id
where e.reste_du > 0;

create view public.relances_liste with (security_invoker = true) as
select
  x.id,
  x.revendeur_id,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.telephone as revendeur_telephone,
  r.langue,
  x.commande_id,
  c.numero as commande_numero,
  case when c.id is not null then c.montant_total - c.montant_paye end as reste_du,
  c.date_echeance,
  x.canal,
  x.destinataire,
  x.message,
  x.statut,
  x.planifiee_le,
  x.envoyee_le,
  x.erreur,
  x.cree_par,
  p.nom_complet as cree_par_nom,
  x.created_at
from public.relances x
join public.revendeurs r on r.id = x.revendeur_id
left join public.commandes c on c.id = x.commande_id
left join public.profiles p on p.id = x.cree_par;

-- ---------------------------------------------------------------------
-- 5. Droits
-- ---------------------------------------------------------------------
revoke all on public.commandes_a_payer, public.paiements_liste, public.paiement_repartition, public.especes_a_reverser,
  public.creances_liste, public.echeancier_detail, public.relances_liste
  from public, anon, authenticated;
grant select on public.commandes_a_payer, public.paiements_liste, public.paiement_repartition, public.especes_a_reverser,
  public.creances_liste, public.echeancier_detail, public.relances_liste
  to authenticated;
grant all on public.commandes_a_payer, public.paiements_liste, public.paiement_repartition, public.especes_a_reverser,
  public.creances_liste, public.echeancier_detail, public.relances_liste
  to service_role;

revoke all on sequence public.recus_siege_seq from public, anon, authenticated;
grant usage on sequence public.recus_siege_seq to service_role;

revoke all on function
  public.fn_preparer_paiement(),
  public.fn_texte_montant(numeric),
  public.fn_planifier_relances(),
  public.fn_suivre_paiement_commande(),
  public.fn_preparer_relance(),
  public.fn_suivre_relance()
from public, anon, authenticated;
grant execute on function
  public.fn_preparer_paiement(),
  public.fn_texte_montant(numeric),
  public.fn_planifier_relances(),
  public.fn_suivre_paiement_commande(),
  public.fn_preparer_relance(),
  public.fn_suivre_relance()
to service_role;

revoke all on function
  public.imputer_paiement(uuid),
  public.enregistrer_paiement(jsonb, jsonb),
  public.message_relance(uuid, boolean)
from public, anon;
grant execute on function
  public.imputer_paiement(uuid),
  public.enregistrer_paiement(jsonb, jsonb),
  public.message_relance(uuid, boolean)
to authenticated, service_role;
