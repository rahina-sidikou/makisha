-- Scénario de test : on joue chaque rôle et on compare au résultat attendu.
create schema test;
create table test.ids (nom text primary key, id uuid not null default gen_random_uuid());
insert into test.ids (nom) values
  ('admin'), ('sup'), ('c1'), ('c2'), ('nouveau'), ('rev'),
  ('cat'), ('prod'), ('ent'), ('rv1'), ('rv2'), ('rv3'),
  ('cmd1'), ('cmd2'), ('liv1'), ('liv2'), ('pai1'), ('tour1'), ('rel1'),
  ('vis1'), ('vis2'), ('vis3'), ('prod2'), ('ent2'), ('mvt1'), ('cmd3'), ('cmd4'), ('cmd5'), ('rel2'), ('rv4'), ('cmd6'), ('com1'), ('qua1');
create table test.resultats (n serial primary key, ok boolean, libelle text, obtenu text, attendu text);

create function test.v(p_libelle text, p_qui text, p_sql text, p_attendu text) returns void
language plpgsql as $$
declare
  v_sql text := p_sql;
  v text;
  r record;
  v_uid uuid;
begin
  for r in select nom, id from test.ids order by length(nom) desc loop
    v_sql := replace(v_sql, ':' || r.nom, quote_literal(r.id));
  end loop;
  if p_qui = 'anon' then
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('role', 'anon', true);
  elsif p_qui = 'postgres' then
    perform set_config('request.jwt.claim.sub', '', true);
  else
    select id into strict v_uid from test.ids where nom = p_qui;
    perform set_config('request.jwt.claim.sub', v_uid::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
  begin
    execute v_sql into v;
  exception when others then
    v := 'ERREUR ' || sqlstate;
    raise notice '% -> % %', p_libelle, sqlstate, sqlerrm;
  end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
  insert into test.resultats (ok, libelle, obtenu, attendu)
  values (v is not distinct from p_attendu, p_libelle, v, p_attendu);
end $$;

-- ---------------------------------------------------------------- comptes
insert into auth.users (id, email)
select id, nom || '@test' from test.ids where nom in ('admin', 'sup', 'c1', 'c2', 'nouveau', 'rev');

select test.v('Nouveaux comptes : inactifs, rôle minimal', 'postgres',
  $$select count(*) || '/' || count(*) filter (where not actif and role = 'revendeur') from public.profiles$$, '6/6');
select test.v('Premier admin promu depuis l''éditeur SQL', 'postgres',
  $$with x as (update public.profiles set role = 'administrateur', actif = true where id = :admin returning 1) select count(*) from x$$, '1');
select test.v('Admin active le superviseur', 'admin',
  $$with x as (update public.profiles set role = 'superviseur', actif = true where id = :sup returning 1) select count(*) from x$$, '1');
select test.v('Admin active les commerciaux', 'admin',
  $$with x as (update public.profiles set role = 'commercial', actif = true, code_agent = case when id = :c1 then 'C01' else 'C02' end where id in (:c1, :c2) returning 1) select count(*) from x$$, '2');
select test.v('Admin active un compte revendeur', 'admin',
  $$with x as (update public.profiles set actif = true where id = :rev returning 1) select count(*) from x$$, '1');
select test.v('Stock embarqué créé pour chaque commercial', 'postgres',
  $$select count(*) from public.emplacements where type = 'agent'$$, '2');

-- ------------------------------------------------------- accès de base
select test.v('Sans connexion : aucune table', 'anon', $$select count(*) from public.zones$$, 'ERREUR 42501');
select test.v('Sans connexion : aucune fonction', 'anon', $$select public.mon_role()$$, 'ERREUR 42501');
select test.v('Compte non activé : ne voit rien', 'nouveau',
  $$select (select count(*) from public.zones) + (select count(*) from public.produits) + (select count(*) from public.revendeurs)$$, '0');
select test.v('Compte non activé : voit sa fiche', 'nouveau', $$select count(*) from public.profiles$$, '1');
select test.v('Compte non activé : ne peut pas s''activer', 'nouveau',
  $$update public.profiles set role = 'administrateur', actif = true where id = :nouveau$$, 'ERREUR 42501');
select test.v('Superviseur : ne peut pas se promouvoir admin', 'sup',
  $$update public.profiles set role = 'administrateur' where id = :sup$$, 'ERREUR 42501');
select test.v('Superviseur : ne modifie pas le compte d''un autre', 'sup',
  $$with x as (update public.profiles set telephone = '1' where id = :c1 returning 1) select count(*) from x$$, '0');
select test.v('Commercial : ne change pas lui-même son identifiant (téléphone)', 'c1',
  $$update public.profiles set telephone = '96000001' where id = :c1$$, 'ERREUR 42501');
select test.v('Rôle revendeur : aucun accès aux données', 'rev',
  $$select (select count(*) from public.zones) + (select count(*) from public.produits) + (select count(*) from public.revendeurs)$$, '0');
select test.v('Zones : 8 régions + 63 départements + 5 arrondissements', 'admin',
  $$select count(*) filter (where niveau = 'region') || '/' || count(*) filter (where niveau = 'departement') || '/' || count(*) filter (where niveau = 'commune') from public.zones$$, '8/63/5');
select test.v('Chaque zone rattachée à sa région', 'c1', $$select count(*) from public.zones_regions$$, '76');
select test.v('Commercial : lit les listes de référence', 'c1',
  $$select (select count(*) from public.modes_paiement) || '/' || (select count(*) from public.parametres)$$, '5/22');
select test.v('Commercial : n''ajoute pas de zone', 'c1',
  $$insert into public.zones (niveau, nom) values ('region', 'X')$$, 'ERREUR 42501');
select test.v('Superviseur : ne change pas les paramètres', 'sup',
  $$with x as (update public.parametres set valeur = '45' where cle = 'revendeur_inactif_jours' returning 1) select count(*) from x$$, '0');
select test.v('Admin : change les paramètres', 'admin',
  $$with x as (update public.parametres set valeur = '45' where cle = 'revendeur_inactif_jours' returning 1) select count(*) from x$$, '1');

-- ------------------------------------------------------------ catalogue
select test.v('Superviseur : crée catégorie + produit + entrepôt', 'sup', $$
  with a as (insert into public.categories_produit (id, nom) values (:cat, 'Engrais') returning 1),
       b as (insert into public.produits (id, code, nom, categorie_id, unite, prix_base, suivi_par_lot) values (:prod, 'NPK-50', 'NPK 15-15-15 sac 50 kg', :cat, 'sac', 1000, false) returning 1),
       c as (insert into public.entrepots (id, nom) values (:ent, 'Entrepôt central Niamey') returning 1)
  select (select count(*) from a) + (select count(*) from b) + (select count(*) from c)$$, '3');
select test.v('Superviseur : ne saisit pas le coût de revient', 'sup',
  $$insert into public.couts_produits (produit_id, cout_unitaire) values (:prod, 600)$$, 'ERREUR 42501');
select test.v('Admin : saisit le coût de revient', 'admin',
  $$with x as (insert into public.couts_produits (produit_id, cout_unitaire, date_debut) values (:prod, 600, '2026-01-01') returning 1) select count(*) from x$$, '1');
select test.v('Commercial : voit le produit, pas son coût', 'c1',
  $$select (select count(*) from public.produits) || '/' || (select count(*) from public.couts_produits)$$, '1/0');

-- ----------------------------------------------------------- revendeurs
select test.v('Superviseur : crée 2 revendeurs', 'sup', $$
  with x as (insert into public.revendeurs (id, nom, telephone, zone_id, commercial_id, niveau, plafond_credit, delai_paiement_jours, latitude, longitude)
    values (:rv1, 'Boutique Alhéri', '90000000', (select id from public.zones where nom = 'Niamey I'), :c1, 'premium', 500000, 30, 13.52, 2.11),
           (:rv2, 'Dépôt Zinder Centre', '91000000', (select id from public.zones where nom = 'Mirriah'), :c2, 'actif', 100000, 15, 13.80, 8.99)
    returning 1) select count(*) from x$$, '2');
select test.v('Chaque commercial ne voit que son portefeuille', 'c1', $$select string_agg(nom, ',') from public.revendeurs$$, 'Boutique Alhéri');
select test.v('… idem pour l''autre commercial', 'c2', $$select string_agg(nom, ',') from public.revendeurs$$, 'Dépôt Zinder Centre');
select test.v('Commercial : crée un prospect (niveau et crédit ignorés)', 'c1', $$
  with x as (insert into public.revendeurs (id, nom, telephone, commercial_id, niveau, plafond_credit, delai_paiement_jours)
    values (:rv3, 'Kiosque Wadata', '92000000', :c1, 'premium', 999999, 90) returning niveau, plafond_credit, delai_paiement_jours)
  select niveau || '/' || plafond_credit || '/' || delai_paiement_jours from x$$, 'nouveau/0.00/0');
select test.v('Commercial : ne crée pas un revendeur pour un collègue', 'c1',
  $$insert into public.revendeurs (nom, telephone, commercial_id) values ('X', '91000009', :c2)$$, 'ERREUR 42501');
select test.v('Commercial : corrige le téléphone, pas le plafond ni l''attribution', 'c1', $$
  with x as (update public.revendeurs set telephone = '90000001', plafond_credit = 9000000, commercial_id = :c2, niveau = 'nouveau' where id = :rv1
    returning telephone, plafond_credit, niveau, commercial_id)
  select telephone || '/' || plafond_credit || '/' || niveau || '/' || (commercial_id = :c1) from x$$, '+22790000001/500000.00/premium/true');
select test.v('Commercial : ne touche pas le revendeur d''un collègue', 'c1',
  $$with x as (update public.revendeurs set telephone = '0' where id = :rv2 returning 1) select count(*) from x$$, '0');

-- ---------------------------------------------------------------- stock
select test.v('Superviseur : réception 100 puis chargement 40 au commercial', 'sup', $$
  with x as (insert into public.mouvements_stock (type, produit_id, quantite, source_id, destination_id, effectue_par)
    values ('reception', :prod, 100, null, :ent, :sup), ('chargement', :prod, 40, :ent, :c1, :sup) returning 1) select count(*) from x$$, '2');
select test.v('Stock : central 60, embarqué 40', 'sup',
  $$select string_agg(type_emplacement || '=' || quantite::int, ',' order by type_emplacement) from public.stock_actuel$$, 'entrepot=60,agent=40');
select test.v('Commercial : ne voit que son stock embarqué', 'c1',
  $$select string_agg(type_emplacement || '=' || quantite::int, ',' order by type_emplacement) from public.stock_actuel$$, 'agent=40');
select test.v('L''autre commercial : rien', 'c2', $$select count(*) from public.stock_actuel$$, '0');
select test.v('Commercial : ne se charge pas du stock tout seul', 'c1',
  $$insert into public.mouvements_stock (type, produit_id, quantite, source_id, destination_id, effectue_par) values ('chargement', :prod, 50, :ent, :c1, :c1)$$, 'ERREUR 42501');
select test.v('Commercial : ne sort pas le stock d''un collègue', 'c1',
  $$insert into public.mouvements_stock (type, produit_id, quantite, source_id, destination_id, effectue_par) values ('livraison', :prod, 1, :c2, :rv1, :c1)$$, 'ERREUR 42501');

-- ------------------------------------------------------------ commandes
select test.v('Commercial : saisit une commande (total trafiqué à 1)', 'c1', $$
  with x as (insert into public.commandes (id, numero, type, revendeur_id, agent_id, montant_total, montant_paye)
    values (:cmd1, 'C01-2026-00001', 'vente_directe', :rv1, :c1, 1, 1) returning 1) select count(*) from x$$, '1');
select test.v('… avec 2 lignes', 'c1', $$
  with x as (insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire, remise)
    values (:cmd1, :prod, 10, 1000, 500), (:cmd1, :prod, 5, 2000, 0) returning 1) select count(*) from x$$, '2');
select test.v('Les prix saisis par le commercial sont ignorés : le tarif s''applique', 'c1',
  $$select string_agg(prix_unitaire::int::text || '-' || remise::int, ',' order by quantite) from public.commande_lignes where commande_id = :cmd1$$, '1000-0,1000-0');
select test.v('Totaux calculés par la base + échéance à 30 jours', 'c1',
  $$select montant_brut || '/' || montant_remise || '/' || montant_total || '/' || montant_paye || '/' || statut_paiement || '/' || (date_echeance - date_commande) from public.commandes where id = :cmd1$$,
  '15000.00/0.00/15000.00/0.00/impaye/30');
select test.v('Commercial : ne peut pas déclarer la commande payée', 'c1', $$
  with x as (update public.commandes set montant_paye = 19500, montant_total = 1 where id = :cmd1 returning montant_total, montant_paye)
  select montant_total || '/' || montant_paye from x$$, '15000.00/0.00');
select test.v('Commercial : pas de commande au nom d''un collègue', 'c1',
  $$insert into public.commandes (numero, revendeur_id, agent_id) values ('X-1', :rv1, :c2)$$, 'ERREUR 42501');
select test.v('Commercial : pas de commande « livrée » à la main', 'c1',
  $$insert into public.commandes (numero, revendeur_id, agent_id, statut) values ('X-2', :rv1, :c1, 'livree')$$, 'ERREUR 42501');
select test.v('… ni par modification', 'c1',
  $$update public.commandes set statut = 'livree' where id = :cmd1$$, 'ERREUR 42501');
select test.v('L''autre commercial : ne voit ni la commande ni ses lignes', 'c2',
  $$select (select count(*) from public.commandes) + (select count(*) from public.commande_lignes)$$, '0');
select test.v('L''autre commercial : n''ajoute pas de ligne', 'c2',
  $$insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) values (:cmd1, :prod, 1, 1)$$, 'ERREUR 42501');
select test.v('Ventes du jour : le siège voit la marge', 'sup',
  $$select (select nom from public.zones z where z.id = v.region_id) || '/' || chiffre_affaires::int || '/' || marge::int from public.ventes_quotidiennes v$$, 'Niamey/15000/6000');
select test.v('Ventes du jour : le commercial ne voit pas la marge', 'c1',
  $$select chiffre_affaires::int || '/' || coalesce(marge::int::text, 'cachée') from public.ventes_quotidiennes$$, '15000/cachée');

-- ------------------------------------------------------------ paiements
select test.v('Commercial : encaisse 10 000 par Airtel Money', 'c1', $$
  with x as (insert into public.paiements (id, revendeur_id, montant, mode_code, reference_transaction, encaisse_par, recu_url)
    values (:pai1, :rv1, 10000, 'airtel_money', 'TX123', :c1, 'recus/tx123.jpg') returning 1) select count(*) from x$$, '1');
