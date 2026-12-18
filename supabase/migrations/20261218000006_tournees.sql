-- =====================================================================
-- Module 8 : tournées et livraisons (cahier des charges, 3.7 et 4.11)
-- =====================================================================
-- Le siège planifie la tournée d'un commercial (un jour, un entrepôt de
-- départ, un véhicule, des arrêts dans l'ordre) et charge son véhicule ;
-- le commercial exécute : arrêt fait ou sauté, livraison validée avec la
-- signature du revendeur ou une photo. La livraison validée fait sortir la
-- marchandise du stock du livreur (ou de l'entrepôt, si le siège livre
-- lui-même) : personne ne saisit ce mouvement à la main.

-- ---------------------------------------------------------------------
-- 1. Colonnes
-- ---------------------------------------------------------------------
-- Arrêt sauté : pourquoi (mêmes motifs qu'une visite sans résultat).
alter table public.tournee_arrets
  add column motif_saut public.motif_sans_resultat,
  add column note text,
  add column fait_le timestamptz,
  add constraint tournee_arrets_motif_saut check (statut <> 'saute' or motif_saut is not null);

alter table public.livraisons
  -- Marchandise de cette livraison chargée dans le véhicule du livreur.
  add column chargee_le timestamptz,
  -- Livraison qui reprend une livraison échouée ou partielle.
  add column remplace_id uuid references public.livraisons (id) on delete set null;
create index on public.livraisons (remplace_id);

-- Une seule livraison en attente (planifiée ou en cours) par commande.
create unique index livraisons_une_active_par_commande on public.livraisons (commande_id)
  where deleted_at is null and statut in ('planifiee', 'en_cours');

-- ---------------------------------------------------------------------
-- 2. Outils
-- ---------------------------------------------------------------------
-- Ce qu'il reste à livrer sur une ligne de commande : quantité commandée
-- (produits offerts compris), moins ce qu'ont déjà remis les livraisons
-- validées (sauf celle qu'on est en train de valider).
create or replace function public.reste_a_livrer(p_commande_ligne uuid, p_sauf_livraison uuid default null)
returns numeric
language sql stable security definer set search_path = '' as $$
  select cl.quantite + cl.quantite_gratuite - coalesce((
    select sum(ll.quantite)
    from public.livraison_lignes ll
    join public.livraisons l on l.id = ll.livraison_id
    where ll.commande_ligne_id = cl.id and ll.deleted_at is null and l.deleted_at is null
      and l.statut in ('livree', 'partielle') and l.id is distinct from p_sauf_livraison
  ), 0)
  from public.commande_lignes cl
  where cl.id = p_commande_ligne
$$;

-- L'entrepôt de départ par défaut : le seul actif, ou le plus ancien.
create or replace function public.fn_entrepot_principal() returns uuid
language sql stable security definer set search_path = '' as $$
  select e.id from public.entrepots e
  where e.actif and e.deleted_at is null
  order by e.created_at limit 1
$$;

-- ---------------------------------------------------------------------
-- 3. Tournées
-- ---------------------------------------------------------------------
create or replace function public.fn_preparer_tournee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_commercial constant boolean := public.est_commercial() and pg_trigger_depth() = 1;
begin
  if tg_op = 'INSERT' or new.agent_id is distinct from old.agent_id then
    if not exists (
      select 1 from public.profiles p
      where p.id = new.agent_id and p.role = 'commercial' and p.actif and p.deleted_at is null
    ) then
      raise exception 'Une tournée se confie à un commercial actif' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'INSERT' and new.entrepot_id is null then
    new.entrepot_id := public.fn_entrepot_principal();
  end if;
  if new.entrepot_id is not null and (tg_op = 'INSERT' or new.entrepot_id is distinct from old.entrepot_id)
    and not exists (select 1 from public.entrepots e where e.id = new.entrepot_id and e.actif and e.deleted_at is null)
  then
    raise exception 'Cet entrepôt est désactivé' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.statut <> 'planifiee' then
      raise exception 'Une tournée se crée « planifiée »' using errcode = '23514';
    end if;
    return new;
  end if;

  -- Le commercial fait seulement avancer sa tournée.
  if v_commercial and (new.jour, new.agent_id, new.entrepot_id, new.vehicule, new.nom, new.deleted_at)
    is distinct from (old.jour, old.agent_id, old.entrepot_id, old.vehicule, old.nom, old.deleted_at)
  then
    raise exception 'Seul le siège modifie une tournée' using errcode = '42501';
  end if;

  if new.statut is distinct from old.statut then
    if not (
      (old.statut = 'planifiee' and new.statut in ('en_cours', 'annulee'))
      or (old.statut = 'en_cours' and new.statut in ('terminee', 'annulee'))
    ) then
      raise exception 'Une tournée va de « planifiée » à « en cours » puis « terminée » (ou « annulée »)'
        using errcode = '23514';
    end if;
    if new.statut = 'annulee' and v_commercial then
      raise exception 'Seul le siège annule une tournée' using errcode = '42501';
    end if;
    if new.statut = 'en_cours' then
      new.debut_le := coalesce(new.debut_le, now());
    elsif new.statut = 'terminee' then
      new.fin_le := coalesce(new.fin_le, now());
    end if;
  elsif old.statut in ('terminee', 'annulee') and not v_commercial
    and (new.jour, new.agent_id, new.entrepot_id) is distinct from (old.jour, old.agent_id, old.entrepot_id)
  then
    raise exception 'Une tournée terminée ou annulée ne se modifie plus' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_preparer_tournee before insert or update on public.tournees
  for each row execute function public.fn_preparer_tournee();

-- Ce qui découle d'un changement de tournée sur ses livraisons.
create or replace function public.fn_suivre_tournee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Autre commercial ou autre jour : les livraisons prévues suivent.
  if (new.agent_id, new.jour) is distinct from (old.agent_id, old.jour) then
    update public.livraisons l
    set livreur_id = new.agent_id, date_prevue = new.jour
    where l.tournee_id = new.id and l.statut = 'planifiee' and l.deleted_at is null;
  end if;
  -- La tournée démarre : les livraisons prévues partent avec le livreur.
  if new.statut = 'en_cours' and old.statut = 'planifiee' then
    update public.livraisons l set statut = 'en_cours'
    where l.tournee_id = new.id and l.statut = 'planifiee' and l.deleted_at is null;
  end if;
  -- Tournée annulée : ses livraisons prévues sont à replanifier.
  if new.statut = 'annulee' and old.statut <> 'annulee' then
    update public.livraisons l set tournee_id = null
    where l.tournee_id = new.id and l.statut = 'planifiee' and l.deleted_at is null;
  end if;
  return null;
end $$;

create trigger trg_suivre_tournee after update on public.tournees
  for each row execute function public.fn_suivre_tournee();

-- Arrêt : fait ou sauté (avec motif), par le commercial sur le terrain.
create or replace function public.fn_preparer_arret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.est_commercial() and pg_trigger_depth() = 1 and tg_op = 'UPDATE'
    and (new.tournee_id, new.revendeur_id, new.ordre, new.objet, new.commande_id, new.deleted_at)
      is distinct from (old.tournee_id, old.revendeur_id, old.ordre, old.objet, old.commande_id, old.deleted_at)
  then
    raise exception 'Le commercial marque un arrêt fait ou sauté ; le reste, c''est le siège qui le planifie'
      using errcode = '42501';
  end if;
  if new.statut = 'saute' and new.motif_saut is null then
    raise exception 'Indiquez pourquoi l''arrêt est sauté' using errcode = '23514';
  end if;
  if new.statut <> 'prevu' and (tg_op = 'INSERT' or old.statut = 'prevu') then
    new.fait_le := coalesce(new.fait_le, now());
  end if;
  if new.commande_id is not null and not exists (
    select 1 from public.commandes c where c.id = new.commande_id and c.revendeur_id = new.revendeur_id
  ) then
    raise exception 'Cette commande n''est pas celle de ce revendeur' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_preparer_arret before insert or update on public.tournee_arrets
  for each row execute function public.fn_preparer_arret();

-- ---------------------------------------------------------------------
-- 4. Livraisons
-- ---------------------------------------------------------------------
create or replace function public.fn_preparer_livraison() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_commercial constant boolean := public.est_commercial() and pg_trigger_depth() = 1;
  v_commande record;
  v_tournee record;
begin
  if tg_op = 'UPDATE' and new.commande_id is distinct from old.commande_id then
    raise exception 'Une livraison reste attachée à sa commande' using errcode = '23514';
  end if;

  select c.statut, c.revendeur_id into v_commande from public.commandes c where c.id = new.commande_id;
  new.revendeur_id := v_commande.revendeur_id;

  if tg_op = 'INSERT' and v_commande.statut not in ('confirmee', 'en_preparation', 'en_livraison') then
    raise exception 'Seule une commande confirmée se livre (pas un devis, ni une commande annulée ou déjà livrée)'
      using errcode = '23514';
  end if;

  -- Dans une tournée : le livreur est le commercial de la tournée, le jour est le sien.
  if new.tournee_id is not null and (tg_op = 'INSERT' or new.tournee_id is distinct from old.tournee_id) then
    select t.agent_id, t.jour, t.statut into v_tournee from public.tournees t
    where t.id = new.tournee_id and t.deleted_at is null;
    if v_tournee is null or v_tournee.statut not in ('planifiee', 'en_cours') then
      raise exception 'Cette tournée est terminée ou annulée' using errcode = '23514';
    end if;
    new.livreur_id := v_tournee.agent_id;
    new.date_prevue := v_tournee.jour;
  end if;
  if new.livreur_id is not null and (tg_op = 'INSERT' or new.livreur_id is distinct from old.livreur_id)
    and not exists (select 1 from public.profiles p where p.id = new.livreur_id and p.role = 'commercial' and p.deleted_at is null)
  then
    raise exception 'Le livreur est un commercial' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.statut not in ('planifiee', 'en_cours', 'livree', 'partielle', 'echouee') then
      raise exception 'Une livraison ne se crée pas déjà annulée' using errcode = '23514';
    end if;
  elsif new.statut is distinct from old.statut then
    if old.statut in ('livree', 'partielle', 'echouee', 'annulee') then
      raise exception 'Cette livraison est close : pour livrer le reste ou réessayer, replanifiez-la'
        using errcode = '23514';
    end if;
    if new.statut = 'planifiee' and old.statut = 'en_cours' then
      raise exception 'Une livraison partie ne redevient pas « planifiée »' using errcode = '23514';
    end if;
    if new.statut = 'annulee' and v_commercial then
      raise exception 'Seul le siège annule une livraison' using errcode = '42501';
    end if;
  end if;

  if new.statut in ('livree', 'partielle') then
    if new.signature_url is null and new.photo_url is null then
      raise exception 'Pas de livraison validée sans preuve : signature du réceptionnaire ou photo'
        using errcode = '23514';
    end if;
    if new.statut = 'partielle' and not exists (
      select 1 from public.livraison_lignes ll where ll.livraison_id = new.id and ll.deleted_at is null
    ) then
      raise exception 'Livraison partielle : indiquez les quantités remises, ligne par ligne' using errcode = '23514';
    end if;
    new.livree_le := coalesce(new.livree_le, now());
  end if;
  if new.statut = 'echouee' and nullif(btrim(new.motif_echec), '') is null then
    raise exception 'Indiquez pourquoi la livraison a échoué' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_preparer_livraison before insert or update on public.livraisons
  for each row execute function public.fn_preparer_livraison();

-- Après chaque changement de livraison : statut de la commande, et sortie
-- du stock quand la livraison est validée.
create or replace function public.fn_suivre_livraison() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ligne record;
  v_source uuid;
begin
  if new.deleted_at is not null then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.statut is not distinct from old.statut then
    return null;
  end if;

  -- Statut de la commande.
  if new.statut in ('en_cours', 'partielle', 'livree') then
    update public.commandes c
    set statut = (case when new.statut = 'livree' then 'livree' else 'en_livraison' end)::public.statut_commande
    where c.id = new.commande_id and c.statut in ('confirmee', 'en_preparation', 'en_livraison');
  elsif new.statut in ('echouee', 'annulee') then
    -- Rien n'est arrivé chez le revendeur : la commande revient à l'entrepôt.
    update public.commandes c
    set statut = 'en_preparation'
    where c.id = new.commande_id and c.statut = 'en_livraison'
      and not exists (
        select 1 from public.livraisons l
        where l.commande_id = c.id and l.id <> new.id and l.deleted_at is null
          and l.statut in ('en_cours', 'partielle', 'livree')
      );
  end if;

  if new.statut in ('livree', 'partielle') then
    -- Livrée sans détail : tout ce qui restait à livrer a été remis.
    if not exists (select 1 from public.livraison_lignes ll where ll.livraison_id = new.id and ll.deleted_at is null) then
      insert into public.livraison_lignes (livraison_id, commande_ligne_id, produit_id, quantite)
      select new.id, cl.id, cl.produit_id, public.reste_a_livrer(cl.id, new.id)
      from public.commande_lignes cl
      where cl.commande_id = new.commande_id and cl.deleted_at is null
        and public.reste_a_livrer(cl.id, new.id) > 0;
    end if;

    -- La marchandise sort du stock du livreur ; sans livreur (le siège livre
    -- lui-même), de l'entrepôt.
    v_source := coalesce(
      new.livreur_id,
      (select t.entrepot_id from public.tournees t where t.id = new.tournee_id),
      public.fn_entrepot_principal()
    );
    for v_ligne in
      select ll.produit_id, ll.lot_id, ll.quantite from public.livraison_lignes ll
      where ll.livraison_id = new.id and ll.deleted_at is null
    loop
      insert into public.mouvements_stock (type, produit_id, lot_id, quantite, source_id, destination_id,
        commande_id, livraison_id, effectue_par, effectue_le)
      values ('livraison', v_ligne.produit_id, v_ligne.lot_id, v_ligne.quantite, v_source, new.revendeur_id,
        new.commande_id, new.id, coalesce(auth.uid(), new.livreur_id), new.livree_le);
    end loop;
  end if;
  return null;
end $$;

drop trigger trg_suivre_livraison on public.livraisons;
create trigger trg_suivre_livraison after insert or update of statut on public.livraisons
  for each row execute function public.fn_suivre_livraison();

-- ---------------------------------------------------------------------
-- 5. Saisies du tableau de bord
-- ---------------------------------------------------------------------
-- Planifier (ou replanifier) la livraison d'une commande : livreur, date,
-- tournée (cahier, 4.10). Dans une tournée, un arrêt « livraison » est
-- ajouté à la fin s'il n'y est pas déjà.
create or replace function public.planifier_livraison(
  p_commande uuid,
  p_date date,
  p_livreur uuid,
  p_tournee uuid default null,
  p_remplace uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_revendeur uuid := (select c.revendeur_id from public.commandes c where c.id = p_commande);
begin
  if not public.est_siege() then
    raise exception 'Seul le siège planifie une livraison' using errcode = '42501';
  end if;
  if p_remplace is not null and not exists (
    select 1 from public.livraisons l
    where l.id = p_remplace and l.commande_id = p_commande and l.statut in ('echouee', 'partielle')
  ) then
    raise exception 'Seule une livraison échouée ou partielle se replanifie' using errcode = '23514';
  end if;
  if exists (select 1 from public.livraisons l
             where l.commande_id = p_commande and l.statut = 'en_cours' and l.deleted_at is null) then
    raise exception 'Cette commande est déjà en cours de livraison' using errcode = '23514';
  end if;

  -- Une livraison déjà prévue pour cette commande : on la déplace.
  select l.id into v_id from public.livraisons l
  where l.commande_id = p_commande and l.statut = 'planifiee' and l.deleted_at is null;
  if v_id is null then
    insert into public.livraisons (commande_id, revendeur_id, livreur_id, tournee_id, date_prevue, remplace_id)
    values (p_commande, v_revendeur, p_livreur, p_tournee, p_date, p_remplace)
    returning id into v_id;
  else
    update public.livraisons
    set livreur_id = p_livreur, tournee_id = p_tournee, date_prevue = p_date,
        remplace_id = coalesce(p_remplace, remplace_id)
    where id = v_id;
  end if;

  -- L'arrêt suit la livraison.
  update public.tournee_arrets a set deleted_at = now()
  where a.commande_id = p_commande and a.statut = 'prevu' and a.deleted_at is null
    and a.tournee_id is distinct from p_tournee;
  if p_tournee is not null and not exists (
    select 1 from public.tournee_arrets a
    where a.tournee_id = p_tournee and a.commande_id = p_commande and a.deleted_at is null
  ) then
    insert into public.tournee_arrets (tournee_id, revendeur_id, ordre, objet, commande_id)
    values (p_tournee, v_revendeur,
      coalesce((select max(a.ordre) from public.tournee_arrets a where a.tournee_id = p_tournee and a.deleted_at is null), 0) + 1,
      'livraison', p_commande);
  end if;
  return v_id;
end $$;

-- Créer ou modifier une tournée et ses arrêts, en une fois.
-- p_tournee : jour, agent_id, entrepot_id, vehicule, nom.
-- p_arrets : [{revendeur_id, objet, commande_id}], dans l'ordre de passage.
create or replace function public.enregistrer_tournee(p_id uuid, p_tournee jsonb, p_arrets jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_arret jsonb;
  v_ordre int := 0;
  v_commande uuid;
  v_commandes uuid[] := '{}';
begin
  if jsonb_typeof(p_arrets) <> 'array' or jsonb_array_length(p_arrets) = 0 then
    raise exception 'Une tournée compte au moins un arrêt' using errcode = '23514';
  end if;

  if v_id is null then
    insert into public.tournees (jour, agent_id, entrepot_id, vehicule, nom)
    values (
      (p_tournee ->> 'jour')::date,
      (p_tournee ->> 'agent_id')::uuid,
      nullif(p_tournee ->> 'entrepot_id', '')::uuid,
      nullif(btrim(p_tournee ->> 'vehicule'), ''),
      nullif(btrim(p_tournee ->> 'nom'), '')
    )
    returning id into v_id;
  else
    if not exists (select 1 from public.tournees t where t.id = v_id and t.statut = 'planifiee') then
      raise exception 'Seule une tournée encore « planifiée » se modifie' using errcode = '23514';
    end if;
    update public.tournees
    set jour = (p_tournee ->> 'jour')::date,
        agent_id = (p_tournee ->> 'agent_id')::uuid,
        entrepot_id = coalesce(nullif(p_tournee ->> 'entrepot_id', '')::uuid, entrepot_id),
        vehicule = nullif(btrim(p_tournee ->> 'vehicule'), ''),
        nom = nullif(btrim(p_tournee ->> 'nom'), '')
    where id = v_id;
    update public.tournee_arrets set deleted_at = now() where tournee_id = v_id and deleted_at is null;
  end if;

  for v_arret in select * from jsonb_array_elements(p_arrets) loop
    v_ordre := v_ordre + 1;
    v_commande := nullif(v_arret ->> 'commande_id', '')::uuid;
    insert into public.tournee_arrets (tournee_id, revendeur_id, ordre, objet, commande_id)
    values (v_id, (v_arret ->> 'revendeur_id')::uuid, v_ordre,
      coalesce(nullif(v_arret ->> 'objet', ''), 'suivi')::public.objet_visite, v_commande);
    if v_commande is not null then
      v_commandes := v_commandes || v_commande;
    end if;
  end loop;

  -- Une livraison par commande à livrer ; celles retirées de la tournée
  -- restent à planifier.
  update public.livraisons l set tournee_id = null
  where l.tournee_id = v_id and l.statut = 'planifiee' and l.deleted_at is null
    and not (l.commande_id = any (v_commandes));
  foreach v_commande in array v_commandes loop
    if exists (select 1 from public.livraisons l
               where l.commande_id = v_commande and l.statut = 'en_cours' and l.deleted_at is null) then
      raise exception 'La commande % est déjà en cours de livraison',
        (select c.numero from public.commandes c where c.id = v_commande) using errcode = '23514';
    end if;
    if exists (select 1 from public.livraisons l
               where l.commande_id = v_commande and l.statut = 'planifiee' and l.deleted_at is null) then
      update public.livraisons l set tournee_id = v_id
      where l.commande_id = v_commande and l.statut = 'planifiee' and l.deleted_at is null;
    else
      insert into public.livraisons (commande_id, revendeur_id, tournee_id)
      select v_commande, c.revendeur_id, v_id from public.commandes c where c.id = v_commande;
    end if;
  end loop;
  -- Une commande ne figure que dans une seule tournée prévue.
  update public.tournee_arrets a set deleted_at = now()
  where a.commande_id = any (v_commandes) and a.tournee_id <> v_id and a.statut = 'prevu' and a.deleted_at is null;
  return v_id;
end $$;

-- Charger le véhicule : ce qui reste à livrer sur les livraisons de la
-- tournée part de l'entrepôt de départ vers le stock du commercial.
-- Renvoie le nombre de mouvements de chargement créés.
create or replace function public.charger_tournee(p_tournee uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_tournee record;
  v_produit record;
  v_nombre int := 0;
begin
  if not public.est_siege() then
    raise exception 'Seul le siège charge un véhicule' using errcode = '42501';
  end if;
  select t.id, t.agent_id, t.entrepot_id, t.jour, t.statut into v_tournee
  from public.tournees t where t.id = p_tournee and t.deleted_at is null;
  if v_tournee is null or v_tournee.statut not in ('planifiee', 'en_cours') then
    raise exception 'Cette tournée est introuvable, terminée ou annulée' using errcode = '23514';
  end if;
  if v_tournee.entrepot_id is null then
    raise exception 'Indiquez d''abord l''entrepôt de départ de la tournée' using errcode = '23514';
  end if;

  for v_produit in
    select cl.produit_id, sum(public.reste_a_livrer(cl.id)) as quantite
    from public.livraisons l
    join public.commande_lignes cl on cl.commande_id = l.commande_id and cl.deleted_at is null
    where l.tournee_id = p_tournee and l.deleted_at is null and l.chargee_le is null
      and l.statut in ('planifiee', 'en_cours')
    group by cl.produit_id
    having sum(public.reste_a_livrer(cl.id)) > 0
  loop
    insert into public.mouvements_stock (type, produit_id, quantite, source_id, destination_id, motif)
    values ('chargement', v_produit.produit_id, v_produit.quantite, v_tournee.entrepot_id, v_tournee.agent_id,
      'Tournée du ' || to_char(v_tournee.jour, 'DD/MM/YYYY'));
    v_nombre := v_nombre + 1;
  end loop;

  update public.livraisons l set chargee_le = now()
  where l.tournee_id = p_tournee and l.deleted_at is null and l.chargee_le is null
    and l.statut in ('planifiee', 'en_cours');
  return v_nombre;
end $$;

-- Valider une livraison (siège, ou le livreur pour les siennes).
-- p_lignes, pour une livraison partielle : [{commande_ligne_id, quantite}]
-- = quantités réellement remises.
create or replace function public.valider_livraison(
  p_id uuid,
  p_statut public.statut_livraison,
  p_lignes jsonb default null,
  p_receptionnaire text default null,
  p_photo text default null,
  p_motif text default null
) returns void
language plpgsql set search_path = '' as $$
declare
  v_ligne jsonb;
begin
  if p_statut not in ('livree', 'partielle', 'echouee') then
    raise exception 'Une livraison se valide « livrée », « partielle » ou « échouée »' using errcode = '23514';
  end if;

  if p_statut = 'partielle' then
    update public.livraison_lignes set deleted_at = now() where livraison_id = p_id and deleted_at is null;
    for v_ligne in select * from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) loop
      if (v_ligne ->> 'quantite')::numeric > public.reste_a_livrer((v_ligne ->> 'commande_ligne_id')::uuid, p_id) then
        raise exception 'On ne remet pas plus que ce qui reste à livrer' using errcode = '23514';
      end if;
      insert into public.livraison_lignes (livraison_id, commande_ligne_id, produit_id, quantite)
      select p_id, cl.id, cl.produit_id, (v_ligne ->> 'quantite')::numeric
      from public.commande_lignes cl
      where cl.id = (v_ligne ->> 'commande_ligne_id')::uuid and (v_ligne ->> 'quantite')::numeric > 0;
    end loop;
  end if;

  update public.livraisons
  set statut = p_statut,
      nom_receptionnaire = coalesce(nullif(btrim(p_receptionnaire), ''), nom_receptionnaire),
      photo_url = coalesce(nullif(p_photo, ''), photo_url),
      motif_echec = case when p_statut = 'echouee' then nullif(btrim(p_motif), '') else motif_echec end
  where id = p_id;
  if not found then
    raise exception 'Livraison introuvable' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 6. Preuves (signatures, photos) dans le stockage de fichiers
-- ---------------------------------------------------------------------
-- Chemin : livraisons/<id de la livraison>/<fichier>. Le siège voit tout ;
-- un commercial, les preuves de ses propres livraisons.
create or replace function public.preuve_accessible(p_chemin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_siege() or (
    public.est_commercial()
    and p_chemin ~ '^livraisons/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
    and exists (
      select 1 from public.livraisons l
      where l.id = substring(p_chemin from 12 for 36)::uuid and l.livreur_id = auth.uid()
    )
  )
$$;

-- Le stockage existe sur Supabase (local et serveur), pas dans la base
-- jetable des tests : cette partie y est sautée.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('preuves', 'preuves', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    execute $p$create policy preuves_lecture on storage.objects for select to authenticated
      using (bucket_id = 'preuves' and public.preuve_accessible(name))$p$;
    execute $p$create policy preuves_ajout on storage.objects for insert to authenticated
      with check (bucket_id = 'preuves' and public.preuve_accessible(name))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Vues du tableau de bord
-- ---------------------------------------------------------------------
create view public.tournees_liste with (security_invoker = true) as
select
  t.id,
  t.nom,
  t.jour,
  t.agent_id,
  a.nom_complet as agent_nom,
  a.code_agent,
  t.entrepot_id,
  e.nom as entrepot_nom,
  t.vehicule,
  t.statut,
  t.debut_le,
  t.fin_le,
  t.created_at,
  coalesce(s.nb_arrets, 0) as nb_arrets,
  coalesce(s.faits, 0) as faits,
  coalesce(s.sautes, 0) as sautes,
  coalesce(l.nb_livraisons, 0) as nb_livraisons,
  coalesce(l.livrees, 0) as livrees,
  coalesce(l.echouees, 0) as echouees,
  coalesce(l.a_charger, 0) as a_charger
from public.tournees t
join public.profiles a on a.id = t.agent_id
left join public.entrepots e on e.id = t.entrepot_id
left join lateral (
  select count(*) as nb_arrets,
         count(*) filter (where ta.statut = 'fait') as faits,
         count(*) filter (where ta.statut = 'saute') as sautes
  from public.tournee_arrets ta
  where ta.tournee_id = t.id and ta.deleted_at is null
) s on true
left join lateral (
  select count(*) as nb_livraisons,
         count(*) filter (where lv.statut in ('livree', 'partielle')) as livrees,
         count(*) filter (where lv.statut = 'echouee') as echouees,
         count(*) filter (where lv.statut in ('planifiee', 'en_cours') and lv.chargee_le is null) as a_charger
  from public.livraisons lv
  where lv.tournee_id = t.id and lv.deleted_at is null and lv.statut <> 'annulee'
) l on true
where t.deleted_at is null;

create view public.tournee_arrets_detail with (security_invoker = true) as
select
  ta.id,
  ta.tournee_id,
  ta.ordre,
  ta.objet,
  ta.statut,
  ta.motif_saut,
  ta.note,
  ta.fait_le,
  ta.visite_id,
  v.arrivee_le as visite_arrivee_le,
  v.passage_confirme,
  ta.revendeur_id,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.telephone as revendeur_telephone,
  r.adresse as revendeur_adresse,
  r.latitude,
  r.longitude,
  z.nom as zone_nom,
  ta.commande_id,
  c.numero as commande_numero,
  c.montant_total as commande_montant,
  lv.id as livraison_id,
  lv.statut as livraison_statut
from public.tournee_arrets ta
join public.revendeurs r on r.id = ta.revendeur_id
left join public.zones z on z.id = r.zone_id
left join public.commandes c on c.id = ta.commande_id
left join public.visites v on v.id = ta.visite_id
left join lateral (
  select l.id, l.statut from public.livraisons l
  where l.tournee_id = ta.tournee_id and l.commande_id = ta.commande_id and l.deleted_at is null
  order by l.created_at desc limit 1
) lv on true
where ta.deleted_at is null;

create view public.livraisons_liste with (security_invoker = true) as
select
  l.id,
  l.commande_id,
  c.numero as commande_numero,
  c.montant_total as commande_montant,
  c.statut as commande_statut,
  l.revendeur_id,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.telephone as revendeur_telephone,
  z.nom as zone_nom,
  zr.region_id,
  l.livreur_id,
  p.nom_complet as livreur_nom,
  l.tournee_id,
  t.jour as tournee_jour,
  t.nom as tournee_nom,
  l.statut,
  l.date_prevue,
  l.livree_le,
  l.latitude,
  l.longitude,
  l.nom_receptionnaire,
  l.signature_url,
  l.photo_url,
  l.motif_echec,
  l.notes,
  l.chargee_le,
  l.remplace_id,
  l.visite_id,
  l.created_at
from public.livraisons l
join public.commandes c on c.id = l.commande_id
join public.revendeurs r on r.id = l.revendeur_id
left join public.zones z on z.id = r.zone_id
left join public.zones_regions zr on zr.zone_id = r.zone_id
left join public.profiles p on p.id = l.livreur_id
left join public.tournees t on t.id = l.tournee_id
where l.deleted_at is null;

-- Pour chaque ligne de commande : commandé, déjà remis, reste à livrer.
create view public.commande_lignes_livraison with (security_invoker = true) as
select
  cl.id,
  cl.commande_id,
  cl.produit_id,
  p.code as produit_code,
  p.nom as produit_nom,
  p.unite,
  cl.quantite + cl.quantite_gratuite as quantite_commandee,
  cl.quantite + cl.quantite_gratuite - public.reste_a_livrer(cl.id) as quantite_livree,
  public.reste_a_livrer(cl.id) as reste_a_livrer
from public.commande_lignes cl
join public.produits p on p.id = cl.produit_id
where cl.deleted_at is null;

create view public.livraison_lignes_detail with (security_invoker = true) as
select
  ll.id,
  ll.livraison_id,
  ll.commande_ligne_id,
  ll.produit_id,
  p.code as produit_code,
  p.nom as produit_nom,
  p.unite,
  ll.lot_id,
  lo.numero_lot,
  ll.quantite
from public.livraison_lignes ll
join public.produits p on p.id = ll.produit_id
left join public.lots lo on lo.id = ll.lot_id
where ll.deleted_at is null;

-- Commandes qui attendent une livraison : confirmées, sans livraison en
-- attente, et avec encore quelque chose à livrer.
create view public.commandes_a_livrer with (security_invoker = true) as
select
  c.id,
  c.numero,
  c.statut,
  c.date_commande,
  c.date_livraison_souhaitee,
  c.montant_total,
  c.revendeur_id,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.latitude,
  r.longitude,
  z.nom as zone_nom,
  zr.region_id,
  c.agent_id,
  ag.nom_complet as agent_nom,
  (select l.statut from public.livraisons l
   where l.commande_id = c.id and l.deleted_at is null
   order by l.created_at desc limit 1) as derniere_livraison,
  (select l.id from public.livraisons l
   where l.commande_id = c.id and l.deleted_at is null and l.statut in ('echouee', 'partielle')
   order by l.created_at desc limit 1) as a_reprendre_id
from public.commandes c
join public.revendeurs r on r.id = c.revendeur_id
left join public.zones z on z.id = r.zone_id
left join public.zones_regions zr on zr.zone_id = r.zone_id
left join public.profiles ag on ag.id = c.agent_id
where c.deleted_at is null
  and c.statut in ('confirmee', 'en_preparation', 'en_livraison')
  and not exists (
    select 1 from public.livraisons l
    where l.commande_id = c.id and l.deleted_at is null and l.statut in ('planifiee', 'en_cours')
  )
  and exists (
    select 1 from public.commande_lignes cl
    where cl.commande_id = c.id and cl.deleted_at is null and public.reste_a_livrer(cl.id) > 0
  );

-- ---------------------------------------------------------------------
-- 8. Droits
-- ---------------------------------------------------------------------
revoke all on public.tournees_liste, public.tournee_arrets_detail, public.livraisons_liste,
  public.commande_lignes_livraison, public.livraison_lignes_detail, public.commandes_a_livrer
  from public, anon, authenticated;
grant select on public.tournees_liste, public.tournee_arrets_detail, public.livraisons_liste,
  public.commande_lignes_livraison, public.livraison_lignes_detail, public.commandes_a_livrer
  to authenticated;
grant all on public.tournees_liste, public.tournee_arrets_detail, public.livraisons_liste,
  public.commande_lignes_livraison, public.livraison_lignes_detail, public.commandes_a_livrer
  to service_role;

revoke all on function
  public.fn_entrepot_principal(),
  public.fn_preparer_tournee(),
  public.fn_suivre_tournee(),
  public.fn_preparer_arret(),
  public.fn_preparer_livraison(),
  public.fn_suivre_livraison()
from public, anon, authenticated;
grant execute on function
  public.fn_entrepot_principal(),
  public.fn_preparer_tournee(),
  public.fn_suivre_tournee(),
  public.fn_preparer_arret(),
  public.fn_preparer_livraison(),
  public.fn_suivre_livraison()
to service_role;

revoke all on function
  public.planifier_livraison(uuid, date, uuid, uuid, uuid),
  public.enregistrer_tournee(uuid, jsonb, jsonb),
  public.charger_tournee(uuid),
  public.valider_livraison(uuid, public.statut_livraison, jsonb, text, text, text),
  public.preuve_accessible(text),
  public.reste_a_livrer(uuid, uuid)
from public, anon;
grant execute on function
  public.planifier_livraison(uuid, date, uuid, uuid, uuid),
  public.enregistrer_tournee(uuid, jsonb, jsonb),
  public.charger_tournee(uuid),
  public.valider_livraison(uuid, public.statut_livraison, jsonb, text, text, text),
  public.preuve_accessible(text),
  public.reste_a_livrer(uuid, uuid)
to authenticated, service_role;
