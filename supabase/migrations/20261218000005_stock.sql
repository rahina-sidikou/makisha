-- =====================================================================
-- Module 7 : stock
-- =====================================================================
-- Le stock ne se saisit jamais : il résulte des mouvements. La base
-- contrôle chaque mouvement (sens, motif, lot, quantité disponible), fait
-- sortir en premier le lot qui périme le plus tôt, et tient les alertes de
-- stock à jour (bas, rupture, embarqué négatif, péremption).

alter type public.type_alerte add value if not exists 'stock_embarque_negatif';

-- ---------------------------------------------------------------------
-- 1. Outils
-- ---------------------------------------------------------------------
create or replace function public.fn_type_emplacement(p_id uuid) returns public.type_emplacement
language sql stable security definer set search_path = '' as $$
  select e.type from public.emplacements e where e.id = p_id
$$;

create or replace function public.fn_nom_emplacement(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select en.nom from public.entrepots en where en.id = p_id),
    (select p.nom_complet from public.profiles p where p.id = p_id),
    (select r.nom from public.revendeurs r where r.id = p_id)
  )
$$;

-- Quantité d'un produit à un emplacement : tous lots confondus, ou un seul
-- lot quand p_par_lot est vrai (p_lot vide = la part « sans lot »).
create or replace function public.fn_quantite_stock(
  p_emplacement uuid, p_produit uuid, p_lot uuid default null, p_par_lot boolean default false
) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when m.destination_id = p_emplacement then m.quantite else -m.quantite end), 0)
  from public.mouvements_stock m
  where (m.destination_id = p_emplacement or m.source_id = p_emplacement)
    and m.produit_id = p_produit
    and (not p_par_lot or m.lot_id is not distinct from p_lot)
$$;

-- « 60 sacs », « 1 bidon », « 12,5 kg » : pour les messages.
create or replace function public.fn_texte_quantite(p_quantite numeric, p_unite text) returns text
language sql immutable set search_path = '' as $$
  select replace(rtrim(rtrim(p_quantite::numeric(14, 3)::text, '0'), '.'), '.', ',') || ' ' ||
    case
      when abs(p_quantite) <= 1 or p_unite ~* '[sxz]$' or p_unite ~* '^(kg|g|l|t|ml|cl)$' or p_unite like '% %'
        then p_unite
      else p_unite || 's'
    end
$$;

-- ---------------------------------------------------------------------
-- 2. Contrôle de chaque mouvement, et sortie du lot qui périme le premier
-- ---------------------------------------------------------------------
create or replace function public.fn_controler_mouvement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_source public.type_emplacement := public.fn_type_emplacement(new.source_id);
  v_destination public.type_emplacement := public.fn_type_emplacement(new.destination_id);
  v_produit record;
  v_sens_ok boolean;
  v_dispo numeric;
  v_perime numeric := 0;
  v_reste numeric;
  v_parts jsonb := '[]'::jsonb;
  v_lot record;
  v_i int;