select test.v('Commercial : ne valide pas lui-même un paiement', 'c1',
  $$insert into public.paiements (revendeur_id, montant, mode_code, reference_transaction, encaisse_par, statut, recu_url) values (:rv1, 5, 'airtel_money', 'TX999', :c1, 'confirme', 'recus/tx999.jpg')$$, 'ERREUR 42501');
select test.v('Même transaction saisie deux fois : refusée', 'c1',
  $$insert into public.paiements (revendeur_id, montant, mode_code, reference_transaction, encaisse_par, recu_url) values (:rv1, 10000, 'airtel_money', 'TX123', :c1, 'recus/tx123b.jpg')$$, 'ERREUR 23505');
select test.v('Répartition supérieure au paiement : refusée', 'c1',
  $$insert into public.paiement_affectations (paiement_id, commande_id, montant) values (:pai1, :cmd1, 12000)$$, 'ERREUR 23514');
select test.v('Répartition sur la commande', 'c1',
  $$with x as (insert into public.paiement_affectations (paiement_id, commande_id, montant) values (:pai1, :cmd1, 10000) returning 1) select count(*) from x$$, '1');
select test.v('Commande : payée partiellement', 'c1',
  $$select montant_paye || '/' || statut_paiement from public.commandes where id = :cmd1$$, '10000.00/partiel');
select test.v('Créance du revendeur : 5 000', 'sup',
  $$select total_du::int from public.creances_revendeurs where revendeur_id = :rv1$$, '5000');
select test.v('L''autre commercial : ne voit pas le paiement', 'c2', $$select count(*) from public.paiements$$, '0');
select test.v('Superviseur rejette le paiement → commande impayée', 'sup', $$
  with x as (update public.paiements set statut = 'rejete', valide_par = :sup, valide_le = now(), motif_rejet = 'Référence introuvable' where id = :pai1 returning 1)
  select count(*) from x$$, '1');
select test.v('… vérification', 'sup', $$select montant_paye || '/' || statut_paiement from public.commandes where id = :cmd1$$, '0.00/impaye');
select test.v('Superviseur confirme finalement le paiement', 'sup', $$
  with x as (update public.paiements set statut = 'confirme', motif_rejet = null where id = :pai1 returning 1) select count(*) from x$$, '1');
select test.v('… vérification', 'sup', $$select montant_paye || '/' || statut_paiement from public.commandes where id = :cmd1$$, '10000.00/partiel');
select test.v('Commercial : ne modifie plus un paiement validé', 'c1',
  $$with x as (update public.paiements set montant = 19500 where id = :pai1 returning 1) select count(*) from x$$, '0');
select test.v('Commercial : ne répartit plus un paiement validé', 'c1',
  $$with x as (update public.paiement_affectations set montant = 1 where paiement_id = :pai1 returning 1) select count(*) from x$$, '0');

-- ----------------------------------------------------------- livraisons
select test.v('Commercial : démarre la livraison', 'c1', $$
  with x as (insert into public.livraisons (id, commande_id, revendeur_id, livreur_id, statut) values (:liv1, :cmd1, :rv1, :c1, 'en_cours') returning 1)
  select count(*) from x$$, '1');
select test.v('La commande passe « en livraison »', 'c1', $$select statut::text from public.commandes where id = :cmd1$$, 'en_livraison');
select test.v('Livraison sans preuve : refusée', 'c1', $$update public.livraisons set statut = 'livree' where id = :liv1$$, 'ERREUR 23514');
select test.v('Livraison avec photo : acceptée', 'c1', $$
  with x as (update public.livraisons set statut = 'livree', photo_url = 'preuves/liv1.jpg', livree_le = now(), nom_receptionnaire = 'Alhéri' where id = :liv1 returning 1)
  select count(*) from x$$, '1');
select test.v('La commande passe « livrée »', 'c1', $$select statut::text from public.commandes where id = :cmd1$$, 'livree');
select test.v('La livraison validée sort d''elle-même les 15 sacs du stock du livreur', 'c1',
  $$select count(*) || '/' || sum(quantite)::int from public.mouvements_stock where livraison_id = :liv1$$, '2/15');
select test.v('Les 3 niveaux : central 60, embarqué 25, revendeur 15', 'sup', $$
  select (select string_agg(type_emplacement || '=' || quantite::int, ',' order by type_emplacement) from public.stock_actuel)
    || ',revendeur=' || (select quantite_estimee::int from public.stock_revendeurs where revendeur_id = :rv1)$$, 'entrepot=60,agent=25,revendeur=15');
select test.v('Mouvement de stock : non modifiable', 'sup', $$update public.mouvements_stock set quantite = 1$$, 'ERREUR 42501');
select test.v('Mouvement de stock : non supprimable', 'admin', $$delete from public.mouvements_stock$$, 'ERREUR 42501');
select test.v('Commande livrée : le commercial ne la modifie plus', 'c1',
  $$with x as (update public.commandes set notes = 'x' where id = :cmd1 returning 1) select count(*) from x$$, '0');
select test.v('… ni ses lignes', 'c1',
  $$with x as (update public.commande_lignes set quantite = 1 where commande_id = :cmd1 returning 1) select count(*) from x$$, '0');
select test.v('… ni la livraison', 'c1',
  $$with x as (update public.livraisons set notes = 'x' where id = :liv1 returning 1) select count(*) from x$$, '0');
select test.v('Commande livrée : pas de ligne ajoutée après coup', 'c1',
  $$insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) values (:cmd1, :prod, 1, 1)$$, 'ERREUR 42501');
select test.v('Commande livrée : le siège peut encore corriger', 'sup',
  $$with x as (update public.commandes set notes = 'corrigé' where id = :cmd1 returning 1) select count(*) from x$$, '1');
select test.v('Commercial : compte le stock chez le revendeur', 'c1',
  $$with x as (insert into public.releves_stock (id, revendeur_id, agent_id, releve_le) values (:rel1, :rv1, :c1, now() + interval '1 second') returning 1) select count(*) from x$$, '1');
select test.v('… 12 sacs restants', 'c1',
  $$with x as (insert into public.releve_stock_lignes (releve_id, produit_id, quantite) values (:rel1, :prod, 12) returning 1) select count(*) from x$$, '1');
select test.v('L''autre commercial : n''ajoute rien à ce comptage', 'c2',
  $$insert into public.releve_stock_lignes (releve_id, produit_id, quantite) values (:rel1, :prod, 99)$$, 'ERREUR 42501');
select test.v('Stock estimé chez le revendeur = dernier comptage', 'c1',
  $$select quantite_estimee::int from public.stock_revendeurs where revendeur_id = :rv1$$, '12');

-- -------------------------------------------- tournées (hors portefeuille)
select test.v('Superviseur : commande par téléphone + livraison confiée à l''autre commercial', 'sup', $$
  with a as (insert into public.commandes (id, numero, revendeur_id) values (:cmd2, 'SIEGE-2026-00001', :rv1) returning 1),
       b as (insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) select :cmd2, :prod, 3, 1000 from a returning 1),
       c as (insert into public.livraisons (id, commande_id, revendeur_id, livreur_id, date_prevue) select :liv2, :cmd2, :rv1, :c2, public.aujourdhui() from a returning 1)
  select (select count(*) from b) + (select count(*) from c)$$, '2');
select test.v('Le livreur voit ce revendeur et cette commande, pas le reste', 'c2', $$
  select (select count(*) from public.revendeurs) || '/' || (select string_agg(numero, ',') from public.commandes) || '/' || (select count(*) from public.commande_lignes)
    || '/' || (select count(*) from public.paiements)$$, '2/SIEGE-2026-00001/1/0');
select test.v('Le livreur valide sa livraison avec signature', 'c2', $$
  with x as (update public.livraisons set statut = 'livree', signature_url = 'preuves/liv2.png', livree_le = now() where id = :liv2 returning 1) select count(*) from x$$, '1');
select test.v('Superviseur : planifie une tournée', 'sup', $$
  with a as (insert into public.tournees (id, jour, agent_id, entrepot_id) values (:tour1, public.aujourdhui(), :c1, :ent) returning 1),
       b as (insert into public.tournee_arrets (tournee_id, revendeur_id, ordre) select :tour1, :rv2, 1 from a returning 1)
  select count(*) from b$$, '1');
select test.v('Le commercial voit l''arrêt et le revendeur de sa tournée', 'c1',
  $$select (select count(*) from public.tournee_arrets) || '/' || (select count(*) from public.revendeurs where id = :rv2)$$, '1/1');
select test.v('Commercial : ne crée pas de tournée', 'c1',
  $$insert into public.tournees (jour, agent_id) values (public.aujourdhui(), :c1)$$, 'ERREUR 42501');
select test.v('Commercial : fait avancer sa tournée', 'c1',
  $$with x as (update public.tournees set statut = 'en_cours', debut_le = now() where id = :tour1 returning 1) select count(*) from x$$, '1');

-- ------------------------------------------------------------- terrain
select test.v('Commercial : démarre sa journée', 'c1', $$
  with a as (insert into public.journees_agent (agent_id, debut_le, debut_latitude, debut_longitude)
    values (:c1, now() - interval '3 hours', 13.51, 2.12) returning 1) select count(*) from a$$, '1');
select test.v('Commercial : envoie ses positions GPS', 'c1', $$
  with c as (insert into public.positions_gps (agent_id, evenement, latitude, longitude, batterie_pct, capture_le)
    values (:c1, 'debut_journee', 13.51, 2.12, 80, now() - interval '2 hours'), (:c1, 'arrivee_pdv', 13.52, 2.11, 78, now() - interval '1 hour')
    returning 1) select count(*) from c$$, '2');
select test.v('Commercial : pointe une visite devant le point de vente', 'c1', $$
  with b as (insert into public.visites (revendeur_id, agent_id, latitude, longitude) values (:rv1, :c1, 13.52, 2.11)
    returning passage_confirme, distance_pdv_m) select passage_confirme || '/' || distance_pdv_m from b$$, 'true/0');
select test.v('Commercial : pas de position au nom d''un collègue', 'c1',
  $$insert into public.positions_gps (agent_id, evenement, latitude, longitude) values (:c2, 'intervalle', 13, 2)$$, 'ERREUR 42501');
select test.v('Position GPS : non modifiable', 'c1', $$update public.positions_gps set latitude = 0$$, 'ERREUR 42501');
select test.v('Carte : le siège voit la dernière position de chaque agent', 'sup',
  $$select count(*) || '/' || max(evenement::text) from public.dernieres_positions$$, '1/arrivee_pdv');
select test.v('Carte : un commercial ne voit pas la position des autres', 'c2', $$select count(*) from public.dernieres_positions$$, '0');
select test.v('Activité revendeurs', 'sup',
  $$select nb_commandes_30j || '/' || ca_30j::int || '/' || jours_sans_commande from public.activite_revendeurs where revendeur_id = :rv1$$, '2/18000/0');

-- ------------------------------------------- comptes et objectifs (module 2)
select test.v('Sans connexion : ne crée pas de compte', 'anon',
  $$select public.creer_compte('commercial', 'Test Test', 'provisoire1', null, '90112233')$$, 'ERREUR 42501');
select test.v('Commercial : ne crée pas de compte', 'c1',
  $$select public.creer_compte('commercial', 'Test Test', 'provisoire1', null, '90112233')$$, 'ERREUR 42501');
select test.v('Superviseur : crée un commercial', 'sup',
  $$select (public.creer_compte('commercial', '  Moussa   Garba ', 'provisoire1', null, '90 11 22 33', 'ha', null, null, :sup) is not null)::text$$, 'true');
select test.v('… code proposé, numéro normalisé, mot de passe provisoire', 'sup',
  $$select code_agent || '/' || telephone || '/' || nom_complet || '/' || langue || '/' || actif || '/' || mot_de_passe_provisoire from public.profiles where telephone = '+22790112233'$$,
  'C03/+22790112233/Moussa Garba/ha/true/true');
select test.v('… connexion par téléphone, sans e-mail', 'postgres', $$
  select u.phone || '/' || coalesce(u.email, 'aucun') || '/' || (u.phone_confirmed_at is not null)
    || '/' || (select string_agg(i.provider, ',') from auth.identities i where i.user_id = u.id)
    || '/' || (u.encrypted_password = extensions.crypt('provisoire1', u.encrypted_password))
  from auth.users u where u.phone = '22790112233'$$, '22790112233/aucun/true/phone/true');
select test.v('… stock embarqué créé', 'postgres', $$select count(*) from public.emplacements where type = 'agent'$$, '3');
select test.v('Superviseur : ne crée pas de superviseur', 'sup',
  $$select public.creer_compte('superviseur', 'Test Test', 'provisoire1', 'x@test.ne')$$, 'ERREUR 42501');
select test.v('Numéro déjà utilisé : refusé', 'sup',
  $$select public.creer_compte('commercial', 'Autre Nom', 'provisoire1', null, '+227 90112233')$$, 'ERREUR P0001');
select test.v('Code agent déjà utilisé : refusé', 'sup',
  $$select public.creer_compte('commercial', 'Autre Nom', 'provisoire1', null, '90112234', 'fr', 'c01')$$, 'ERREUR P0001');
select test.v('Mot de passe trop court : refusé', 'sup',
  $$select public.creer_compte('commercial', 'Autre Nom', 'court', null, '90112234')$$, 'ERREUR P0001');
select test.v('Admin : crée un superviseur', 'admin',
  $$select (public.creer_compte('superviseur', 'Hadiza Maman', 'provisoire1', ' Hadiza@Test.NE ', '96 00 00 02') is not null)::text$$, 'true');
select test.v('… connexion par e-mail, sans téléphone', 'postgres', $$
  select u.email || '/' || coalesce(u.phone, 'aucun') || '/' || p.role || '/' || p.email || '/' || p.telephone
    || '/' || (select string_agg(i.provider, ',') from auth.identities i where i.user_id = u.id)
  from auth.users u join public.profiles p on p.id = u.id where u.email = 'hadiza@test.ne'$$,
  'hadiza@test.ne/aucun/superviseur/hadiza@test.ne/+22796000002/email');
select test.v('E-mail déjà utilisé : refusé', 'admin',
  $$select public.creer_compte('superviseur', 'Autre Nom', 'provisoire1', 'HADIZA@test.ne')$$, 'ERREUR P0001');
select test.v('Superviseur : modifie un commercial', 'sup',
  $$select public.modifier_compte((select id from public.profiles where code_agent = 'C03'), 'Moussa Garba', null, '90112299', 'fr', 'C03', null, :sup)::text || 'fait'$$, 'fait');
