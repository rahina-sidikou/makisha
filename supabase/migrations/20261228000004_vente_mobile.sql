-- =====================================================================
-- Module 12.4 à 12.6 : vendre, livrer, encaisser sur le téléphone
-- (cahier, 3.5 à 3.9, 3.12 et 5.2)
-- =====================================================================
-- Le téléphone garde chaque opération puis l'envoie quand le réseau
-- revient. Chaque envoi est une fonction qui fait tout d'un coup (une
-- commande et ses lignes, sa livraison sur place, son paiement comptant) :
-- rien n'arrive à moitié. Renvoyée deux fois, la même opération n'est
-- créée qu'une fois. Les droits restent ceux du commercial connecté (règles
-- d'accès du module 0) ; prix, totaux, stock et échéances sont calculés par
-- la base comme au bureau.

-- Retour ou perte déclaré sur le terrain : photo à l'appui (cahier, 5.2).
alter table public.mouvements_stock add column photo_url text;

-- ---------------------------------------------------------------------
-- 1. Photos et signatures : le commercial lit et dépose les siennes
-- ---------------------------------------------------------------------
create or replace function public.preuve_accessible(p_chemin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_siege() or (
    public.est_commercial()
    and (
      (p_chemin ~ '^livraisons/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
        and exists (
          select 1 from public.livraisons l
          where l.id = substring(p_chemin from 12 for 36)::uuid and l.livreur_id = auth.uid()
        ))
      or (p_chemin ~ '^visites/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
        and exists (
          select 1 from public.visites v
          where v.id = substring(p_chemin from 9 for 36)::uuid and v.agent_id = auth.uid()
        ))
      or (p_chemin ~ '^revendeurs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
        and exists (
          select 1 from public.revendeurs r
          where r.id = substring(p_chemin from 12 for 36)::uuid and r.commercial_id = auth.uid()
        ))
      -- Reçu d'un encaissement qu'il a fait.
      or (p_chemin ~ '^paiements/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
        and exists (
          select 1 from public.paiements p
          where p.id = substring(p_chemin from 11 for 36)::uuid and p.encaisse_par = auth.uid()
        ))
      -- Photo d'un retour ou d'une perte qu'il a déclaré.
      or (p_chemin ~ '^mouvements/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
        and exists (
          select 1 from public.mouvements_stock m
          where m.id = substring(p_chemin from 12 for 36)::uuid and m.effectue_par = auth.uid()
        ))
    )
  )
$$;

-- ---------------------------------------------------------------------
-- 2. Numéros donnés par le téléphone
-- ---------------------------------------------------------------------
-- Le téléphone numérote ses commandes (C07-2026-00123) et ses reçus
-- (R-C07-2026-00012). Après une réinstallation, il peut redonner un numéro
-- déjà pris : la base prend alors le suivant libre, l'opération n'est
-- jamais perdue.
create or replace function public.fn_numero_suivant(p_numero text, p_table text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_prefixe text := substring(p_numero from '^(.*-)[0-9]+$');
  v_max integer;
begin
  if v_prefixe is null then
    raise exception 'Numéro mal formé : %', p_numero using errcode = '22023';
  end if;
  if p_table = 'commandes' then
    select max(substring(c.numero from '([0-9]+)$')::integer) into v_max
    from public.commandes c where c.numero like v_prefixe || '%' and c.numero ~ '-[0-9]+$';
  else
    select max(substring(p.numero from '([0-9]+)$')::integer) into v_max
    from public.paiements p where p.numero like v_prefixe || '%' and p.numero ~ '-[0-9]+$';
  end if;
  return v_prefixe || lpad((coalesce(v_max, 0) + 1)::text, 5, '0');
end $$;

revoke all on function public.fn_numero_suivant(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Encaissement (seul, ou payé comptant avec une commande)
-- ---------------------------------------------------------------------
-- p : id, numero, revendeur_id, montant, mode_code, reference_transaction,
-- telephone_payeur, recu_url, encaisse_le, visite_id, latitude, longitude,
-- notes, repartition [{commande_id, montant}] (proposée par le téléphone).
-- La part proposée ne dépasse jamais ce qui reste dû aujourd'hui ; le reste
-- va sur les commandes les plus anciennes.
create or replace function public.fn_encaisser_terrain(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_numero text := nullif(btrim(p ->> 'numero'), '');
  v_ligne jsonb;
  v_reste_du numeric;
  v_part numeric;
  v_reste numeric := (p ->> 'montant')::numeric;
  v_essai integer := 0;
begin
  loop
    begin
      insert into public.paiements (id, numero, revendeur_id, montant, mode_code, reference_transaction,
        telephone_payeur, recu_url, encaisse_par, encaisse_le, visite_id, latitude, longitude, notes, statut)
      values (
        v_id, v_numero, (p ->> 'revendeur_id')::uuid, (p ->> 'montant')::numeric, p ->> 'mode_code',
        nullif(btrim(p ->> 'reference_transaction'), ''), nullif(btrim(p ->> 'telephone_payeur'), ''),
        nullif(p ->> 'recu_url', ''), auth.uid(),
        coalesce(nullif(p ->> 'encaisse_le', '')::timestamptz, now()),
        nullif(p ->> 'visite_id', '')::uuid,
        nullif(p ->> 'latitude', '')::double precision, nullif(p ->> 'longitude', '')::double precision,
        nullif(btrim(p ->> 'notes'), ''), 'en_attente'
      );
      exit;
    exception when unique_violation then
      -- Même référence déjà saisie pour ce mode : on le dit (jamais « déjà envoyé »).
      if exists (
        select 1 from public.paiements x
        where x.mode_code = p ->> 'mode_code' and x.reference_transaction = nullif(btrim(p ->> 'reference_transaction'), '')
          and x.deleted_at is null and x.statut <> 'rejete'
      ) then
        raise exception 'La référence de transaction % est déjà enregistrée pour ce mode de paiement',
          btrim(p ->> 'reference_transaction') using errcode = '23514';
      end if;
      v_essai := v_essai + 1;
      if v_essai > 5 then
        raise;
      end if;
      v_numero := public.fn_numero_suivant(v_numero, 'paiements');
    end;
  end loop;

  for v_ligne in select * from jsonb_array_elements(coalesce(p -> 'repartition', '[]'::jsonb)) loop
    exit when v_reste <= 0;
    select c.reste_du into v_reste_du from public.commandes_a_payer c
    where c.id = (v_ligne ->> 'commande_id')::uuid and c.revendeur_id = (p ->> 'revendeur_id')::uuid;
    v_part := least(coalesce(v_reste_du, 0), (v_ligne ->> 'montant')::numeric, v_reste);
    if v_part > 0 then
      insert into public.paiement_affectations (paiement_id, commande_id, montant)
      values (v_id, (v_ligne ->> 'commande_id')::uuid, v_part);
      v_reste := v_reste - v_part;
    end if;
  end loop;
  if v_reste > 0 then
    perform public.imputer_paiement(v_id);
  end if;
  return v_numero;
end $$;

revoke all on function public.fn_encaisser_terrain(jsonb) from public, anon, authenticated;

create or replace function public.enregistrer_encaissement_terrain(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_numero text;
  v_auteur uuid;
begin
  if not public.est_commercial() then
    raise exception 'Réservé aux commerciaux sur le terrain' using errcode = '42501';
  end if;
  -- Déjà reçu : rien à refaire.
  select x.numero, x.encaisse_par into v_numero, v_auteur from public.paiements x where x.id = (p ->> 'id')::uuid;
  if found then
    if v_auteur is distinct from auth.uid() then
      raise exception 'Opération refusée' using errcode = '42501';
    end if;
    return jsonb_build_object('id', p ->> 'id', 'numero', v_numero, 'deja', true);
  end if;
  if not public.est_mon_revendeur((p ->> 'revendeur_id')::uuid) and not public.est_sur_ma_route((p ->> 'revendeur_id')::uuid) then
    raise exception 'Ce revendeur n''est pas dans votre portefeuille' using errcode = '42501';
  end if;
  v_numero := public.fn_encaisser_terrain(p);
  return jsonb_build_object('id', p ->> 'id', 'numero', v_numero);
end $$;

-- ---------------------------------------------------------------------
-- 4. Commande, vente directe livrée sur place, paiement comptant
-- ---------------------------------------------------------------------
-- p : id, numero, type (prevente, vente_directe), statut (devis, confirmee),
-- revendeur_id, visite_id, date_livraison_souhaitee, notes, latitude,
-- longitude, saisie_le, lignes [{produit_id, quantite}] ;
-- livraison (vente directe) : id, nom_receptionnaire, signature_url,
-- photo_url, latitude, longitude, precision_gps_m, livree_le ;
-- paiement (comptant) : comme un encaissement.
create or replace function public.enregistrer_vente_terrain(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_numero text := nullif(btrim(p ->> 'numero'), '');
  v_saisie timestamptz := coalesce(nullif(p ->> 'saisie_le', '')::timestamptz, now());
  v_statut public.statut_commande := coalesce(p ->> 'statut', 'confirmee')::public.statut_commande;
  v_type public.type_commande := coalesce(p ->> 'type', 'prevente')::public.type_commande;
  v_livraison jsonb := p -> 'livraison';
  v_paiement jsonb := p -> 'paiement';
  v_ligne jsonb;
  v_essai integer := 0;
  v_recu text;
  v_auteur uuid;
begin
  if not public.est_commercial() then
    raise exception 'Réservé aux commerciaux sur le terrain' using errcode = '42501';
  end if;
  select c.numero, c.agent_id into v_numero, v_auteur from public.commandes c where c.id = v_id;
  if found then
    if v_auteur is distinct from auth.uid() then
      raise exception 'Opération refusée' using errcode = '42501';
    end if;
    return jsonb_build_object('id', v_id, 'numero', v_numero, 'deja', true);
  end if;
  v_numero := nullif(btrim(p ->> 'numero'), '');
  if v_numero is null then
    raise exception 'Le numéro de la commande est donné par le téléphone' using errcode = '22023';
  end if;
  if v_statut not in ('devis', 'confirmee') then
    raise exception 'Sur le terrain, une commande est un devis ou une commande confirmée' using errcode = '23514';
  end if;
  if not public.est_mon_revendeur((p ->> 'revendeur_id')::uuid) then
    raise exception 'Ce revendeur n''est pas dans votre portefeuille' using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'lignes') <> 'array' or jsonb_array_length(p -> 'lignes') = 0 then
    raise exception 'Une commande contient au moins un produit' using errcode = '23514';
  end if;
  if v_type = 'vente_directe' and v_statut = 'confirmee' and v_livraison is null then
    raise exception 'Vente directe : la remise au revendeur (signature ou photo) accompagne la commande'
      using errcode = '23514';
  end if;

  -- La date de la commande est celle du téléphone (vente faite hors ligne) :
  -- prix, promotions et échéance de ce jour-là.
  loop
    begin
      insert into public.commandes (id, numero, type, statut, revendeur_id, agent_id, visite_id, date_commande,
        date_livraison_souhaitee, latitude, longitude, notes, saisie_le, cree_par)
      values (
        v_id, v_numero, v_type, v_statut, (p ->> 'revendeur_id')::uuid, auth.uid(),
        nullif(p ->> 'visite_id', '')::uuid, (v_saisie at time zone 'Africa/Niamey')::date,
        nullif(p ->> 'date_livraison_souhaitee', '')::date,
        nullif(p ->> 'latitude', '')::double precision, nullif(p ->> 'longitude', '')::double precision,
        nullif(btrim(p ->> 'notes'), ''), v_saisie, auth.uid()
      );
      exit;
    exception when unique_violation then
      v_essai := v_essai + 1;
      if v_essai > 5 then
        raise;
      end if;
      v_numero := public.fn_numero_suivant(v_numero, 'commandes');
    end;
  end loop;

  for v_ligne in select * from jsonb_array_elements(p -> 'lignes') loop
    insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire)
    values (v_id, (v_ligne ->> 'produit_id')::uuid, (v_ligne ->> 'quantite')::numeric, 0);
  end loop;

  -- Vente directe : remise tout de suite, depuis le stock du commercial.
  if v_type = 'vente_directe' and v_statut = 'confirmee' then
    insert into public.livraisons (id, commande_id, revendeur_id, livreur_id, statut, date_prevue, livree_le,
      latitude, longitude, precision_gps_m, nom_receptionnaire, signature_url, photo_url, visite_id)
    values (
      coalesce(nullif(v_livraison ->> 'id', '')::uuid, gen_random_uuid()), v_id, (p ->> 'revendeur_id')::uuid,
      auth.uid(), 'livree', (v_saisie at time zone 'Africa/Niamey')::date,
      coalesce(nullif(v_livraison ->> 'livree_le', '')::timestamptz, v_saisie),
      nullif(v_livraison ->> 'latitude', '')::double precision, nullif(v_livraison ->> 'longitude', '')::double precision,
      nullif(v_livraison ->> 'precision_gps_m', '')::real, nullif(btrim(v_livraison ->> 'nom_receptionnaire'), ''),
      nullif(v_livraison ->> 'signature_url', ''), nullif(v_livraison ->> 'photo_url', ''),
      nullif(p ->> 'visite_id', '')::uuid
    );
  end if;

  -- Payée comptant : l'encaissement va d'abord sur cette commande.
  if v_paiement is not null and v_statut = 'confirmee' then
    v_recu := public.fn_encaisser_terrain(
      v_paiement || jsonb_build_object(
        'revendeur_id', p ->> 'revendeur_id',
        'visite_id', p ->> 'visite_id',
        'repartition', jsonb_build_array(jsonb_build_object('commande_id', v_id, 'montant', v_paiement ->> 'montant'))
      )
    );
  end if;

  -- Payée en entier : l'alerte « crédit au-delà de la limite », posée par la
  -- base pendant l'ajout des lignes (avant le paiement), n'a pas lieu d'être.
  if exists (select 1 from public.commandes c where c.id = v_id and c.montant_paye >= c.montant_total) then
    delete from public.alertes a
    where a.type = 'plafond_depasse' and a.revendeur_id = (p ->> 'revendeur_id')::uuid
      and a.created_at = now() and a.message like 'Commande ' || v_numero || ' %';
  end if;

  return jsonb_build_object('id', v_id, 'numero', v_numero, 'recu', v_recu);
end $$;

-- ---------------------------------------------------------------------
-- 5. Livraison planifiée par le siège, validée sur place
-- ---------------------------------------------------------------------
-- p : id, statut (livree, partielle, echouee), lignes [{commande_ligne_id,
-- quantite}] (partielle), nom_receptionnaire, signature_url, photo_url,
-- motif_echec, latitude, longitude, precision_gps_m, livree_le, visite_id.
create or replace function public.valider_livraison_terrain(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_statut public.statut_livraison := (p ->> 'statut')::public.statut_livraison;
  v_actuel record;
  v_ligne jsonb;
begin
  if not public.est_commercial() then
    raise exception 'Réservé aux commerciaux sur le terrain' using errcode = '42501';
  end if;
  select l.statut, l.livreur_id into v_actuel from public.livraisons l where l.id = v_id and l.deleted_at is null;
  if v_actuel is null or v_actuel.livreur_id is distinct from auth.uid() then
    raise exception 'Cette livraison n''est pas à votre nom' using errcode = '42501';
  end if;
  -- Déjà validée (le téléphone renvoie la même validation) : rien à refaire.
  if v_actuel.statut in ('livree', 'partielle', 'echouee') then
    return jsonb_build_object('id', v_id, 'statut', v_actuel.statut, 'deja', true);
  end if;
  if v_actuel.statut = 'annulee' then
    raise exception 'Le siège a annulé cette livraison' using errcode = '23514';
  end if;
  if v_statut not in ('livree', 'partielle', 'echouee') then
    raise exception 'Une livraison se valide « livrée », « partielle » ou « échouée »' using errcode = '23514';
  end if;

  if v_statut = 'partielle' then
    update public.livraison_lignes set deleted_at = now() where livraison_id = v_id and deleted_at is null;
    for v_ligne in select * from jsonb_array_elements(coalesce(p -> 'lignes', '[]'::jsonb)) loop
      if (v_ligne ->> 'quantite')::numeric > public.reste_a_livrer((v_ligne ->> 'commande_ligne_id')::uuid, v_id) then
        raise exception 'On ne remet pas plus que ce qui reste à livrer' using errcode = '23514';
      end if;
      insert into public.livraison_lignes (livraison_id, commande_ligne_id, produit_id, quantite)
      select v_id, cl.id, cl.produit_id, (v_ligne ->> 'quantite')::numeric
      from public.commande_lignes cl
      join public.livraisons l on l.id = v_id and l.commande_id = cl.commande_id
      where cl.id = (v_ligne ->> 'commande_ligne_id')::uuid and (v_ligne ->> 'quantite')::numeric > 0;
    end loop;
  end if;

  update public.livraisons
  set statut = v_statut,
      livree_le = case when v_statut in ('livree', 'partielle')
                       then coalesce(nullif(p ->> 'livree_le', '')::timestamptz, now()) end,
      nom_receptionnaire = coalesce(nullif(btrim(p ->> 'nom_receptionnaire'), ''), nom_receptionnaire),
      signature_url = coalesce(nullif(p ->> 'signature_url', ''), signature_url),
      photo_url = coalesce(nullif(p ->> 'photo_url', ''), photo_url),
      motif_echec = case when v_statut = 'echouee' then nullif(btrim(p ->> 'motif_echec'), '') else motif_echec end,
      latitude = coalesce(nullif(p ->> 'latitude', '')::double precision, latitude),
      longitude = coalesce(nullif(p ->> 'longitude', '')::double precision, longitude),
      precision_gps_m = coalesce(nullif(p ->> 'precision_gps_m', '')::real, precision_gps_m),
      visite_id = coalesce(nullif(p ->> 'visite_id', '')::uuid, visite_id)
  where id = v_id;
  return jsonb_build_object('id', v_id, 'statut', v_statut);
end $$;

-- ---------------------------------------------------------------------
-- 6. Relevé de stock chez le revendeur
-- ---------------------------------------------------------------------
-- p : id, revendeur_id, visite_id, releve_le, notes, lignes [{produit_id, quantite}].
create or replace function public.enregistrer_releve_terrain(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_ligne jsonb;
begin
  if not public.est_commercial() then
    raise exception 'Réservé aux commerciaux sur le terrain' using errcode = '42501';
  end if;
  if exists (select 1 from public.releves_stock r where r.id = v_id) then
    if not exists (select 1 from public.releves_stock r where r.id = v_id and r.agent_id = auth.uid()) then
      raise exception 'Opération refusée' using errcode = '42501';
    end if;
    return jsonb_build_object('id', v_id, 'deja', true);
  end if;
  if not public.est_mon_revendeur((p ->> 'revendeur_id')::uuid) and not public.est_sur_ma_route((p ->> 'revendeur_id')::uuid) then
    raise exception 'Ce revendeur n''est pas dans votre portefeuille' using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'lignes') <> 'array' or jsonb_array_length(p -> 'lignes') = 0 then
    raise exception 'Un relevé compte au moins un produit' using errcode = '23514';
  end if;
  insert into public.releves_stock (id, revendeur_id, agent_id, visite_id, releve_le, notes)
  values (v_id, (p ->> 'revendeur_id')::uuid, auth.uid(), nullif(p ->> 'visite_id', '')::uuid,
    coalesce(nullif(p ->> 'releve_le', '')::timestamptz, now()), nullif(btrim(p ->> 'notes'), ''));
  for v_ligne in select * from jsonb_array_elements(p -> 'lignes') loop
    insert into public.releve_stock_lignes (releve_id, produit_id, quantite)
    values (v_id, (v_ligne ->> 'produit_id')::uuid, (v_ligne ->> 'quantite')::numeric);
  end loop;
  return jsonb_build_object('id', v_id);
end $$;

revoke all on function public.enregistrer_encaissement_terrain(jsonb) from public, anon;
revoke all on function public.enregistrer_vente_terrain(jsonb) from public, anon;
revoke all on function public.valider_livraison_terrain(jsonb) from public, anon;
revoke all on function public.enregistrer_releve_terrain(jsonb) from public, anon;
grant execute on function public.enregistrer_encaissement_terrain(jsonb) to authenticated;
grant execute on function public.enregistrer_vente_terrain(jsonb) to authenticated;
grant execute on function public.valider_livraison_terrain(jsonb) to authenticated;
grant execute on function public.enregistrer_releve_terrain(jsonb) to authenticated;