begin
  -- Déjà reçu (le téléphone renvoie le même mouvement) : rien à contrôler,
  -- la base ne le créera pas une deuxième fois.
  if exists (select 1 from public.mouvements_stock m where m.id = new.id) then
    return new;
  end if;

  select p.nom, p.unite, p.suivi_par_lot into v_produit from public.produits p where p.id = new.produit_id;

  -- Le sens de chaque mouvement (cahier des charges, section 3.8).
  v_sens_ok := case new.type
    when 'reception' then new.source_id is null and v_destination = 'entrepot'
    when 'transfert' then v_source = 'entrepot' and v_destination = 'entrepot'
    when 'chargement' then v_source = 'entrepot' and v_destination = 'agent'
    when 'dechargement' then v_source = 'agent' and v_destination = 'entrepot'
    when 'livraison' then v_source in ('entrepot', 'agent') and v_destination = 'revendeur'
    when 'retour' then v_source = 'revendeur' and v_destination in ('agent', 'entrepot')
    when 'perte' then v_source in ('entrepot', 'agent') and new.destination_id is null
    when 'peremption' then v_source in ('entrepot', 'agent') and new.destination_id is null
    when 'ajustement' then (new.source_id is null and v_destination in ('entrepot', 'agent'))
                        or (v_source in ('entrepot', 'agent') and new.destination_id is null)
  end;
  if not coalesce(v_sens_ok, false) then
    raise exception '%', case new.type
      when 'reception' then 'Une réception va du fournisseur vers un entrepôt'
      when 'transfert' then 'Un transfert va d''un entrepôt vers un autre entrepôt'
      when 'chargement' then 'Un chargement va d''un entrepôt vers le stock d''un commercial'
      when 'dechargement' then 'Un déchargement va du stock d''un commercial vers un entrepôt'
      when 'livraison' then 'Une livraison va d''un entrepôt ou du stock d''un commercial vers un revendeur'
      when 'retour' then 'Un retour va d''un revendeur vers le stock d''un commercial ou un entrepôt'
      when 'ajustement' then 'Un ajustement ajoute ou retire du stock d''un entrepôt ou d''un commercial'
      else 'Une perte ou une péremption sort du stock d''un entrepôt ou d''un commercial'
    end using errcode = '23514';
  end if;

  if new.type in ('perte', 'ajustement') and nullif(btrim(new.motif), '') is null then
    raise exception 'Indiquez le motif : il est obligatoire pour une perte ou un ajustement' using errcode = '23514';
  end if;

  if new.lot_id is not null
    and not exists (select 1 from public.lots l where l.id = new.lot_id and l.produit_id = new.produit_id)
  then
    raise exception 'Ce lot n''appartient pas à ce produit' using errcode = '23514';
  end if;
  if new.type = 'reception' and v_produit.suivi_par_lot and new.lot_id is null then
    raise exception 'Ce produit est suivi par lot : indiquez le numéro du lot reçu' using errcode = '23514';
  end if;

  if v_destination = 'entrepot' and new.type <> 'ajustement' and exists (
    select 1 from public.entrepots e where e.id = new.destination_id and (not e.actif or e.deleted_at is not null)
  ) then
    raise exception 'Cet entrepôt est désactivé : il ne reçoit plus de marchandise' using errcode = '23514';
  end if;

  -- Lot non précisé : un lot périmé ne part jamais vers un commercial ou un
  -- revendeur, seulement en perte ou en péremption.
  if new.lot_id is null and v_produit.suivi_par_lot and new.type not in ('perte', 'peremption', 'ajustement') then
    select coalesce(sum(s.quantite), 0) into v_perime
    from (
      select sum(case when m.destination_id = new.source_id then m.quantite else -m.quantite end) as quantite
      from public.mouvements_stock m
      join public.lots l on l.id = m.lot_id
      where (m.destination_id = new.source_id or m.source_id = new.source_id)
        and m.produit_id = new.produit_id and l.date_peremption < public.aujourdhui()
      group by m.lot_id
    ) s
    where s.quantite > 0;
  end if;

  -- Un entrepôt ne sort pas ce qu'il n'a pas. Le stock d'un commercial,
  -- lui, peut passer sous zéro (vente hors ligne) : une alerte le signale.
  if v_source = 'entrepot' then
    v_dispo := case
      when new.lot_id is not null or new.type = 'ajustement'
        then public.fn_quantite_stock(new.source_id, new.produit_id, new.lot_id, true)
      else public.fn_quantite_stock(new.source_id, new.produit_id) - v_perime
    end;
    if v_dispo < new.quantite then
      raise exception 'Stock insuffisant : il ne reste que % de « % » à %',
        public.fn_texte_quantite(greatest(v_dispo, 0), v_produit.unite), v_produit.nom,
        public.fn_nom_emplacement(new.source_id)
          || case when v_perime > 0 then ' (sans compter les lots périmés)' else '' end
        using errcode = '23514';
    end if;
  end if;

  -- Lot non précisé : on sort d'abord le lot (non périmé) qui périme le plus
  -- tôt, puis le suivant si besoin (un mouvement par lot). Ce qui dépasse
  -- les lots connus reste « sans lot ».
  if new.lot_id is null and v_produit.suivi_par_lot
    and new.type in ('transfert', 'chargement', 'dechargement', 'livraison', 'perte', 'peremption')
  then
    v_reste := new.quantite;
    for v_lot in
      select s.lot_id, s.quantite
      from (
        select m.lot_id, sum(case when m.destination_id = new.source_id then m.quantite else -m.quantite end) as quantite
        from public.mouvements_stock m
        where (m.destination_id = new.source_id or m.source_id = new.source_id)
          and m.produit_id = new.produit_id and m.lot_id is not null
        group by m.lot_id
      ) s
      join public.lots l on l.id = s.lot_id
      where s.quantite > 0
        and (new.type in ('perte', 'peremption') or l.date_peremption is null or l.date_peremption >= public.aujourdhui())
      order by l.date_peremption nulls last, l.created_at
    loop
      exit when v_reste <= 0;
      v_parts := v_parts || jsonb_build_object('lot', v_lot.lot_id, 'quantite', least(v_lot.quantite, v_reste));
      v_reste := v_reste - least(v_lot.quantite, v_reste);
    end loop;

    if jsonb_array_length(v_parts) > 0 then
      -- Ce mouvement garde le reste « sans lot », ou à défaut la dernière part.
      if v_reste > 0 then
        new.quantite := v_reste;
      else
        new.lot_id := (v_parts -> -1 ->> 'lot')::uuid;
        new.quantite := (v_parts -> -1 ->> 'quantite')::numeric;
        v_parts := v_parts - (-1);
      end if;
      for v_i in 0 .. jsonb_array_length(v_parts) - 1 loop
        insert into public.mouvements_stock (type, produit_id, lot_id, quantite, source_id, destination_id,
          commande_id, livraison_id, motif, effectue_par, effectue_le)
        values (new.type, new.produit_id, (v_parts -> v_i ->> 'lot')::uuid, (v_parts -> v_i ->> 'quantite')::numeric,
          new.source_id, new.destination_id, new.commande_id, new.livraison_id, new.motif, new.effectue_par, new.effectue_le);
      end loop;
    end if;
  end if;

  return new;