select test.v('… le numéro de connexion suit', 'postgres',
  $$select p.telephone || '/' || u.phone from public.profiles p join auth.users u on u.id = p.id where p.code_agent = 'C03'$$, '+22790112299/22790112299');
select test.v('Superviseur : ne change pas un rôle', 'sup',
  $$select public.modifier_compte((select id from public.profiles where code_agent = 'C03'), 'Moussa Garba', 'm@test.ne', '90112299', 'fr', 'C03', null, null, 'superviseur')$$, 'ERREUR 42501');
select test.v('Superviseur : ne touche pas un compte du siège', 'sup',
  $$select public.reinitialiser_mot_de_passe(:admin, 'nouveau123')$$, 'ERREUR 42501');
select test.v('Changement de mot de passe : il n''est plus provisoire', 'postgres', $$
  with x as (update auth.users set encrypted_password = extensions.crypt('monsecret1', extensions.gen_salt('bf', 4)) where phone = '22790112299' returning id)
  select count(*) from x$$, '1');
select test.v('… vérification', 'postgres',
  $$select mot_de_passe_provisoire::text from public.profiles where code_agent = 'C03'$$, 'false');
select test.v('Superviseur : réinitialise le mot de passe d''un commercial', 'sup',
  $$select public.reinitialiser_mot_de_passe((select id from public.profiles where code_agent = 'C03'), 'provisoire2')::text || 'fait'$$, 'fait');
select test.v('… de nouveau provisoire', 'postgres', $$
  select p.mot_de_passe_provisoire || '/' || (u.encrypted_password = extensions.crypt('provisoire2', u.encrypted_password))
  from public.profiles p join auth.users u on u.id = p.id where p.code_agent = 'C03'$$, 'true/true');
select test.v('Admin : pas d''identifiant changé à la main', 'admin',
  $$update public.profiles set email = 'x@test' where id = :sup$$, 'ERREUR 42501');
select test.v('Admin : ne se désactive pas lui-même', 'admin',
  $$select public.activer_compte(:admin, false)$$, 'ERREUR P0001');
select test.v('Dernier administrateur : protégé', 'postgres',
  $$update public.profiles set actif = false where id = :admin$$, 'ERREUR P0001');
select test.v('Superviseur : désactive un commercial', 'sup',
  $$select public.activer_compte((select id from public.profiles where code_agent = 'C03'), false)::text || 'fait'$$, 'fait');
select test.v('Superviseur : pas de corbeille', 'sup',
  $$select public.archiver_compte((select id from public.profiles where code_agent = 'C03'), true)$$, 'ERREUR 42501');
select test.v('Admin : met le compte à la corbeille', 'admin',
  $$select public.archiver_compte((select id from public.profiles where code_agent = 'C03'), true)::text || 'fait'$$, 'fait');
select test.v('Superviseur : ne touche plus un compte en corbeille', 'sup',
  $$select public.activer_compte((select id from public.profiles where code_agent = 'C03'), true)$$, 'ERREUR 42501');
select test.v('Code agent jamais réutilisé', 'sup', $$select public.prochain_code_agent()$$, 'C04');
select test.v('Admin : restaure le compte (il reste désactivé)', 'admin',
  $$select public.archiver_compte((select id from public.profiles where code_agent = 'C03'), false)::text || 'fait'$$, 'fait');
select test.v('… vérification', 'postgres',
  $$select (deleted_at is null) || '/' || actif from public.profiles where code_agent = 'C03'$$, 'true/false');
select test.v('Session ouverte sur ce compte', 'postgres', $$
  with x as (insert into auth.sessions (user_id) select id from public.profiles where code_agent = 'C03' returning 1) select count(*) from x$$, '1');
select test.v('Admin : change un rôle (commercial → superviseur)', 'admin',
  $$select public.modifier_compte((select id from public.profiles where code_agent = 'C03'), 'Moussa Garba', 'Moussa@test.ne', '90112299', 'fr', null, null, null, 'superviseur')::text || 'fait'$$, 'fait');
select test.v('… connexion par e-mail, code agent gardé, session fermée', 'postgres', $$
  select u.email || '/' || coalesce(u.phone, 'aucun') || '/' || p.role || '/' || p.code_agent
    || '/' || (select string_agg(i.provider, ',') from auth.identities i where i.user_id = u.id)
    || '/' || (select count(*) from auth.sessions s where s.user_id = u.id)
  from auth.users u join public.profiles p on p.id = u.id where p.code_agent = 'C03'$$, 'moussa@test.ne/aucun/superviseur/C03/email/0');
select test.v('Admin : ne change pas son propre rôle', 'admin',
  $$select public.modifier_compte(:admin, 'Admin', 'admin@test', null, 'fr', null, null, null, 'superviseur')$$, 'ERREUR P0001');
select test.v('Compte revendeur : pas encore disponible', 'admin',
  $$select public.creer_compte('revendeur', 'Test Test', 'provisoire1', 'r@test.ne')$$, 'ERREUR P0001');
select test.v('Numéro de téléphone invalide : refusé', 'sup',
  $$select public.creer_compte('commercial', 'Autre Nom', 'provisoire1', null, '123')$$, 'ERREUR P0001');
select test.v('Superviseur : fixe les objectifs du mois', 'sup', $$
  with x as (insert into public.objectifs_commerciaux (commercial_id, mois, chiffre_affaires, visites, nouveaux_revendeurs)
    values (:c1, date_trunc('month', public.aujourdhui()::timestamp)::date, 1000000, 60, 5) returning fixe_par)
  select (fixe_par = :sup)::text from x$$, 'true');
select test.v('Commercial : voit ses objectifs, ne les fixe pas', 'c1',
  $$with x as (update public.objectifs_commerciaux set visites = 1 returning 1) select (select count(*) from public.objectifs_commerciaux) || '/' || (select count(*) from x)$$, '1/0');
select test.v('L''autre commercial : ne voit pas ces objectifs', 'c2', $$select count(*) from public.objectifs_commerciaux$$, '0');
select test.v('Synthèse : chiffres du commercial', 'sup', $$
  select ca_mois::int || '/' || commandes_mois || '/' || visites_mois || '/' || encaissements_mois::int || '/' || objectif_ca::int
    || '/' || nb_revendeurs || '/' || stock_embarque::int || '/' || journee_en_cours
  from public.commerciaux_synthese where id = :c1$$, '15000/1/1/10000/1000000/2/25/true');
select test.v('Synthèse : un commercial ne voit que sa ligne', 'c2', $$select count(*) from public.commerciaux_synthese$$, '1');
select test.v('Synthèse : fermée sans connexion', 'anon', $$select count(*) from public.commerciaux_synthese$$, 'ERREUR 42501');
select test.v('Objectifs : un seul par commercial et par mois', 'sup', $$
  insert into public.objectifs_commerciaux (commercial_id, mois) values (:c1, date_trunc('month', public.aujourdhui()::timestamp)::date)$$, 'ERREUR 23505');
select test.v('Objectifs : le mois commence le 1er', 'sup',
  $$insert into public.objectifs_commerciaux (commercial_id, mois) values (:c2, '2026-12-15')$$, 'ERREUR 23514');
select test.v('Commercial : encaisse 2 000 en espèces', 'c1', $$
  with x as (insert into public.paiements (revendeur_id, montant, mode_code, encaisse_par) values (:rv1, 2000, 'especes', :c1) returning 1) select count(*) from x$$, '1');
select test.v('Synthèse : espèces à reverser et créances du portefeuille', 'sup', $$
  select especes_a_reverser::int || '/' || encaissements_mois::int || '/' || creances_portefeuille::int || '/' || nouveaux_revendeurs_mois
  from public.commerciaux_synthese where id = :c1$$, '2000/12000/8000/1');
select test.v('Synthèse : la corbeille ne compte que les commerciaux', 'sup', $$select count(*) from public.commerciaux_synthese$$, '2');
select test.v('Superviseur : réattribue un revendeur', 'sup',
  $$with x as (update public.revendeurs set commercial_id = :c2 where id = :rv3 returning 1) select count(*) from x$$, '1');

-- ----------------------------------------- suivi du terrain (module 3)
select test.v('Visite : la distance est mesurée par la base, pas par le téléphone', 'c1', $$
  with x as (insert into public.visites (id, revendeur_id, agent_id, latitude, longitude, distance_pdv_m)
    values (:vis1, :rv1, :c1, 13.53, 2.11, 5) returning distance_pdv_m, passage_confirme, raison_non_confirme)
  select distance_pdv_m || '/' || passage_confirme || '/' || raison_non_confirme from x$$, '1112/false/trop_loin');
select test.v('Passage non confirmé : alerte pour le siège', 'sup',
  $$select count(*) || '/' || max(gravite::text) from public.alertes where type = 'passage_non_confirme' and visite_id = :vis1$$, '1/attention');
select test.v('Fausse position : passage non confirmé', 'c1', $$
  with x as (insert into public.visites (id, revendeur_id, agent_id, latitude, longitude, position_fictive)
    values (:vis2, :rv1, :c1, 13.52, 2.11, true) returning raison_non_confirme) select raison_non_confirme::text from x$$, 'fausse_position');
select test.v('… alerte critique', 'sup', $$select gravite::text from public.alertes where visite_id = :vis2$$, 'critique');
select test.v('Visite sans GPS : passage non confirmé', 'c1', $$
  with x as (insert into public.visites (id, revendeur_id, agent_id) values (:vis3, :rv1, :c1) returning raison_non_confirme)
  select raison_non_confirme::text from x$$, 'sans_gps');
select test.v('Visite : la position ne se corrige pas', 'c1',
  $$update public.visites set latitude = 13.52 where id = :vis1$$, 'ERREUR 42501');
select test.v('Visite : l''heure d''arrivée ne se corrige pas, même par le siège', 'sup',
  $$update public.visites set arrivee_le = now() - interval '1 hour' where id = :vis1$$, 'ERREUR 42501');
select test.v('Visite : le commercial ne la retire pas', 'c1',
  $$update public.visites set deleted_at = now() where id = :vis1$$, 'ERREUR 42501');
select test.v('Visite : pas de fin sans résultat', 'c1',
  $$update public.visites set depart_le = now() where id = :vis1$$, 'ERREUR 23514');
select test.v('Passage non confirmé : pas de fin sans photo ni motif', 'c1',
  $$update public.visites set depart_le = now(), motif_sans_resultat = 'gerant_absent' where id = :vis1$$, 'ERREUR 23514');
select test.v('Passage non confirmé : fin avec photo, motif et résultat', 'c1', $$
  with x as (update public.visites set depart_le = now(), motif_sans_resultat = 'gerant_absent', justification = 'Route barrée',
    photo_url = 'visites/x.jpg' where id = :vis1 returning 1) select count(*) from x$$, '1');
select test.v('Visite terminée : figée', 'c1',
  $$update public.visites set motif_sans_resultat = 'refus' where id = :vis1$$, 'ERREUR 42501');
select test.v('… sauf les notes', 'c1',
  $$with x as (update public.visites set notes = 'Repasser lundi' where id = :vis1 returning 1) select count(*) from x$$, '1');
select test.v('Visite : l''heure de départ ne se corrige pas', 'c1',
  $$update public.visites set depart_le = now() + interval '1 hour' where id = :vis1$$, 'ERREUR 42501');
select test.v('Relevé de stock pendant la visite', 'c1', $$
  with v as (select id from public.visites where agent_id = :c1 and passage_confirme and depart_le is null),
       r as (insert into public.releves_stock (revendeur_id, agent_id, visite_id) select :rv1, :c1, id from v returning 1)
  select count(*) from r$$, '1');
select test.v('… compte comme résultat : la visite se termine', 'c1', $$
  with x as (update public.visites set depart_le = now() where agent_id = :c1 and passage_confirme and depart_le is null returning 1)
  select count(*) from x$$, '1');
select test.v('Visite : impossible sans journée démarrée', 'c2',
  $$insert into public.visites (revendeur_id, agent_id, latitude, longitude) values (:rv2, :c2, 13.80, 8.99)$$, 'ERREUR 23514');
select test.v('Position : refusée en dehors de la journée de travail', 'c2',
  $$insert into public.positions_gps (agent_id, evenement, latitude, longitude) values (:c2, 'intervalle', 13.80, 8.99)$$, 'ERREUR 23514');
select test.v('Journée : le début ne se corrige pas', 'c1',
  $$update public.journees_agent set debut_le = now() - interval '5 hours' where agent_id = :c1$$, 'ERREUR 42501');
select test.v('Journée : fin de journée', 'c1', $$
  with x as (update public.journees_agent set fin_le = now(), fin_latitude = 13.51, fin_longitude = 2.12 where agent_id = :c1 returning 1)
  select count(*) from x$$, '1');
select test.v('… la fin ne se corrige pas', 'c1',
  $$update public.journees_agent set fin_le = now() + interval '2 hours' where agent_id = :c1$$, 'ERREUR 42501');
select test.v('Commercial : pose la position d''un point de vente qui n''en a pas', 'c2',
  $$with x as (update public.revendeurs set latitude = 13.50, longitude = 2.10 where id = :rv3 returning 1) select count(*) from x$$, '1');
select test.v('… mais ne la déplace pas', 'c2',
  $$update public.revendeurs set latitude = 13.60 where id = :rv3$$, 'ERREUR 42501');
select test.v('Le siège déplace la position d''un point de vente', 'sup',
  $$with x as (update public.revendeurs set latitude = 13.51 where id = :rv3 returning 1) select count(*) from x$$, '1');
select test.v('Fil d''activité : la journée dans l''ordre', 'sup', $$
  select string_agg(type, ',' order by moment) from public.fil_activite
  where agent_id = :c1 and type in ('debut_journee', 'arrivee', 'releve_stock', 'fin_journee')
    and (type <> 'releve_stock' or visite_id is not null)$$,
  'debut_journee,arrivee,arrivee,arrivee,arrivee,releve_stock,fin_journee');
select test.v('Fil d''activité : un commercial ne voit pas les journées des autres', 'c2',
  $$select count(*) from public.fil_activite where agent_id = :c1 and type in ('debut_journee', 'fin_journee')$$, '0');
select test.v('Bilan de journée', 'sup', $$
  select nb_visites || '/' || visites_confirmees || '/' || visites_non_confirmees || '/' || visites_sans_resultat
    || '/' || (motifs_sans_resultat ->> 'gerant_absent') || '/' || nb_positions || '/' || km_parcourus
  from public.bilans_journees where agent_id = :c1$$, '4/1/3/1/1/2/1.6');
select test.v('Visites : résultat de chacune', 'c1', $$
  select string_agg(coalesce(motif_sans_resultat::text, case when releve_stock then 'releve' end, 'en_cours'), ',' order by arrivee_le)
  from public.visites_detail where agent_id = :c1$$, 'releve,gerant_absent,en_cours,en_cours');
select test.v('Carte : un commercial voit les mêmes points de vente que dans sa liste', 'c1',
  $$select ((select count(*) from public.carte_revendeurs) = (select count(*) from public.revendeurs))::text$$, 'true');
select test.v('Carte : le siège voit tous les points de vente', 'sup',
  $$select count(*) || '/' || max(etat) filter (where id = :rv3) from public.carte_revendeurs$$, '3/normal');

-- ------------------------------------------------- revendeurs (module 4)
select test.v('Revendeurs : chacun reçoit un code R00001…', 'sup',
  $$select (count(*) = count(*) filter (where code ~ '^R[0-9]{5}$'))::text from public.revendeurs$$, 'true');
select test.v('Revendeurs : téléphone au format international', 'sup',
  $$select telephone from public.revendeurs where id = :rv2$$, '+22791000000');
select test.v('Revendeurs : numéro invalide refusé', 'sup',
  $$insert into public.revendeurs (nom, telephone) values ('Y', '12')$$, 'ERREUR P0001');
select test.v('Doublon de téléphone : signalé, même hors portefeuille', 'c2',
  $$select count(*) || '/' || max(nom) from public.revendeurs_meme_telephone('90 00 00 01')$$, '1/Boutique Alhéri');
select test.v('Doublon : la fiche en cours ne compte pas', 'sup',
  $$select count(*) from public.revendeurs_meme_telephone('90000001', :rv1)$$, '0');
select test.v('Doublon : fermé sans connexion', 'anon',
  $$select count(*) from public.revendeurs_meme_telephone('90000001')$$, 'ERREUR 42501');
select test.v('Commercial : ne change pas le code d''un revendeur', 'c1',
  $$with x as (update public.revendeurs set code = 'X1' where id = :rv1 returning code) select (code <> 'X1')::text from x$$, 'true');
select test.v('Superviseur : pas de corbeille', 'sup',
  $$update public.revendeurs set deleted_at = now() where id = :rv2$$, 'ERREUR 42501');
select test.v('Administrateur : met à la corbeille', 'admin',
  $$with x as (update public.revendeurs set deleted_at = now() where id = :rv2 returning 1) select count(*) from x$$, '1');
select test.v('… et restaure', 'admin',
  $$with x as (update public.revendeurs set deleted_at = null where id = :rv2 returning 1) select count(*) from x$$, '1');
select test.v('Synthèse revendeurs : un commercial ne voit que ce qu''il voit déjà', 'c1',
  $$select ((select count(*) from public.revendeurs_synthese) = (select count(*) from public.revendeurs))::text$$, 'true');
select test.v('Synthèse revendeurs : crédit disponible = plafond - encours', 'sup', $$
  select (count(*) = count(*) filter (where credit_disponible = greatest(plafond_credit - encours, 0)))::text
  from public.revendeurs_synthese$$, 'true');

-- ------------------------------------------- catalogue et prix (module 5)
-- Produit de test : NPK à 1 000 FCFA (prix de base), coût 600.
-- rv1 : premium, Niamey I · rv2 : actif, Mirriah (Zinder) · rv3 : nouveau, sans zone.
select test.v('Superviseur : paliers de prix', 'sup', $$
  with x as (insert into public.prix_paliers (produit_id, niveau, quantite_min, prix_unitaire, date_debut) values
    (:prod, null, 10, 900, public.aujourdhui() - 1),
    (:prod, 'premium', 1, 950, public.aujourdhui() - 1),
    (:prod, null, 1, 500, public.aujourdhui() + 1)
    returning 1) select count(*) from x$$, '3');
select test.v('Superviseur : promotions', 'sup', $$
  with x as (insert into public.promotions (nom, type, valeur, produit_id, categorie_id, niveau, zone_id, quantite_min, quantite_offerte, date_debut, date_fin) values
    ('Engrais -10 % à Niamey', 'remise_pourcentage', 10, null, :cat, null,
     (select id from public.zones where nom = 'Niamey' and niveau = 'region'), 1, 0, public.aujourdhui() - 1, public.aujourdhui() + 30),
    ('5 achetés, 1 offert', 'gratuite', 0, :prod, null, null, null, 5, 1, public.aujourdhui() - 1, public.aujourdhui() + 30),
    ('Prix spécial niveau actif', 'prix_special', 800, :prod, null, 'actif', null, 1, 0, public.aujourdhui(), public.aujourdhui() + 30)
    returning 1) select count(*) from x$$, '3');
select test.v('Prix : sans palier ni promotion, le prix de base', 'sup',
  $$select prix_unitaire::int || '/' || remise::int || '/' || quantite_gratuite::int || '/' || montant::int from public.tarif(:prod, :rv3, 4)$$, '1000/0/0/4000');
select test.v('Prix : gratuité dès 5 achetés', 'sup',
  $$select quantite_gratuite::int || '/' || montant::int from public.tarif(:prod, :rv3, 5)$$, '1/5000');
select test.v('Prix : palier du niveau premium + remise de la région (le palier futur ne compte pas)', 'sup',
  $$select prix_unitaire::int || '/' || remise::int || '/' || quantite_gratuite::int || '/' || montant::int || '/' || promotion_nom from public.tarif(:prod, :rv1, 4)$$,
  '950/380/0/3420/Engrais -10 % à Niamey');
select test.v('Prix : palier de quantité + la promotion la plus avantageuse (gratuité)', 'sup',
  $$select prix_unitaire::int || '/' || remise::int || '/' || quantite_gratuite::int || '/' || montant::int from public.tarif(:prod, :rv1, 20)$$, '900/0/4/18000');
select test.v('Prix : prix spécial réservé au niveau actif, hors de Niamey', 'sup',
  $$select prix_unitaire::int || '/' || remise::int || '/' || montant::int from public.tarif(:prod, :rv2, 3)$$, '1000/600/2400');
select test.v('Prix : le commercial obtient le même prix pour son revendeur', 'c1',
  $$select montant::int from public.tarif(:prod, :rv1, 4)$$, '3420');
select test.v('Prix : rien pour un compte sans accès', 'nouveau',
  $$select count(*) from public.tarif(:prod, :rv1, 3)$$, '0');
select test.v('Prix : fermé sans connexion', 'anon',
  $$select count(*) from public.tarif(:prod, :rv1, 3)$$, 'ERREUR 42501');
select test.v('Prix : quantité nulle refusée', 'sup',
  $$select count(*) from public.tarif(:prod, :rv1, 0)$$, 'ERREUR 22023');
select test.v('Promotion : le siège l''arrête', 'sup',
  $$with x as (update public.promotions set actif = false where nom = 'Engrais -10 % à Niamey' returning 1) select count(*) from x$$, '1');
select test.v('… elle ne s''applique plus', 'sup',
  $$select montant::int from public.tarif(:prod, :rv1, 4)$$, '3800');
select test.v('Promotion : un produit ou une catégorie, obligatoire', 'sup', $$
  insert into public.promotions (nom, type, valeur, date_debut, date_fin) values ('Sans cible', 'remise_montant', 100, public.aujourdhui(), public.aujourdhui())$$, 'ERREUR 23514');
select test.v('Promotion : interdite au commercial', 'c1', $$
  insert into public.promotions (nom, type, valeur, produit_id, date_debut, date_fin) values ('X', 'remise_montant', 100, :prod, public.aujourdhui(), public.aujourdhui())$$, 'ERREUR 42501');
select test.v('Catalogue : marge visible du siège', 'sup',
  $$select cout_actuel::int || '/' || marge::int || '/' || marge_pct || '/' || nb_paliers from public.produits_catalogue where id = :prod$$, '600/400/40.0/3');
select test.v('Catalogue : marge invisible du commercial', 'c1',
  $$select coalesce(marge::text, 'vide') from public.produits_catalogue where id = :prod$$, 'vide');
select test.v('Produit : code mis en majuscules', 'sup', $$
  with x as (insert into public.produits (code, nom, prix_base) values ('  uree-50 ', 'Urée 46 %', 900) returning code) select code from x$$, 'UREE-50');
select test.v('Produit : pas de corbeille pour le superviseur', 'sup',
  $$update public.produits set deleted_at = now() where code = 'UREE-50'$$, 'ERREUR 42501');
select test.v('Produit : corbeille par l''administrateur', 'admin',
  $$with x as (update public.produits set deleted_at = now() where code = 'UREE-50' returning 1) select count(*) from x$$, '1');

-- ---------------------------------------------------------- commandes (module 6)
-- Les commandes de ce bloc sont repérées par leurs notes (bureau-1, devis-1…).
select test.v('Commande au bureau : enregistrée en une fois', 'sup', $$
  select (public.enregistrer_commande(null,
    jsonb_build_object('revendeur_id', :rv1, 'agent_id', :c1, 'type', 'prevente', 'statut', 'confirmee', 'notes', 'bureau-1'),
    jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 4), jsonb_build_object('produit_id', :prod, 'quantite', 2))) is not null)::text$$, 'true');
select test.v('… numéro donné par la base, prix du tarif (palier premium 950)', 'sup',
  $$select (numero ~ '^S-[0-9]{4}-[0-9]{5}$') || '/' || montant_total::int || '/' || nb_lignes from public.commandes_liste where notes = 'bureau-1'$$, 'true/5700/2');
select test.v('Commande : au moins un produit', 'sup',
  $$select public.enregistrer_commande(null, jsonb_build_object('revendeur_id', :rv1), '[]'::jsonb)$$, 'ERREUR 23514');
select test.v('Prix d''une ligne : écrire un autre prix ne change rien', 'sup', $$
  with x as (update public.commande_lignes set prix_unitaire = 1, remise = 0
    where commande_id = (select id from public.commandes where notes = 'bureau-1') returning prix_unitaire)
  select min(prix_unitaire)::int from x$$, '950');
select test.v('Commande : pas de produit retiré de la vente', 'sup', $$
  select public.enregistrer_commande(null, jsonb_build_object('revendeur_id', :rv1),
    jsonb_build_array(jsonb_build_object('produit_id', (select id from public.produits where code = 'UREE-50'), 'quantite', 1)))$$, 'ERREUR 23514');
select test.v('Devis : enregistré sans engagement', 'sup', $$
  select (public.enregistrer_commande(null, jsonb_build_object('revendeur_id', :rv1, 'statut', 'devis', 'notes', 'devis-1'),
    jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 1))) is not null)::text$$, 'true');
select test.v('Devis : ne passe pas directement en préparation', 'sup',
  $$update public.commandes set statut = 'en_preparation' where notes = 'devis-1'$$, 'ERREUR 23514');
select test.v('Devis : transformé en commande', 'sup',
  $$select public.confirmer_devis((select id from public.commandes where notes = 'devis-1'))$$, '');
select test.v('… confirmée, prix du jour', 'sup',
  $$select statut || '/' || montant_total::int from public.commandes_liste where notes = 'devis-1'$$, 'confirmee/950');
select test.v('Commande : passe en préparation', 'sup', $$
  with x as (update public.commandes set statut = 'en_preparation' where notes = 'bureau-1' returning statut) select statut::text from x$$, 'en_preparation');
select test.v('Commande : « livrée » jamais à la main, même au bureau', 'sup',
  $$update public.commandes set statut = 'livree' where notes = 'bureau-1'$$, 'ERREUR 42501');
select test.v('Annulation : motif obligatoire', 'sup',
  $$update public.commandes set statut = 'annulee' where notes = 'devis-1'$$, 'ERREUR 23514');
select test.v('Annulation : avec motif, datée', 'sup', $$
  with x as (update public.commandes set statut = 'annulee', motif_annulation = 'Le revendeur a changé d''avis'
    where notes = 'devis-1' returning annulee_le is not null as datee) select datee::text from x$$, 'true');
select test.v('Commande : le revendeur ne change pas', 'sup',
  $$update public.commandes set revendeur_id = :rv2 where notes = 'bureau-1'$$, 'ERREUR 23514');
select test.v('Revendeur suspendu : aucune nouvelle commande', 'sup', $$
  update public.revendeurs set statut = 'suspendu' where id = :rv2;
  select public.enregistrer_commande(null, jsonb_build_object('revendeur_id', :rv2), jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 1)))$$, 'ERREUR 23514');
select test.v('Crédit dépassé : la vente est conservée', 'sup', $$
  update public.revendeurs set statut = 'actif' where id = :rv2;
  select (public.enregistrer_commande(null, jsonb_build_object('revendeur_id', :rv2, 'notes', 'credit-1'),
    jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 200))) is not null)::text$$, 'true');
select test.v('… et le siège reçoit une alerte', 'sup',
  $$select count(*) from public.alertes where type = 'plafond_depasse' and revendeur_id = :rv2$$, '1');
select test.v('Commandes : un commercial ne voit que les siennes et celles de ses revendeurs', 'c1',
  $$select ((select count(*) from public.commandes_liste) = (select count(*) from public.commandes where deleted_at is null))::text$$, 'true');

-- ------------------------------------------------ alertes, journal, etc.
select test.v('Alertes : créées par le système uniquement', 'sup',
  $$insert into public.alertes (type, titre) values ('stock_bas', 'x')$$, 'ERREUR 42501');
select test.v('Journal : visible de l''admin', 'admin', $$select (count(*) > 20)::text from public.journal_activite$$, 'true');
select test.v('Journal : qui a rejeté le paiement ?', 'admin', $$
  select count(*) from public.journal_activite
  where table_nom = 'paiements' and action = 'UPDATE' and utilisateur_id = :sup and apres ->> 'statut' = 'rejete'$$, '1');
select test.v('Journal : invisible du superviseur et des commerciaux', 'sup', $$select count(*) from public.journal_activite$$, '0');
select test.v('Journal : non modifiable, même par l''admin', 'admin', $$delete from public.journal_activite$$, 'ERREUR 42501');
select test.v('Suppression définitive : refusée au commercial et au superviseur', 'sup',
  $$with x as (delete from public.revendeurs where id = :rv3 returning 1) select count(*) from x$$, '0');
select test.v('Suppression définitive : admin', 'admin',
  $$with x as (delete from public.revendeurs where id = :rv3 returning 1) select count(*) from x$$, '1');