end $$;

create trigger trg_controler_mouvement before insert on public.mouvements_stock
  for each row execute function public.fn_controler_mouvement();

-- ---------------------------------------------------------------------
-- 3. Alertes de stock, tenues à jour par la base
-- ---------------------------------------------------------------------
-- Stock bas et rupture : par entrepôt, selon le seuil du produit.
create or replace function public.fn_evaluer_stock_entrepot(p_entrepot uuid, p_produit uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_produit record;
  v_entrepot text := (select e.nom from public.entrepots e where e.id = p_entrepot);
  v_quantite numeric := public.fn_quantite_stock(p_entrepot, p_produit);
begin
  select p.nom, p.unite, p.seuil_stock_bas, (p.actif and p.deleted_at is null) as suivi
  into v_produit from public.produits p where p.id = p_produit;

  update public.alertes a set statut = 'resolue', resolue_le = now()
  where a.emplacement_id = p_entrepot and a.produit_id = p_produit and a.statut <> 'resolue'
    and ((a.type = 'rupture' and (v_quantite > 0 or not v_produit.suivi))
      or (a.type = 'stock_bas' and (v_quantite <= 0 or v_quantite >= v_produit.seuil_stock_bas or not v_produit.suivi)));

  if not v_produit.suivi then
    return;
  end if;
  if v_quantite <= 0 then
    insert into public.alertes (type, gravite, titre, message, produit_id, emplacement_id)
    values ('rupture', 'critique', 'Rupture : ' || v_produit.nom || ' à ' || v_entrepot,
      'Le stock de ce produit est à zéro dans cet entrepôt.', p_produit, p_entrepot)
    on conflict do nothing;
  elsif v_quantite < v_produit.seuil_stock_bas then
    insert into public.alertes (type, gravite, titre, message, produit_id, emplacement_id)
    values ('stock_bas', 'attention', 'Stock bas : ' || v_produit.nom || ' à ' || v_entrepot,
      'Il reste ' || public.fn_texte_quantite(v_quantite, v_produit.unite) || ' pour un seuil de '
        || public.fn_texte_quantite(v_produit.seuil_stock_bas, v_produit.unite) || '.',
      p_produit, p_entrepot)
    on conflict do nothing;
  end if;
end $$;

-- Péremption : lot qui périme bientôt (ou déjà périmé) et qui est encore
-- dans un entrepôt ou chez un commercial. Sans argument : tous les lots.
create or replace function public.fn_verifier_peremptions(p_lot uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_jours constant int := coalesce(
    (select (p.valeur #>> '{}')::int from public.parametres p where p.cle = 'peremption_alerte_jours'), 30);
  v_lot record;
begin
  for v_lot in
    select l.id, l.numero_lot, l.date_peremption, l.produit_id, pr.nom, pr.unite, coalesce(s.quantite, 0) as quantite
    from public.lots l
    join public.produits pr on pr.id = l.produit_id
    left join lateral (
      select coalesce(sum(m.quantite) filter (where ed.type in ('entrepot', 'agent')), 0)
           - coalesce(sum(m.quantite) filter (where es.type in ('entrepot', 'agent')), 0) as quantite
      from public.mouvements_stock m
      left join public.emplacements ed on ed.id = m.destination_id
      left join public.emplacements es on es.id = m.source_id
      where m.lot_id = l.id
    ) s on true
    where p_lot is null or l.id = p_lot
  loop
    if v_lot.quantite > 0 and v_lot.date_peremption <= public.aujourdhui() + v_jours then
      insert into public.alertes (type, gravite, titre, message, produit_id, lot_id)
      values (
        'peremption_proche',
        case when v_lot.date_peremption < public.aujourdhui() then 'critique' else 'attention' end::public.gravite_alerte,
        case when v_lot.date_peremption < public.aujourdhui() then 'Lot périmé : ' else 'Péremption proche : ' end
          || v_lot.nom || ' (lot ' || v_lot.numero_lot || ')',
        'Il en reste ' || public.fn_texte_quantite(v_lot.quantite, v_lot.unite) || ' ; péremption le '
          || to_char(v_lot.date_peremption, 'DD/MM/YYYY') || '.',
        v_lot.produit_id, v_lot.id
      )
      on conflict do nothing;
    else
      update public.alertes a set statut = 'resolue', resolue_le = now()
      where a.type = 'peremption_proche' and a.lot_id = v_lot.id and a.statut <> 'resolue';
    end if;
  end loop;
end $$;

-- Après chaque mouvement : seuils des entrepôts, stock embarqué, péremption.
create or replace function public.fn_suivre_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_source public.type_emplacement := public.fn_type_emplacement(new.source_id);
  v_destination public.type_emplacement := public.fn_type_emplacement(new.destination_id);
  v_quantite numeric;
begin
  if v_source = 'entrepot' then
    perform public.fn_evaluer_stock_entrepot(new.source_id, new.produit_id);
  end if;
  if v_destination = 'entrepot' then
    perform public.fn_evaluer_stock_entrepot(new.destination_id, new.produit_id);
  end if;

  -- Stock embarqué négatif : toléré (vente hors ligne), mais signalé.
  if v_source = 'agent' then
    v_quantite := public.fn_quantite_stock(new.source_id, new.produit_id);
    if v_quantite < 0 then
      insert into public.alertes (type, gravite, titre, message, produit_id, emplacement_id, agent_id)
      select 'stock_embarque_negatif', 'attention', 'Stock embarqué négatif : ' || a.nom_complet,
        p.nom || ' : ' || public.fn_texte_quantite(v_quantite, p.unite)
          || ' selon les mouvements. Un chargement a peut-être été oublié.',
        new.produit_id, new.source_id, new.source_id
      from public.profiles a, public.produits p
      where a.id = new.source_id and p.id = new.produit_id
      on conflict do nothing;
    end if;
  end if;
  if v_destination = 'agent' and public.fn_quantite_stock(new.destination_id, new.produit_id) >= 0 then
    update public.alertes a set statut = 'resolue', resolue_le = now()
    where a.type = 'stock_embarque_negatif' and a.emplacement_id = new.destination_id
      and a.produit_id = new.produit_id and a.statut <> 'resolue';
  end if;

  if new.lot_id is not null then
    perform public.fn_verifier_peremptions(new.lot_id);
  end if;
  return null;
end $$;

create trigger trg_suivre_stock after insert on public.mouvements_stock
  for each row execute function public.fn_suivre_stock();

-- Seuil changé, produit désactivé ou mis à la corbeille : on réévalue.
create or replace function public.fn_reevaluer_stock_produit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_entrepot uuid;
begin
  for v_entrepot in
    select e.id from public.entrepots e
    where exists (
      select 1 from public.mouvements_stock m
      where m.produit_id = new.id and (m.source_id = e.id or m.destination_id = e.id)
    )
  loop
    perform public.fn_evaluer_stock_entrepot(v_entrepot, new.id);
  end loop;
  return null;
end $$;

create trigger trg_reevaluer_stock_produit after update of seuil_stock_bas, actif, deleted_at on public.produits
  for each row
  when (old.seuil_stock_bas is distinct from new.seuil_stock_bas
    or old.actif is distinct from new.actif
    or old.deleted_at is distinct from new.deleted_at)
  execute function public.fn_reevaluer_stock_produit();

-- Un entrepôt qui contient encore du stock ne se désactive pas : la
-- marchandise deviendrait invisible.
create or replace function public.fn_proteger_entrepot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if ((not new.actif and old.actif) or (new.deleted_at is not null and old.deleted_at is null))
    and exists (
      select 1 from public.mouvements_stock m
      where m.destination_id = new.id or m.source_id = new.id
      group by m.produit_id
      having sum(case when m.destination_id = new.id then m.quantite else -m.quantite end) <> 0
    )
  then
    raise exception 'Cet entrepôt contient encore du stock : transférez-le avant de le désactiver'
      using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_proteger_entrepot before update on public.entrepots
  for each row execute function public.fn_proteger_entrepot();

-- ---------------------------------------------------------------------
-- 4. Saisies du tableau de bord
-- ---------------------------------------------------------------------
-- Un mouvement, avec au besoin le lot reçu (créé s'il n'existe pas encore).
-- Les droits sont ceux de la personne connectée (règles d'accès).
create or replace function public.enregistrer_mouvement(
  p_type public.type_mouvement,
  p_produit uuid,
  p_quantite numeric,
  p_source uuid,
  p_destination uuid,
  p_lot uuid default null,
  p_nouveau_lot jsonb default null,
  p_motif text default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_lot uuid := p_lot;
  v_id uuid;
begin
  if p_nouveau_lot is not null and nullif(btrim(p_nouveau_lot ->> 'numero_lot'), '') is not null then
    select l.id into v_lot from public.lots l
    where l.produit_id = p_produit and l.numero_lot = btrim(p_nouveau_lot ->> 'numero_lot');
    if v_lot is null then
      insert into public.lots (produit_id, numero_lot, date_fabrication, date_peremption, fournisseur)
      values (
        p_produit,
        btrim(p_nouveau_lot ->> 'numero_lot'),
        nullif(p_nouveau_lot ->> 'date_fabrication', '')::date,
        nullif(p_nouveau_lot ->> 'date_peremption', '')::date,
        nullif(btrim(p_nouveau_lot ->> 'fournisseur'), '')
      )
      returning id into v_lot;
    end if;
  end if;

  insert into public.mouvements_stock (type, produit_id, lot_id, quantite, source_id, destination_id, motif)
  values (p_type, p_produit, v_lot, p_quantite, p_source, p_destination, nullif(btrim(p_motif), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Inventaire : la personne saisit ce qu'elle a compté ; chaque écart
-- devient un ajustement. Renvoie le nombre d'ajustements créés.
-- p_lignes : [{produit_id, lot_id (vide = sans lot), quantite}].
create or replace function public.enregistrer_inventaire(p_emplacement uuid, p_lignes jsonb, p_motif text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_ligne jsonb;
  v_produit uuid;
  v_lot uuid;
  v_compte numeric;
  v_ecart numeric;
  v_nombre int := 0;
begin
  if not public.est_siege() then
    raise exception 'Seul le siège enregistre un inventaire' using errcode = '42501';
  end if;
  if public.fn_type_emplacement(p_emplacement) is distinct from 'entrepot'
    and public.fn_type_emplacement(p_emplacement) is distinct from 'agent'
  then
    raise exception 'Un inventaire se fait dans un entrepôt ou sur le stock d''un commercial' using errcode = '23514';
  end if;

  for v_ligne in select * from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) loop
    v_produit := (v_ligne ->> 'produit_id')::uuid;
    v_lot := nullif(v_ligne ->> 'lot_id', '')::uuid;
    v_compte := (v_ligne ->> 'quantite')::numeric;
    if v_compte is null or v_compte < 0 then
      raise exception 'Chaque quantité comptée doit être un nombre positif ou zéro' using errcode = '23514';
    end if;
    v_ecart := v_compte - public.fn_quantite_stock(p_emplacement, v_produit, v_lot, true);
    if v_ecart <> 0 then
      if nullif(btrim(p_motif), '') is null then
        raise exception 'Indiquez le motif : il est obligatoire quand le comptage ne correspond pas au stock'
          using errcode = '23514';
      end if;
      insert into public.mouvements_stock (type, produit_id, lot_id, quantite, source_id, destination_id, motif, effectue_par)
      values ('ajustement', v_produit, v_lot, abs(v_ecart),
        case when v_ecart < 0 then p_emplacement end,
        case when v_ecart > 0 then p_emplacement end,
        'Inventaire : ' || btrim(p_motif), auth.uid());
      v_nombre := v_nombre + 1;
    end if;
  end loop;
  return v_nombre;
end $$;

-- Sortir un lot périmé (ou abîmé) de partout où il reste : entrepôts et
-- stocks des commerciaux. Renvoie le nombre de mouvements créés.
create or replace function public.sortir_lot(p_lot uuid, p_motif text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_place record;
  v_nombre int := 0;
begin
  if not public.est_siege() then
    raise exception 'Seul le siège sort un lot du stock' using errcode = '42501';
  end if;
  for v_place in
    select m.produit_id, x.emplacement_id,
           sum(case when m.destination_id = x.emplacement_id then m.quantite else -m.quantite end) as quantite
    from public.mouvements_stock m
    cross join lateral (values (m.destination_id), (m.source_id)) as x(emplacement_id)
    join public.emplacements e on e.id = x.emplacement_id and e.type in ('entrepot', 'agent')
    where m.lot_id = p_lot
    group by m.produit_id, x.emplacement_id
    having sum(case when m.destination_id = x.emplacement_id then m.quantite else -m.quantite end) > 0
  loop
    insert into public.mouvements_stock (type, produit_id, lot_id, quantite, source_id, motif, effectue_par)
    values ('peremption', v_place.produit_id, p_lot, v_place.quantite, v_place.emplacement_id,
      coalesce(nullif(btrim(p_motif), ''), 'Lot périmé'), auth.uid());
    v_nombre := v_nombre + 1;
  end loop;
  return v_nombre;
end $$;

-- ---------------------------------------------------------------------
-- 5. Vues du tableau de bord
-- ---------------------------------------------------------------------
-- Ce qu'il y a à chaque endroit (entrepôts, commerciaux), par produit et
-- par lot, avec sa valeur au coût de revient (siège seulement).
create view public.stock_emplacements with (security_invoker = true) as
select
  sa.emplacement_id,
  sa.type_emplacement,
  coalesce(en.nom, pf.nom_complet) as emplacement_nom,
  pf.code_agent,
  sa.produit_id,
  p.code as produit_code,
  p.nom as produit_nom,
  p.unite,
  p.seuil_stock_bas,
  p.categorie_id,
  sa.lot_id,
  l.numero_lot,
  l.date_peremption,
  sa.quantite,
  k.cout_unitaire,
  sa.quantite * k.cout_unitaire as valeur
from public.stock_actuel sa
join public.produits p on p.id = sa.produit_id
left join public.entrepots en on en.id = sa.emplacement_id
left join public.profiles pf on pf.id = sa.emplacement_id
left join public.lots l on l.id = sa.lot_id
left join lateral (
  select cp.cout_unitaire from public.couts_produits cp
  where cp.produit_id = sa.produit_id and cp.date_debut <= public.aujourdhui()
  order by cp.date_debut desc limit 1
) k on true
where sa.quantite <> 0;

-- Chez les revendeurs : estimation (dernier relevé + livraisons − retours).
create view public.stock_revendeurs_detail with (security_invoker = true) as
select
  s.revendeur_id,
  r.nom as revendeur_nom,
  r.code as revendeur_code,
  r.zone_id,
  z.nom as zone_nom,
  r.commercial_id,
  s.produit_id,
  p.code as produit_code,
  p.nom as produit_nom,
  p.unite,
  s.quantite_estimee,
  s.dernier_releve_le
from public.stock_revendeurs s
join public.revendeurs r on r.id = s.revendeur_id and r.deleted_at is null
join public.produits p on p.id = s.produit_id
left join public.zones z on z.id = r.zone_id;

-- Journal des mouvements, avec les noms.
create view public.mouvements_liste with (security_invoker = true) as
select
  m.id,
  m.type,
  m.produit_id,
  p.code as produit_code,
  p.nom as produit_nom,
  p.unite,
  m.lot_id,
  l.numero_lot,
  m.quantite,
  m.source_id,
  es.type as source_type,
  coalesce(se.nom, sp.nom_complet, sr.nom) as source_nom,
  m.destination_id,
  ed.type as destination_type,
  coalesce(de.nom, dp.nom_complet, dr.nom) as destination_nom,
  m.commande_id,
  c.numero as commande_numero,
  m.livraison_id,
  m.motif,
  m.effectue_par,
  ep.nom_complet as effectue_par_nom,
  m.effectue_le,
  m.created_at
from public.mouvements_stock m
join public.produits p on p.id = m.produit_id
left join public.lots l on l.id = m.lot_id
left join public.emplacements es on es.id = m.source_id
left join public.entrepots se on se.id = m.source_id
left join public.profiles sp on sp.id = m.source_id
left join public.revendeurs sr on sr.id = m.source_id
left join public.emplacements ed on ed.id = m.destination_id
left join public.entrepots de on de.id = m.destination_id
left join public.profiles dp on dp.id = m.destination_id
left join public.revendeurs dr on dr.id = m.destination_id
left join public.commandes c on c.id = m.commande_id
left join public.profiles ep on ep.id = m.effectue_par;

-- Lots : ce qu'il en reste, où, et dans combien de jours ils périment.
create view public.lots_stock with (security_invoker = true) as
select
  l.id,
  l.produit_id,
  p.code as produit_code,
  p.nom as produit_nom,
  p.unite,
  l.numero_lot,
  l.date_fabrication,
  l.date_peremption,
  l.fournisseur,
  l.created_at,
  coalesce(s.quantite, 0) as quantite,
  coalesce(s.emplacements, '[]'::jsonb) as emplacements,
  l.date_peremption - public.aujourdhui() as jours_restants,
  case
    when coalesce(s.quantite, 0) <= 0 then 'epuise'
    when l.date_peremption < public.aujourdhui() then 'perime'
    when l.date_peremption <= public.aujourdhui() + j.jours then 'proche'
    else 'bon'
  end as etat
from public.lots l
join public.produits p on p.id = l.produit_id
cross join (
  select coalesce((select (pr.valeur #>> '{}')::int from public.parametres pr where pr.cle = 'peremption_alerte_jours'), 30) as jours
) j
left join (
  select
    sa.lot_id,
    sum(sa.quantite) as quantite,
    jsonb_agg(
      jsonb_build_object('id', sa.emplacement_id, 'type', sa.type_emplacement,
        'nom', coalesce(en.nom, pf.nom_complet), 'quantite', sa.quantite)
      order by sa.quantite desc
    ) filter (where sa.quantite <> 0) as emplacements
  from public.stock_actuel sa
  left join public.entrepots en on en.id = sa.emplacement_id
  left join public.profiles pf on pf.id = sa.emplacement_id
  where sa.lot_id is not null
  group by sa.lot_id
) s on s.lot_id = l.id
where l.deleted_at is null;

-- Entrepôts, avec ce qu'ils contiennent.
create view public.entrepots_liste with (security_invoker = true) as
select
  e.id,
  e.nom,
  e.zone_id,
  z.nom as zone_nom,
  e.adresse,
  e.latitude,
  e.longitude,
  e.responsable_id,
  r.nom_complet as responsable_nom,
  e.actif,
  e.created_at,
  coalesce(s.nb_produits, 0) as nb_produits,
  coalesce(s.quantite, 0) as quantite,
  coalesce(s.valeur, 0) as valeur
from public.entrepots e
left join public.zones z on z.id = e.zone_id
left join public.profiles r on r.id = e.responsable_id
left join (
  select se.emplacement_id,
         count(distinct se.produit_id) filter (where se.quantite > 0) as nb_produits,
         sum(se.quantite) as quantite,
         sum(se.valeur) as valeur
  from public.stock_emplacements se
  where se.type_emplacement = 'entrepot'
  group by se.emplacement_id
) s on s.emplacement_id = e.id
where e.deleted_at is null;

-- ---------------------------------------------------------------------
-- 6. Vérification quotidienne des péremptions (6 h à Niamey)
-- ---------------------------------------------------------------------
-- pg_cron existe sur Supabase (local et serveur) ; pas dans la base jetable
-- des tests, où cette étape est simplement sautée.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    execute $cron$select cron.schedule('makisha-peremptions', '0 5 * * *', 'select public.fn_verifier_peremptions()')$cron$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Droits
-- ---------------------------------------------------------------------
revoke all on public.stock_emplacements, public.stock_revendeurs_detail, public.mouvements_liste,
  public.lots_stock, public.entrepots_liste from public, anon, authenticated;
grant select on public.stock_emplacements, public.stock_revendeurs_detail, public.mouvements_liste,
  public.lots_stock, public.entrepots_liste to authenticated;
grant all on public.stock_emplacements, public.stock_revendeurs_detail, public.mouvements_liste,
  public.lots_stock, public.entrepots_liste to service_role;

revoke all on function
  public.fn_type_emplacement(uuid),
  public.fn_nom_emplacement(uuid),
  public.fn_quantite_stock(uuid, uuid, uuid, boolean),
  public.fn_texte_quantite(numeric, text),
  public.fn_controler_mouvement(),
  public.fn_evaluer_stock_entrepot(uuid, uuid),
  public.fn_verifier_peremptions(uuid),
  public.fn_suivre_stock(),
  public.fn_reevaluer_stock_produit(),
  public.fn_proteger_entrepot()
from public, anon, authenticated;
grant execute on function
  public.fn_type_emplacement(uuid),
  public.fn_nom_emplacement(uuid),
  public.fn_quantite_stock(uuid, uuid, uuid, boolean),
  public.fn_texte_quantite(numeric, text),
  public.fn_controler_mouvement(),
  public.fn_evaluer_stock_entrepot(uuid, uuid),
  public.fn_verifier_peremptions(uuid),
  public.fn_suivre_stock(),
  public.fn_reevaluer_stock_produit(),
  public.fn_proteger_entrepot()
to service_role;

revoke all on function
  public.enregistrer_mouvement(public.type_mouvement, uuid, numeric, uuid, uuid, uuid, jsonb, text),
  public.enregistrer_inventaire(uuid, jsonb, text),
  public.sortir_lot(uuid, text)
from public, anon;
grant execute on function
  public.enregistrer_mouvement(public.type_mouvement, uuid, numeric, uuid, uuid, uuid, jsonb, text),
  public.enregistrer_inventaire(uuid, jsonb, text),
  public.sortir_lot(uuid, text)
to authenticated, service_role;