select test.v('Compte désactivé : accès coupé aussitôt', 'admin',
  $$with x as (update public.profiles set actif = false where id = :c2 returning 1) select count(*) from x$$, '1');
select test.v('… vérification', 'c2',
  $$select (select count(*) from public.revendeurs) + (select count(*) from public.commandes) + (select count(*) from public.zones)$$, '0');

-- ------------------------------------------------------ module 7 : stock
select test.v('Stock : une réception ne part pas d''un entrepôt', 'sup',
  $$select public.enregistrer_mouvement('reception', :prod, 5, :ent, :c1)$$, 'ERREUR 23514');
select test.v('Stock : un entrepôt ne sort pas plus qu''il n''a (60)', 'sup',
  $$select public.enregistrer_mouvement('chargement', :prod, 61, :ent, :c1)$$, 'ERREUR 23514');
select test.v('Stock : perte sans motif refusée', 'sup',
  $$select public.enregistrer_mouvement('perte', :prod, 1, :ent, null)$$, 'ERREUR 23514');
select test.v('Stock : le commercial ne déclare pas de péremption', 'c1',
  $$select public.enregistrer_mouvement('peremption', :prod, 1, :c1, null)$$, 'ERREUR 42501');
select test.v('Stock : produit suivi par lot, seuil 10', 'sup', $$
  with x as (insert into public.produits (id, code, nom, categorie_id, unite, prix_base, seuil_stock_bas, suivi_par_lot)
    values (:prod2, 'HERBI-1', 'Herbicide', :cat, 'bidon', 4500, 10, true) returning 1) select count(*) from x$$, '1');
select test.v('Réception sans numéro de lot : refusée', 'sup',
  $$select public.enregistrer_mouvement('reception', :prod2, 5, null, :ent)$$, 'ERREUR 23514');
select test.v('Réception du lot L-PROCHE (périme dans 10 jours)', 'sup', $$
  select public.enregistrer_mouvement('reception', :prod2, 5, null, :ent, null,
    jsonb_build_object('numero_lot', 'L-PROCHE', 'date_peremption', (public.aujourdhui() + 10)::text)) is not null$$, 'true');
select test.v('Réception du lot L-LOIN (périme dans 200 jours)', 'sup', $$
  select public.enregistrer_mouvement('reception', :prod2, 20, null, :ent, null,
    jsonb_build_object('numero_lot', 'L-LOIN', 'date_peremption', (public.aujourdhui() + 200)::text)) is not null$$, 'true');
select test.v('Alerte : péremption proche du lot L-PROCHE', 'sup',
  $$select string_agg(titre, ',') from public.alertes where type = 'peremption_proche' and statut <> 'resolue'$$,
  'Péremption proche : Herbicide (lot L-PROCHE)');
select test.v('Chargement de 12 sans préciser le lot', 'sup',
  $$select public.enregistrer_mouvement('chargement', :prod2, 12, :ent, :c1) is not null$$, 'true');
select test.v('… le lot qui périme le premier sort d''abord : 5 + 7', 'c1', $$
  select string_agg(l.numero_lot || '=' || s.quantite::int, ',' order by l.numero_lot)
  from public.stock_actuel s join public.lots l on l.id = s.lot_id where s.produit_id = :prod2$$, 'L-LOIN=7,L-PROCHE=5');
select test.v('Chargement de 5 : il reste 8 à l''entrepôt, sous le seuil', 'sup',
  $$select public.enregistrer_mouvement('chargement', :prod2, 5, :ent, :c1) is not null$$, 'true');
select test.v('… alerte « stock bas »', 'sup',
  $$select count(*) from public.alertes where type = 'stock_bas' and produit_id = :prod2 and emplacement_id = :ent and statut = 'ouverte'$$, '1');
select test.v('Chargement des 8 derniers', 'sup',
  $$select public.enregistrer_mouvement('chargement', :prod2, 8, :ent, :c1) is not null$$, 'true');
select test.v('… rupture, et le stock bas est résolu', 'sup', $$
  select string_agg(distinct type::text || '/' || statut::text, ',')
  from public.alertes where produit_id = :prod2 and emplacement_id = :ent$$, 'rupture/ouverte,stock_bas/resolue');
select test.v('Commercial : livre 30 alors qu''il en a 25 (accepté, vente hors ligne)', 'c1',
  $$select public.enregistrer_mouvement('livraison', :prod2, 30, :c1, :rv1) is not null$$, 'true');
select test.v('… un mouvement par lot, le reste sans lot', 'sup', $$
  select string_agg(coalesce(l.numero_lot, 'sans lot') || '=' || m.quantite::int, ',' order by coalesce(l.numero_lot, 'sans lot'))
  from public.mouvements_stock m left join public.lots l on l.id = m.lot_id
  where m.produit_id = :prod2 and m.type = 'livraison'$$, 'L-LOIN=20,L-PROCHE=5,sans lot=5');
select test.v('… alerte « stock embarqué négatif »', 'sup',
  $$select count(*) from public.alertes where type = 'stock_embarque_negatif' and emplacement_id = :c1 and statut = 'ouverte'$$, '1');
select test.v('… le lot L-PROCHE est chez le revendeur : alerte de péremption résolue', 'sup',
  $$select statut::text from public.alertes where type = 'peremption_proche'$$, 'resolue');
select test.v('Commercial : reprend 5 bidons au revendeur', 'c1',
  $$select public.enregistrer_mouvement('retour', :prod2, 5, :rv1, :c1) is not null$$, 'true');
select test.v('… stock embarqué à zéro : alerte résolue', 'sup',
  $$select statut::text from public.alertes where type = 'stock_embarque_negatif' and emplacement_id = :c1$$, 'resolue');
select test.v('Chez le revendeur : 25 estimés (30 livrés − 5 repris)', 'sup',
  $$select quantite_estimee::int from public.stock_revendeurs_detail where revendeur_id = :rv1 and produit_id = :prod2$$, '25');
select test.v('Inventaire : pas pour le commercial', 'c1',
  $$select public.enregistrer_inventaire(:ent, jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 58)), 'Comptage')$$, 'ERREUR 42501');
select test.v('Inventaire : un écart sans motif est refusé', 'sup',
  $$select public.enregistrer_inventaire(:ent, jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 58)), '')$$, 'ERREUR 23514');
select test.v('Inventaire : 58 comptés pour 60 → un ajustement', 'sup',
  $$select public.enregistrer_inventaire(:ent, jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 58)), '2 sacs abîmés')$$, '1');
select test.v('… le stock de l''entrepôt est de 58', 'sup',
  $$select quantite::int from public.stock_emplacements where emplacement_id = :ent and produit_id = :prod$$, '58');
select test.v('Réception d''un lot déjà périmé', 'sup', $$
  select public.enregistrer_mouvement('reception', :prod2, 3, null, :ent, null,
    jsonb_build_object('numero_lot', 'L-PERIME', 'date_peremption', (public.aujourdhui() - 1)::text)) is not null$$, 'true');
select test.v('… alerte critique', 'sup',
  $$select gravite::text from public.alertes where type = 'peremption_proche' and statut = 'ouverte'$$, 'critique');
select test.v('Lot périmé : il ne part pas avec un chargement sans lot', 'sup',
  $$select public.enregistrer_mouvement('chargement', :prod2, 1, :ent, :c1)$$, 'ERREUR 23514');
select test.v('Sortir un lot : réservé au siège', 'c1',
  $$select public.sortir_lot((select id from public.lots where numero_lot = 'L-PERIME'))$$, 'ERREUR 42501');
select test.v('Sortir le lot périmé : un mouvement de péremption', 'sup',
  $$select public.sortir_lot((select id from public.lots where numero_lot = 'L-PERIME'))$$, '1');
select test.v('… plus d''alerte de péremption ouverte, lot épuisé', 'sup', $$
  select (select count(*) from public.alertes where type = 'peremption_proche' and statut <> 'resolue')
    || '/' || (select etat from public.lots_stock where numero_lot = 'L-PERIME')$$, '0/epuise');
select test.v('Entrepôt qui contient du stock : pas de désactivation', 'sup',
  $$update public.entrepots set actif = false where id = :ent$$, 'ERREUR 23514');
select test.v('Entrepôt vide : désactivation possible', 'sup', $$
  with a as (insert into public.entrepots (id, nom, actif) values (:ent2, 'Entrepôt Zinder', true) returning 1) select count(*) from a$$, '1');
select test.v('… désactivé', 'sup',
  $$with x as (update public.entrepots set actif = false where id = :ent2 returning 1) select count(*) from x$$, '1');
select test.v('Entrepôt désactivé : ne reçoit plus rien', 'sup',
  $$select public.enregistrer_mouvement('reception', :prod, 1, null, :ent2)$$, 'ERREUR 23514');
select test.v('Mouvement envoyé deux fois par le téléphone : créé une fois', 'c1', $$
  with x as (insert into public.mouvements_stock (id, type, produit_id, quantite, source_id, motif)
    values (:mvt1, 'perte', :prod, 1, :c1, 'Casse') on conflict (id) do nothing returning 1) select count(*) from x$$, '1');
select test.v('… le deuxième envoi est ignoré', 'c1', $$
  with x as (insert into public.mouvements_stock (id, type, produit_id, quantite, source_id, motif)
    values (:mvt1, 'perte', :prod, 1, :c1, 'Casse') on conflict (id) do nothing returning 1) select count(*) from x$$, '0');
select test.v('Commercial : ne voit que son propre stock', 'c1',
  $$select string_agg(distinct type_emplacement::text, ',') from public.stock_emplacements$$, 'agent');
select test.v('Commercial : la valeur du stock (coût) lui reste cachée', 'c1',
  $$select count(*) from public.stock_emplacements where valeur is not null$$, '0');

-- ------------------------------------------- module 8 : tournées et livraisons
select test.v('Commande de 4 sacs à livrer chez la Boutique Alhéri', 'sup', $$
  with a as (insert into public.commandes (id, revendeur_id, agent_id) values (:cmd3, :rv1, :c1) returning 1),
       b as (insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) select :cmd3, :prod, 4, 0 from a returning 1)
  select count(*) from b$$, '1');
select test.v('Planifier une tournée : réservé au siège', 'c1', $$
  select public.enregistrer_tournee(null, jsonb_build_object('jour', public.aujourdhui()::text, 'agent_id', :c1),
    jsonb_build_array(jsonb_build_object('revendeur_id', :rv1)))$$, 'ERREUR 42501');
select test.v('Tournée sans arrêt : refusée', 'sup',
  $$select public.enregistrer_tournee(null, jsonb_build_object('jour', public.aujourdhui()::text, 'agent_id', :c1), '[]'::jsonb)$$, 'ERREUR 23514');
select test.v('Tournée confiée à un commercial désactivé : refusée', 'sup', $$
  select public.enregistrer_tournee(null, jsonb_build_object('jour', public.aujourdhui()::text, 'agent_id', :c2),
    jsonb_build_array(jsonb_build_object('revendeur_id', :rv1)))$$, 'ERREUR 23514');
select test.v('Superviseur : planifie la tournée (une livraison, un suivi)', 'sup', $$
  select public.enregistrer_tournee(null,
    jsonb_build_object('jour', (public.aujourdhui() + 1)::text, 'agent_id', :c1, 'entrepot_id', :ent, 'nom', 'Test M8'),
    jsonb_build_array(jsonb_build_object('revendeur_id', :rv1, 'objet', 'livraison', 'commande_id', :cmd3),
                      jsonb_build_object('revendeur_id', :rv1, 'objet', 'suivi'))) is not null$$, 'true');
select test.v('… la livraison est planifiée et confiée au commercial de la tournée, le bon jour', 'sup', $$
  select l.statut || '/' || (l.livreur_id = :c1) || '/' || (l.date_prevue = public.aujourdhui() + 1)
  from public.livraisons l where l.commande_id = :cmd3$$, 'planifiee/true/true');
select test.v('Deux livraisons en attente pour la même commande : refusé', 'sup',
  $$insert into public.livraisons (commande_id, revendeur_id, livreur_id) values (:cmd3, :rv1, :c1)$$, 'ERREUR 23505');
select test.v('Charger le véhicule : réservé au siège', 'c1', $$select public.charger_tournee((select id from public.tournees where nom = 'Test M8'))$$, 'ERREUR 42501');
select test.v('Charger le véhicule : les 4 sacs partent de l''entrepôt', 'sup', $$select public.charger_tournee((select id from public.tournees where nom = 'Test M8'))$$, '1');
select test.v('… et une seule fois', 'sup', $$select public.charger_tournee((select id from public.tournees where nom = 'Test M8'))$$, '0');
select test.v('Commercial : ne change pas le jour de sa tournée', 'c1',
  $$update public.tournees set jour = public.aujourdhui() where nom = 'Test M8'$$, 'ERREUR 42501');
select test.v('Commercial : démarre sa tournée', 'c1',
  $$with x as (update public.tournees set statut = 'en_cours' where nom = 'Test M8' returning 1) select count(*) from x$$, '1');
select test.v('… la livraison part : livraison en cours, commande en livraison', 'c1', $$
  select l.statut || '/' || c.statut from public.livraisons l join public.commandes c on c.id = l.commande_id
  where l.commande_id = :cmd3$$, 'en_cours/en_livraison');
select test.v('Arrêt sauté sans motif : refusé', 'c1',
  $$update public.tournee_arrets set statut = 'saute' where ordre = 2 and tournee_id = (select id from public.tournees where nom = 'Test M8')$$, 'ERREUR 23514');
select test.v('Arrêt sauté avec motif', 'c1', $$
  with x as (update public.tournee_arrets set statut = 'saute', motif_saut = 'boutique_fermee' where ordre = 2 and tournee_id = (select id from public.tournees where nom = 'Test M8')
    returning fait_le is not null as horodate) select string_agg(horodate::text, ',') from x$$, 'true');
select test.v('Commercial : ne change pas l''ordre des arrêts', 'c1',
  $$update public.tournee_arrets set ordre = 9 where ordre = 1 and tournee_id = (select id from public.tournees where nom = 'Test M8')$$, 'ERREUR 42501');
select test.v('Livraison partielle sans quantités : refusée', 'c1',
  $$update public.livraisons set statut = 'partielle', photo_url = 'livraisons/p.jpg' where commande_id = :cmd3$$, 'ERREUR 23514');
select test.v('Livraison partielle : 3 sacs remis sur 4, avec photo', 'c1', $$
  select count(*) from (select public.valider_livraison((select id from public.livraisons where commande_id = :cmd3), 'partielle',
    jsonb_build_array(jsonb_build_object('commande_ligne_id', (select id from public.commande_lignes where commande_id = :cmd3), 'quantite', 3)),
    'Hamani Moussa', 'livraisons/p.jpg')) x$$, '1');
select test.v('… commande toujours en livraison ; 3 sacs sortis du stock du livreur', 'sup', $$
  select c.statut || '/' || (select sum(m.quantite)::int from public.mouvements_stock m where m.commande_id = :cmd3 and m.type = 'livraison' and m.source_id = :c1)
  from public.commandes c where c.id = :cmd3$$, 'en_livraison/3');
select test.v('Livraison close : elle ne change plus', 'sup',
  $$update public.livraisons set statut = 'livree' where commande_id = :cmd3$$, 'ERREUR 23514');
select test.v('Replanifier : réservé au siège', 'c1',
  $$select public.planifier_livraison(:cmd3, public.aujourdhui() + 2, :c1)$$, 'ERREUR 42501');
select test.v('Replanifier le sac qui reste', 'sup', $$
  select public.planifier_livraison(:cmd3, public.aujourdhui() + 2, :c1, null,
    (select id from public.livraisons where commande_id = :cmd3 and statut = 'partielle')) is not null$$, 'true');
select test.v('Livrée sans preuve : refusée', 'sup', $$
  select count(*) from (select public.valider_livraison((select id from public.livraisons where commande_id = :cmd3 and statut = 'planifiee'), 'livree')) x$$,
  'ERREUR 23514');
select test.v('Livrée avec photo (bon signé rapporté au siège)', 'sup', $$
  select count(*) from (select public.valider_livraison((select id from public.livraisons where commande_id = :cmd3 and statut = 'planifiee'), 'livree',
    null, 'Hamani Moussa', 'livraisons/bon.jpg')) x$$, '1');
select test.v('… le dernier sac est sorti, la commande est livrée', 'sup', $$
  select c.statut || '/' || (select sum(m.quantite)::int from public.mouvements_stock m where m.commande_id = :cmd3 and m.type = 'livraison')
  from public.commandes c where c.id = :cmd3$$, 'livree/4');
select test.v('Commande livrée : pas de nouvelle livraison', 'sup',
  $$select public.planifier_livraison(:cmd3, public.aujourdhui(), :c1)$$, 'ERREUR 23514');
select test.v('Autre commande, livraison planifiée hors tournée', 'sup', $$
  with a as (insert into public.commandes (id, revendeur_id, agent_id) values (:cmd4, :rv1, :c1) returning 1),
       b as (insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) select :cmd4, :prod, 2, 0 from a returning 1)
  select count(*) from b$$, '1');
select test.v('… planifiée pour aujourd''hui', 'sup',
  $$select public.planifier_livraison(:cmd4, public.aujourdhui(), :c1) is not null$$, 'true');
select test.v('Échec sans motif : refusé', 'c1', $$
  select count(*) from (select public.valider_livraison((select id from public.livraisons where commande_id = :cmd4), 'echouee')) x$$, 'ERREUR 23514');
select test.v('Échec avec motif', 'c1', $$
  select count(*) from (select public.valider_livraison((select id from public.livraisons where commande_id = :cmd4), 'echouee',
    null, null, null, 'Boutique fermée')) x$$, '1');
select test.v('… la commande attend une nouvelle livraison', 'sup', $$
  select c.statut || '/' || (a.a_reprendre_id is not null) from public.commandes c join public.commandes_a_livrer a on a.id = c.id
  where c.id = :cmd4$$, 'confirmee/true');
select test.v('Livraison par le siège depuis l''entrepôt (sans livreur)', 'sup', $$
  select count(*) from (select public.valider_livraison(
    public.planifier_livraison(:cmd4, public.aujourdhui(), null, null, (select id from public.livraisons where commande_id = :cmd4 and statut = 'echouee')),
    'livree', null, 'Hamani Moussa', 'livraisons/bon2.jpg')) x$$, '1');
select test.v('… les 2 sacs sortent de l''entrepôt', 'sup', $$
  select string_agg((m.source_id = :ent)::text || '=' || m.quantite::int, ',') from public.mouvements_stock m
  where m.commande_id = :cmd4 and m.type = 'livraison'$$, 'true=2');
select test.v('Preuves : le livreur accède aux siennes seulement', 'c1', $$
  select public.preuve_accessible('livraisons/' || (select id from public.livraisons where commande_id = :cmd3 and statut = 'partielle') || '/photo.jpg')
    || '/' || public.preuve_accessible('livraisons/00000000-0000-0000-0000-000000000000/photo.jpg')
    || '/' || public.preuve_accessible('autre/chose.jpg')$$, 'true/false/false');
select test.v('Commercial : n''annule pas une tournée', 'c1',
  $$update public.tournees set statut = 'annulee' where nom = 'Test M8'$$, 'ERREUR 42501');

-- --------------------------------------- module 9 : paiements, créances, relances
select test.v('Mobile Money sur le terrain sans photo du reçu : refusé', 'c1',
  $$insert into public.paiements (revendeur_id, montant, mode_code, reference_transaction, encaisse_par) values (:rv1, 500, 'orange_money', 'OM-1', :c1)$$, 'ERREUR 23514');
select test.v('Mobile Money sans référence : refusé', 'sup',
  $$select public.enregistrer_paiement(jsonb_build_object('revendeur_id', :rv1, 'montant', 500, 'mode_code', 'moov_money'))$$, 'ERREUR 23514');
select test.v('Paiement au bureau : réservé au siège', 'c1',
  $$select public.enregistrer_paiement(jsonb_build_object('revendeur_id', :rv1, 'montant', 1, 'mode_code', 'especes'))$$, 'ERREUR 42501');
select test.v('Paiement de 1 FCFA reçu au bureau', 'sup', $$
  select public.enregistrer_paiement(jsonb_build_object('revendeur_id', :rv1, 'montant', 1, 'mode_code', 'especes', 'notes', 'm9-a')) is not null$$, 'true');
select test.v('… confirmé d''office, reçu numéroté', 'sup', $$
  select statut || '/' || (numero like 'R-%') || '/' || (valide_par = :sup) from public.paiements where notes = 'm9-a'$$, 'confirme/true/true');
select test.v('… réparti d''office sur la commande la plus ancienne', 'sup', $$
  select (select a.commande_id from public.paiement_affectations a where a.paiement_id = (select id from public.paiements where notes = 'm9-a'))
    = (select c.id from public.commandes_a_payer c where c.revendeur_id = :rv1 order by c.date_echeance nulls last, c.date_commande, c.numero limit 1)$$,
  'true');
select test.v('Commande en retard de 10 jours (1 sac)', 'sup', $$
  with a as (insert into public.commandes (id, revendeur_id, agent_id, date_echeance) values (:cmd5, :rv1, :c1, public.aujourdhui() - 10) returning 1),
       b as (insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) select :cmd5, :prod, 1, 0 from a returning 1)
  select count(*) from b$$, '1');
select test.v('Préparation quotidienne des relances', 'postgres', $$select public.fn_planifier_relances() > 0$$, 'true');
select test.v('… une relance WhatsApp pour la commande en retard, avec le bon message', 'sup', $$
  select count(*) || '/' || bool_and(x.canal = 'whatsapp' and x.message like '%' || c.numero || '%' and x.message like '%10 jours%')
  from public.relances x join public.commandes c on c.id = x.commande_id where x.commande_id = :cmd5$$, '1/true');
select test.v('… et une alerte « impayé »', 'sup',
  $$select count(*) from public.alertes where type = 'impaye' and commande_id = :cmd5 and statut = 'ouverte'$$, '1');
select test.v('Le lendemain, pas de relance en double', 'postgres', $$
  select public.fn_planifier_relances() >= 0 and (select count(*) from public.relances where commande_id = :cmd5) = 1$$, 'true');
select test.v('Relance : le commercial ne la programme pas', 'c1',
  $$insert into public.relances (revendeur_id, commande_id, canal, destinataire, message) values (:rv1, :cmd5, 'appel', '90000001', 'Bonjour')$$, 'ERREUR 42501');
select test.v('Le siège programme un appel', 'sup', $$
  with x as (insert into public.relances (id, revendeur_id, commande_id, canal, destinataire, message, planifiee_le)
    values (:rel2, :rv1, :cmd5, 'appel', '90000001', 'Appeler le gérant', now() + interval '2 days') returning 1) select count(*) from x$$, '1');
select test.v('Relance envoyée en un clic : date d''envoi notée', 'sup', $$
  with x as (update public.relances set statut = 'envoyee' where commande_id = :cmd5 and canal = 'whatsapp' returning envoyee_le is not null as ok)
  select string_agg(ok::text, ',') from x$$, 'true');
select test.v('Relance échouée sans raison : refusée', 'sup',
  $$update public.relances set statut = 'echouee' where id = :rel2$$, 'ERREUR 23514');
select test.v('Le revendeur paie la commande au bureau', 'sup', $$
  select public.enregistrer_paiement(jsonb_build_object('revendeur_id', :rv1, 'montant', (select montant_total from public.commandes where id = :cmd5), 'mode_code', 'especes'),
    jsonb_build_array(jsonb_build_object('commande_id', :cmd5, 'montant', (select montant_total from public.commandes where id = :cmd5)))) is not null$$, 'true');
select test.v('… les relances prévues s''arrêtent et l''alerte se ferme', 'sup', $$
  select (select statut::text from public.relances where id = :rel2) || '/' || (select statut::text from public.alertes where type = 'impaye' and commande_id = :cmd5)$$,
  'annulee/resolue');
select test.v('Espèces encaissées par le commercial : à reverser', 'c1', $$
  with x as (insert into public.paiements (revendeur_id, montant, mode_code, encaisse_par) values (:rv1, 5000, 'especes', :c1) returning 1) select count(*) from x$$, '1');
select test.v('… comptées dans les espèces à reverser', 'sup',
  $$select montant >= 5000 from public.especes_a_reverser where agent_id = :c1$$, 'true');
select test.v('Gros paiement au bureau', 'sup', $$
  select public.enregistrer_paiement(jsonb_build_object('revendeur_id', :rv1, 'montant', 100000000, 'mode_code', 'especes', 'notes', 'm9-b')) is not null$$, 'true');
select test.v('… tout le dû est réglé, le surplus reste à répartir', 'sup',
  $$select non_reparti > 0 from public.paiements_liste where notes = 'm9-b'$$, 'true');
select test.v('… plus aucune commande à payer chez ce revendeur', 'sup',
  $$select count(*) from public.commandes_a_payer where revendeur_id = :rv1$$, '0');
select test.v('Rejet sans motif : refusé', 'sup',
  $$update public.paiements set statut = 'rejete' where notes = 'm9-b'$$, 'ERREUR 23514');
select test.v('Rejet avec motif', 'sup', $$
  with x as (update public.paiements set statut = 'rejete', motif_rejet = 'Billets refusés par la banque' where notes = 'm9-b' returning 1)
  select count(*) from x$$, '1');
select test.v('… les commandes redeviennent impayées', 'sup',
  $$select count(*) > 0 from public.commandes_a_payer where revendeur_id = :rv1$$, 'true');
select test.v('Un encaissement rejeté ne revient pas « en attente »', 'sup',
  $$update public.paiements set statut = 'en_attente' where notes = 'm9-b'$$, 'ERREUR 23514');
select test.v('Paiement de 3 FCFA dont 1 sur la plus ancienne commande', 'sup', $$
  select public.enregistrer_paiement(jsonb_build_object('revendeur_id', :rv1, 'montant', 3, 'mode_code', 'especes', 'notes', 'm9-c'),
    jsonb_build_array(jsonb_build_object('montant', 1, 'commande_id',
      (select c.id from public.commandes_a_payer c where c.revendeur_id = :rv1 order by c.date_echeance nulls last, c.date_commande, c.numero limit 1))))
  is not null$$, 'true');
select test.v('« Répartir » complète la même commande', 'sup',
  $$select public.imputer_paiement((select id from public.paiements where notes = 'm9-c')) = 2$$, 'true');
select test.v('… une seule ligne de 3 FCFA', 'sup', $$
  select count(*) || '/' || sum(montant)::int from public.paiement_affectations
  where paiement_id = (select id from public.paiements where notes = 'm9-c') and deleted_at is null$$, '1/3');
select test.v('Relance préparée par Makisha pour la plus ancienne commande', 'postgres', $$
  with x as (insert into public.relances (revendeur_id, commande_id, canal, destinataire, message)
    select :rv1, c.id, 'whatsapp', '90000099', 'ancien message' from public.commandes_a_payer c
    where c.revendeur_id = :rv1 order by c.date_echeance nulls last, c.date_commande, c.numero limit 1
    returning cree_par is null as auto) select string_agg(auto::text, ',') from x$$, 'true');
select test.v('Paiement partiel de cette commande', 'sup', $$
  select public.enregistrer_paiement(jsonb_build_object('revendeur_id', :rv1, 'montant', 1, 'mode_code', 'especes'),
    jsonb_build_array(jsonb_build_object('montant', 1, 'commande_id', (select commande_id from public.relances where destinataire = '90000099'))))
  is not null$$, 'true');
select test.v('… le message préparé annonce le nouveau reste', 'sup',
  $$select message like '%FCFA%' from public.relances where destinataire = '90000099'$$, 'true');
select test.v('Relance envoyée à la main pour la même commande', 'sup', $$
  with x as (insert into public.relances (revendeur_id, commande_id, canal, destinataire, message, statut)
    select revendeur_id, commande_id, 'sms', '90000098', 'Relance faite au bureau', 'envoyee' from public.relances where destinataire = '90000099'
    returning 1) select count(*) from x$$, '1');
select test.v('… celle préparée le même jour est annulée', 'sup',
  $$select statut || '/' || erreur from public.relances where destinataire = '90000099'$$, 'annulee/Déjà relancé');
select test.v('Créances : le revendeur figure avec son dû', 'sup',
  $$select total_du > 0 from public.creances_liste where revendeur_id = :rv1$$, 'true');

-- ------------------------------------------------------------ module 10 : alertes
select test.v('Revendeur enregistré il y a 60 jours, sans commande', 'sup', $$
  with x as (insert into public.revendeurs (id, nom, telephone, zone_id, commercial_id)
    values (:rv4, 'Boutique Endormie', '93000000', (select id from public.zones where nom = 'Niamey I'), :c1) returning 1) select count(*) from x$$, '1');
select test.v('… (date d''enregistrement reculée)', 'postgres', $$
  with x as (update public.revendeurs set created_at = now() - interval '60 days' where id = :rv4 returning 1) select count(*) from x$$, '1');
select test.v('Contrôle du matin : alerte « revendeur inactif »', 'postgres', $$select public.fn_surveiller_inactifs() >= 1$$, 'true');
select test.v('… gravité et texte', 'sup', $$
  select gravite || '/' || statut || '/' || (message like '%60 jours%') from public.alertes_liste
  where type = 'revendeur_inactif' and revendeur_id = :rv4$$, 'info/ouverte/true');
select test.v('Le commercial voit l''alerte de son revendeur', 'c1',
  $$select count(*) from public.alertes_liste where revendeur_id = :rv4$$, '1');
select test.v('… mais ne la traite pas', 'c1', $$
  with x as (update public.alertes set statut = 'vue' where revendeur_id = :rv4 returning 1) select count(*) from x$$, '0');
select test.v('Le siège ne réécrit pas une alerte', 'sup',
  $$update public.alertes set titre = 'Autre chose' where revendeur_id = :rv4$$, 'ERREUR 42501');
select test.v('Le siège la marque « vue »', 'sup', $$
  with x as (update public.alertes set statut = 'vue' where revendeur_id = :rv4 returning statut) select string_agg(statut::text, ',') from x$$, 'vue');
select test.v('… puis « résolue » : date et auteur notés', 'sup', $$
  with x as (update public.alertes set statut = 'resolue' where revendeur_id = :rv4 returning resolue_par = :sup and resolue_le is not null as ok)
  select string_agg(ok::text, ',') from x$$, 'true');
select test.v('Une alerte résolue ne se rouvre pas', 'sup',
  $$update public.alertes set statut = 'ouverte' where revendeur_id = :rv4$$, 'ERREUR 23514');
select test.v('Le lendemain, elle ne revient pas', 'postgres', $$
  select public.fn_surveiller_inactifs() >= 0
    and (select count(*) from public.alertes where revendeur_id = :rv4 and statut <> 'resolue') = 0$$, 'true');
select test.v('Nouvelle alerte d''inactivité (simulée)', 'postgres', $$
  with x as (insert into public.alertes (type, titre, revendeur_id) values ('revendeur_inactif', 'Test', :rv4) returning 1) select count(*) from x$$, '1');
select test.v('Le revendeur commande', 'sup', $$
  with x as (insert into public.commandes (id, revendeur_id, agent_id) values (:cmd6, :rv4, :c1) returning 1) select count(*) from x$$, '1');
select test.v('… l''alerte se ferme d''elle-même', 'sup',
  $$select string_agg(statut::text, ',') from public.alertes where revendeur_id = :rv4 and titre = 'Test'$$, 'resolue');

-- ------------------------------------------------------- module 10 : vue d'ensemble
select test.v('Vue d''ensemble : réservée au siège', 'c1',
  $$select public.vue_ensemble(public.aujourdhui() - 6, public.aujourdhui())$$, 'ERREUR 42501');
select test.v('… période à l''envers : refusée', 'sup',
  $$select public.vue_ensemble(public.aujourdhui(), public.aujourdhui() - 1)$$, 'ERREUR 22023');
select test.v('… 7 jours : une valeur par jour, total = chiffre d''affaires', 'sup', $$
  with v as (select public.vue_ensemble(public.aujourdhui() - 6, public.aujourdhui()) as j)
  select jsonb_array_length(j -> 'serie') || '/' ||
    ((select sum((x ->> 'ca')::numeric) from jsonb_array_elements(j -> 'serie') x) = (j -> 'actuel' ->> 'ca')::numeric)
  from v$$, '7/true');
select test.v('… le chiffre d''affaires du jour compte les commandes du jour', 'sup', $$
  select (public.vue_ensemble(public.aujourdhui(), public.aujourdhui()) -> 'actuel' ->> 'ca')::numeric
    = (select coalesce(sum(montant_total), 0) from public.commandes
       where deleted_at is null and statut not in ('devis', 'annulee') and date_commande = public.aujourdhui())$$, 'true');
select test.v('… filtre région : seulement ses revendeurs', 'sup', $$
  select (public.vue_ensemble(public.aujourdhui() - 30, public.aujourdhui(), (select id from public.zones where nom = 'Zinder' and niveau = 'region'))
    -> 'actuel' ->> 'ca')::numeric
    = (select coalesce(sum(c.montant_total), 0) from public.commandes c
       join public.revendeurs r on r.id = c.revendeur_id join public.zones_regions zr on zr.zone_id = r.zone_id
       join public.zones z on z.id = zr.region_id
       where c.deleted_at is null and c.statut not in ('devis', 'annulee')
         and c.date_commande between public.aujourdhui() - 30 and public.aujourdhui() and z.nom = 'Zinder')$$, 'true');
select test.v('… alertes ouvertes et créances renvoyées', 'sup', $$
  with v as (select public.vue_ensemble(public.aujourdhui() - 6, public.aujourdhui()) as j)
  select (j -> 'alertes' ->> 'ouvertes')::int > 0 and (j -> 'creances' ->> 'total')::numeric > 0 from v$$, 'true');

-- ------------------------------------------------------------- module 10 : rapports
select test.v('Rapports : réservés au siège (coûts de revient)', 'c1',
  $$select public.rapport_ventes(public.aujourdhui() - 30, public.aujourdhui(), 'produit')$$, 'ERREUR 42501');
select test.v('… regroupement inconnu : refusé', 'sup',
  $$select public.rapport_ventes(public.aujourdhui() - 30, public.aujourdhui(), 'couleur')$$, 'ERREUR 22023');
select test.v('… plus de trois ans : refusé', 'sup',
  $$select public.rapport_commerciaux(public.aujourdhui() - 2000, public.aujourdhui())$$, 'ERREUR 22023');
select test.v('Ventes : même total par produit, par mois, par commercial', 'sup', $$
  with p as (select sum((x ->> 'ca')::numeric) as t from jsonb_array_elements(public.rapport_ventes(public.aujourdhui() - 400, public.aujourdhui(), 'produit')) x),
       m as (select sum((x ->> 'ca')::numeric) as t from jsonb_array_elements(public.rapport_ventes(public.aujourdhui() - 400, public.aujourdhui(), 'mois')) x),
       c as (select sum((x ->> 'ca')::numeric) as t from jsonb_array_elements(public.rapport_ventes(public.aujourdhui() - 400, public.aujourdhui(), 'commercial')) x)
  select p.t = m.t and m.t = c.t and p.t > 0 from p, m, c$$, 'true');
select test.v('… total = commandes de la période', 'sup', $$
  select (select sum((x ->> 'ca')::numeric) from jsonb_array_elements(public.rapport_ventes(public.aujourdhui() - 400, public.aujourdhui(), 'revendeur')) x)
    = (select sum(montant_total) from public.commandes
       where deleted_at is null and statut not in ('devis', 'annulee') and date_commande between public.aujourdhui() - 400 and public.aujourdhui())$$, 'true');
select test.v('Marges : marge = chiffre d''affaires − coût quand le coût est connu', 'sup', $$
  select bool_and((x ->> 'marge')::numeric = (x ->> 'ca_avec_cout')::numeric - (x ->> 'cout')::numeric)
  from jsonb_array_elements(public.rapport_ventes(public.aujourdhui() - 400, public.aujourdhui(), 'produit')) x
  where x ->> 'cout' is not null$$, 'true');
select test.v('Saisonnalité : 12 mois', 'sup',
  $$select jsonb_array_length(public.rapport_saisonnalite(extract(year from public.aujourdhui())::int))$$, '12');
select test.v('Créances : même dû que la page Créances', 'sup', $$
  select (select sum((x ->> 'total_du')::numeric) from jsonb_array_elements(public.rapport_creances(public.aujourdhui() - 30, public.aujourdhui())) x)
    = (select sum(total_du) from public.creances_liste)$$, 'true');
select test.v('Commerciaux, zones, stock, terrain : lisibles', 'sup', $$
  select jsonb_typeof(public.rapport_commerciaux(public.aujourdhui() - 30, public.aujourdhui())) || '/' ||
    jsonb_typeof(public.rapport_zones(public.aujourdhui() - 30, public.aujourdhui(), 'departement')) || '/' ||
    jsonb_typeof(public.rapport_stock(public.aujourdhui() - 30, public.aujourdhui())) || '/' ||
    jsonb_typeof(public.rapport_terrain(public.aujourdhui() - 30, public.aujourdhui()))$$, 'array/array/array/array');
select test.v('Prévision : les trois mois à venir', 'sup',
  $$select jsonb_array_length(public.rapport_prevision() -> 'mois')$$, '3');

-- ---------------------------------------------------------- module 11 : administration
select test.v('Zones : on n''ajoute pas de région', 'admin',
  $$insert into public.zones (niveau, nom) values ('region', 'Test Région')$$, 'ERREUR 23514');
select test.v('… une commune dans un département', 'sup', $$
  with x as (insert into public.zones (id, parent_id, niveau, nom)
    values (:com1, (select id from public.zones where nom = 'Dosso' and niveau = 'departement'), 'commune', '  Test   Commune ') returning nom)
  select string_agg(nom, ',') from x$$, 'Test Commune');
select test.v('… un quartier dans une commune', 'sup', $$
  with x as (insert into public.zones (id, parent_id, niveau, nom) values (:qua1, :com1, 'quartier', 'Test Quartier') returning 1)
  select count(*) from x$$, '1');
select test.v('… pas de quartier directement dans un département', 'sup', $$
  insert into public.zones (parent_id, niveau, nom)
  values ((select id from public.zones where nom = 'Dosso' and niveau = 'departement'), 'quartier', 'Mauvais')$$, 'ERREUR 23514');
select test.v('… une zone ne change pas de niveau', 'sup',
  $$update public.zones set niveau = 'commune' where id = :qua1$$, 'ERREUR 23514');
select test.v('… position hors du Niger : refusée', 'sup',
  $$update public.zones set latitude = 48.85, longitude = 2.35 where id = :com1$$, 'ERREUR 23514');
select test.v('… renommer et positionner', 'sup', $$
  with x as (update public.zones set nom = 'Test Commune Nord', latitude = 13.05, longitude = 3.19 where id = :com1 returning 1)
  select count(*) from x$$, '1');
select test.v('Corbeille : réservée à l''administrateur', 'sup',
  $$update public.zones set deleted_at = now() where id = :qua1$$, 'ERREUR 42501');
select test.v('… pas une commune qui contient un quartier', 'admin',
  $$update public.zones set deleted_at = now() where id = :com1$$, 'ERREUR 23514');
select test.v('… ni une région', 'admin',
  $$update public.zones set deleted_at = now() where nom = 'Dosso' and niveau = 'region'$$, 'ERREUR 23514');
select test.v('… le quartier, puis la commune', 'admin', $$
  with x as (update public.zones set deleted_at = now() where id = :qua1 returning 1) select count(*) from x$$, '1');
select test.v('… (commune)', 'admin', $$
  with x as (update public.zones set deleted_at = now() where id = :com1 returning 1) select count(*) from x$$, '1');
select test.v('… les deux apparaissent dans la corbeille', 'admin',
  $$select count(*) from public.corbeille where type = 'zone' and id in (:com1, :qua1)$$, '2');
select test.v('… restaurer le quartier avant sa commune : refusé', 'admin',
  $$select public.restaurer('zone', :qua1)$$, 'ERREUR 23514');
select test.v('… restaurer la commune', 'admin', $$select public.restaurer('zone', :com1)::text || 'ok'$$, 'ok');
select test.v('… (de retour dans l''arbre)', 'admin', $$select deleted_at is null from public.zones where id = :com1$$, 'true');
select test.v('… suppression définitive : pas pour le superviseur', 'sup',
  $$select public.supprimer_definitivement('zone', :qua1)$$, 'ERREUR 42501');
select test.v('… le quartier vide est effacé', 'admin', $$select public.supprimer_definitivement('zone', :qua1)::text || 'ok'$$, 'ok');
select test.v('… (plus dans la base)', 'admin', $$select count(*) from public.zones where id = :qua1$$, '0');
select test.v('… la suppression est gardée dans le journal', 'admin',
  $$select count(*) from public.journal_liste where table_nom = 'zones' and action = 'DELETE' and enregistrement_id = :qua1::text$$, '1');
select test.v('… pas ce qui n''est pas à la corbeille', 'admin',
  $$select public.supprimer_definitivement('zone', :com1)$$, 'ERREUR 23514');
select test.v('… un revendeur qui a acheté reste dans la corbeille', 'admin', $$
  with x as (update public.revendeurs set deleted_at = now() where id = :rv1 returning 1) select count(*) from x$$, '1');
select test.v('… (effacement refusé)', 'admin',
  $$select public.supprimer_definitivement('revendeur', :rv1)$$, 'ERREUR 23514');
select test.v('… (on le restaure)', 'admin', $$select public.restaurer('revendeur', :rv1)::text || 'ok'$$, 'ok');
select test.v('… (de retour dans les listes)', 'admin', $$select deleted_at is null from public.revendeurs where id = :rv1$$, 'true');
select test.v('Modes de paiement : code mal formé refusé', 'admin',
  $$insert into public.modes_paiement (code, libelle, type) values ('Wave Money!', 'Wave', 'mobile_money')$$, 'ERREUR 23514');
select test.v('… nouveau mode ajouté', 'admin', $$
  with x as (insert into public.modes_paiement (code, libelle, type, reference_obligatoire, ordre)
    values ('zamani_cash', 'Zamani Cash', 'mobile_money', true, 9) returning 1) select count(*) from x$$, '1');
select test.v('… le code ne change pas', 'admin',
  $$update public.modes_paiement set code = 'zamani' where code = 'zamani_cash'$$, 'ERREUR 23514');
select test.v('… on garde au moins un mode actif', 'admin',
  $$update public.modes_paiement set actif = false$$, 'ERREUR 23514');
select test.v('… le superviseur ne les change pas', 'sup', $$
  with x as (update public.modes_paiement set actif = false where code = 'zamani_cash' returning 1) select count(*) from x$$, '0');
select test.v('Réglages : valeur hors limites refusée', 'admin',
  $$update public.parametres set valeur = '3' where cle = 'revendeur_inactif_jours'$$, 'ERREUR 23514');
select test.v('… un nombre, pas un texte', 'admin',
  $$update public.parametres set valeur = '"trente"' where cle = 'gps_intervalle_minutes'$$, 'ERREUR 23514');
select test.v('… logo : une image seulement', 'admin',
  $$update public.parametres set valeur = '"https://exemple.com/logo.png"' where cle = 'entreprise_logo'$$, 'ERREUR 23514');
select test.v('… logo en image intégrée accepté', 'admin', $$
  with x as (update public.parametres set valeur = to_jsonb('data:image/png;base64,iVBORw0KGgo='::text) where cle = 'entreprise_logo' returning 1)
  select count(*) from x$$, '1');
select test.v('… nom de l''entreprise obligatoire', 'admin',
  $$update public.parametres set valeur = '"  "' where cle = 'entreprise_nom'$$, 'ERREUR 23514');
select test.v('Journal : lu par l''administrateur', 'admin',
  $$select count(*) > 0 from public.journal_liste$$, 'true');
select test.v('… pas par le superviseur', 'sup',
  $$select count(*) from public.journal_liste$$, '0');
select test.v('… personne ne l''écrit à la main', 'admin',
  $$insert into public.journal_activite (action, table_nom) values ('INSERT', 'zones')$$, 'ERREUR 42501');

-- --------------------------------------------- module 12.2 : photos de visite
select test.v('Photo de visite : le commercial accède aux siennes seulement', 'c1', $$
  select public.preuve_accessible('visites/' || :vis1 || '/boutique.jpg')
    || '/' || public.preuve_accessible('visites/00000000-0000-0000-0000-000000000000/boutique.jpg')$$, 'true/false');
select test.v('… pas à celles d''un collègue', 'c2',
  $$select public.preuve_accessible('visites/' || :vis1 || '/boutique.jpg')$$, 'false');
select test.v('… le siège les voit toutes', 'sup',
  $$select public.preuve_accessible('visites/' || :vis1 || '/boutique.jpg')$$, 'true');

-- ------------------------------------------- module 12.3 : revendeurs du téléphone
select test.v('Revendeur créé sur le terrain avec l''identifiant du téléphone', 'c1', $$
  with x as (insert into public.revendeurs (id, nom, telephone, commercial_id, latitude, longitude, niveau, plafond_credit)
    values ('7e57a000-0000-4000-8000-000000000001', 'Boutique du Rond-Point', '96 55 44 33', :c1, 13.51, 2.11, 'premium', 900000)
    returning niveau || '/' || plafond_credit::int || '/' || (code like 'R%') as r) select r from x$$, 'nouveau/0/true');
select test.v('… envoyé deux fois : refusé comme doublon', 'c1', $$
  insert into public.revendeurs (id, nom, telephone, commercial_id) values ('7e57a000-0000-4000-8000-000000000001', 'Boutique du Rond-Point', '96 55 44 33', :c1)$$,
  'ERREUR 23505');
select test.v('… sa photo : au commercial, pas à un collègue', 'c1',
  $$select public.preuve_accessible('revendeurs/7e57a000-0000-4000-8000-000000000001/boutique.jpg')$$, 'true');
select test.v('… (collègue)', 'c2',
  $$select public.preuve_accessible('revendeurs/7e57a000-0000-4000-8000-000000000001/boutique.jpg')$$, 'false');
select test.v('… pas pour un autre commercial que soi', 'c1', $$
  insert into public.revendeurs (nom, telephone, commercial_id) values ('Pas à moi', '96 00 11 22', :c2)$$, 'ERREUR 42501');

-- ------------------------------- modules 12.4 à 12.6 : vendre, livrer, encaisser sur le téléphone
select test.v('Vente directe payée comptant, envoyée par le téléphone', 'c1', $$
  select public.enregistrer_vente_terrain(jsonb_build_object(
    'id', '7e57a000-0000-4000-8000-000000000010', 'numero', 'C01-2026-00901', 'type', 'vente_directe', 'statut', 'confirmee',
    'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'saisie_le', now(),
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 2)),
    'livraison', jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000011', 'nom_receptionnaire', 'Ali', 'signature_url', 'livraisons/' || '7e57a000-0000-4000-8000-000000000011' || '/signature.png'),
    'paiement', jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000012', 'numero', 'R-C01-2026-00001', 'mode_code', 'especes',
      'montant', (select t.montant from public.tarif(:prod, '7e57a000-0000-4000-8000-000000000001', 2) t))
  )) ->> 'numero'$$, 'C01-2026-00901');
select test.v('… livrée sur place, sortie de son stock, payée, encaissement en attente', 'c1', $$
  select c.statut || '/' || c.statut_paiement || '/'
    || (select count(*) from public.mouvements_stock m where m.commande_id = c.id and m.source_id = :c1 and m.type = 'livraison') || '/'
    || (select p.statut from public.paiements p where p.id = '7e57a000-0000-4000-8000-000000000012')
  from public.commandes c where c.id = '7e57a000-0000-4000-8000-000000000010'$$, 'livree/paye/1/en_attente');
select test.v('… payée comptant : pas d''alerte de crédit', 'sup',
  $$select count(*) from public.alertes where type = 'plafond_depasse' and revendeur_id = '7e57a000-0000-4000-8000-000000000001'$$, '0');
select test.v('… envoyée deux fois : créée une seule fois', 'c1', $$
  select public.enregistrer_vente_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000010', 'numero', 'C01-2026-00901', 'revendeur_id', '7e57a000-0000-4000-8000-000000000001',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 2)))) ->> 'deja'$$, 'true');
select test.v('… numéro déjà pris (téléphone réinstallé) : le suivant libre', 'c1', $$
  select public.enregistrer_vente_terrain(jsonb_build_object(
    'id', '7e57a000-0000-4000-8000-000000000013', 'numero', 'C01-2026-00901', 'type', 'prevente', 'statut', 'confirmee', 'revendeur_id', '7e57a000-0000-4000-8000-000000000001',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 5)))) ->> 'numero'$$, 'C01-2026-00902');
select test.v('… vendue à crédit au-delà du plafond : gardée, alerte pour le siège', 'sup',
  $$select count(*) from public.alertes where type = 'plafond_depasse' and revendeur_id = '7e57a000-0000-4000-8000-000000000001'$$, '1');
select test.v('… vente directe sans remise au revendeur : refusée', 'c1', $$
  select public.enregistrer_vente_terrain(jsonb_build_object('id', gen_random_uuid(), 'numero', 'C01-2026-00950', 'type', 'vente_directe',
    'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'lignes', jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 1))))$$, 'ERREUR 23514');
select test.v('… pas pour le revendeur d''un collègue', 'c2', $$
  select public.enregistrer_vente_terrain(jsonb_build_object('id', gen_random_uuid(), 'numero', 'C02-2026-00001',
    'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'lignes', jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 1))))$$, 'ERREUR 42501');
select test.v('… ni en reprenant l''identifiant d''une vente d''un collègue', 'c2', $$
  select public.enregistrer_vente_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000010', 'numero', 'C02-2026-00002',
    'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'lignes', jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 1))))$$, 'ERREUR 42501');

select test.v('Encaissement Mobile Money sans photo du reçu : refusé', 'c1', $$
  select public.enregistrer_encaissement_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000014', 'numero', 'R-C01-2026-00002',
    'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'montant', 500, 'mode_code', 'airtel_money', 'reference_transaction', 'TX-777'))$$, 'ERREUR 23514');
select test.v('… avec la photo : enregistré, réparti comme proposé', 'c1', $$
  select public.enregistrer_encaissement_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000014', 'numero', 'R-C01-2026-00002',
    'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'montant', 500, 'mode_code', 'airtel_money', 'reference_transaction', 'TX-777',
    'recu_url', 'paiements/' || '7e57a000-0000-4000-8000-000000000014' || '/recu.jpg',
    'repartition', jsonb_build_array(jsonb_build_object('commande_id', '7e57a000-0000-4000-8000-000000000013', 'montant', 99999999)))) ->> 'numero'$$, 'R-C01-2026-00002');
select test.v('… la part proposée ne dépasse pas l''encaissement', 'c1',
  $$select montant_paye::int from public.commandes where id = '7e57a000-0000-4000-8000-000000000013'$$, '500');
select test.v('… même référence une deuxième fois : erreur expliquée, pas « déjà envoyé »', 'c1', $$
  select public.enregistrer_encaissement_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000015', 'numero', 'R-C01-2026-00003',
    'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'montant', 500, 'mode_code', 'airtel_money', 'reference_transaction', 'TX-777',
    'recu_url', 'paiements/' || '7e57a000-0000-4000-8000-000000000015' || '/recu.jpg'))$$, 'ERREUR 23514');
select test.v('… renvoyé : rien de plus', 'c1', $$
  select public.enregistrer_encaissement_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000014', 'numero', 'R-C01-2026-00002',
    'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'montant', 500, 'mode_code', 'airtel_money', 'reference_transaction', 'TX-777')) ->> 'deja'$$, 'true');
select test.v('… photo du reçu : au commercial, pas à un collègue', 'c1',
  $$select public.preuve_accessible('paiements/' || '7e57a000-0000-4000-8000-000000000014' || '/recu.jpg')$$, 'true');
select test.v('… (collègue)', 'c2',
  $$select public.preuve_accessible('paiements/' || '7e57a000-0000-4000-8000-000000000014' || '/recu.jpg')$$, 'false');

select test.v('Livraison planifiée par le siège pour le commercial', 'sup', $$
  with x as (insert into public.livraisons (id, commande_id, livreur_id, statut, date_prevue)
    values ('7e57a000-0000-4000-8000-000000000016', '7e57a000-0000-4000-8000-000000000013', :c1, 'planifiee', public.aujourdhui()) returning 1) select count(*) from x$$, '1');
select test.v('… « livrée » sans signature ni photo : refusée', 'c1',
  $$select public.valider_livraison_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000016', 'statut', 'livree'))$$, 'ERREUR 23514');
select test.v('… pas par un autre commercial', 'c2', $$
  select public.valider_livraison_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000016', 'statut', 'livree',
    'photo_url', 'livraisons/' || '7e57a000-0000-4000-8000-000000000016' || '/photo.jpg'))$$, 'ERREUR 42501');
select test.v('… remise en partie, ligne par ligne, avec photo', 'c1', $$
  select public.valider_livraison_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000016', 'statut', 'partielle',
    'photo_url', 'livraisons/' || '7e57a000-0000-4000-8000-000000000016' || '/photo.jpg', 'nom_receptionnaire', 'Gérant',
    'lignes', jsonb_build_array(jsonb_build_object('commande_ligne_id',
      (select cl.id from public.commande_lignes cl where cl.commande_id = '7e57a000-0000-4000-8000-000000000013' and cl.deleted_at is null), 'quantite', 2)))) ->> 'statut'$$,
  'partielle');
select test.v('… commande en livraison, 2 sacs sortis de son stock', 'c1', $$
  select c.statut || '/' || (select sum(m.quantite)::int from public.mouvements_stock m where m.livraison_id = '7e57a000-0000-4000-8000-000000000016')
  from public.commandes c where c.id = '7e57a000-0000-4000-8000-000000000013'$$, 'en_livraison/2');
select test.v('… renvoyée : rien de plus', 'c1',
  $$select public.valider_livraison_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000016', 'statut', 'partielle')) ->> 'deja'$$, 'true');

select test.v('Relevé de stock chez le revendeur', 'c1', $$
  select public.enregistrer_releve_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000017', 'revendeur_id', '7e57a000-0000-4000-8000-000000000001',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 7)))) ->> 'id'$$, '7e57a000-0000-4000-8000-000000000017');
select test.v('… renvoyé : rien de plus', 'c1', $$
  select (public.enregistrer_releve_terrain(jsonb_build_object('id', '7e57a000-0000-4000-8000-000000000017', 'revendeur_id', '7e57a000-0000-4000-8000-000000000001',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', :prod, 'quantite', 7)))) ->> 'deja')
    || '/' || (select count(*) from public.releve_stock_lignes where releve_id = '7e57a000-0000-4000-8000-000000000017')$$, 'true/1');
select test.v('… sans produit : refusé', 'c1', $$
  select public.enregistrer_releve_terrain(jsonb_build_object('id', gen_random_uuid(), 'revendeur_id', '7e57a000-0000-4000-8000-000000000001', 'lignes', '[]'::jsonb))$$,
  'ERREUR 23514');

select test.v('Perte déclarée sur son stock, avec photo', 'c1', $$
  with x as (insert into public.mouvements_stock (id, type, produit_id, quantite, source_id, motif, photo_url)
    values ('7e57a000-0000-4000-8000-000000000018', 'perte', :prod, 1, :c1, 'Sac déchiré', 'mouvements/' || '7e57a000-0000-4000-8000-000000000018' || '/photo.jpg') returning 1)
  select count(*) from x$$, '1');
select test.v('… sa photo : au commercial, pas à un collègue', 'c1',
  $$select public.preuve_accessible('mouvements/' || '7e57a000-0000-4000-8000-000000000018' || '/photo.jpg')$$, 'true');
select test.v('… (collègue)', 'c2',
  $$select public.preuve_accessible('mouvements/' || '7e57a000-0000-4000-8000-000000000018' || '/photo.jpg')$$, 'false');

-- ------------------------------------------------------ contrôles globaux
select test.v('RLS activé sur toutes les tables', 'postgres',
  $$select count(*) from pg_tables where schemaname = 'public' and not rowsecurity$$, '0');
select test.v('Toutes les vues en security_invoker', 'postgres', $$
  select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'v' and coalesce(c.reloptions::text, '') not like '%security_invoker=true%'$$, '0');
select test.v('Aucun droit pour anon / public sur les tables', 'postgres', $$
  select count(*) from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'PUBLIC')$$, '0');
-- Seule exception : le relevé d'un revendeur par son lien secret (module 14).
select test.v('Aucune fonction exécutable par anon / public', 'postgres', $$
  select count(*) from information_schema.role_routine_grants where routine_schema = 'public' and grantee in ('anon', 'PUBLIC')
    and routine_name <> 'releve_revendeur'$$, '0');
select test.v('Fonctions internes fermées aux utilisateurs', 'postgres', $$
  select count(*) from information_schema.role_routine_grants
  where routine_schema = 'public' and grantee = 'authenticated' and routine_name like 'fn\_%'$$, '0');
select test.v('Temps réel : 7 tables publiées', 'postgres',
  $$select count(*) from pg_publication_tables where pubname = 'supabase_realtime'$$, '7');
select test.v('Tables', 'postgres', $$select count(*) from pg_tables where schemaname = 'public'$$, '35');

\pset format unaligned
\pset tuples_only on
select case when ok then 'ok   ' else 'ECHEC' end || ' | ' || libelle || case when ok then '' else '  → obtenu « ' || coalesce(obtenu, 'null') || ' », attendu « ' || coalesce(attendu, 'null') || ' »' end
from test.resultats order by n;
select count(*) filter (where ok) || ' réussis, ' || count(*) filter (where not ok) || ' en échec' from test.resultats;
