-- =====================================================================
-- MAKISHA — comptes et données de test pour le développement LOCAL
-- =====================================================================
-- Chargé uniquement sur l'ordinateur du développeur, par
-- `npm run base:demarrer` (au premier démarrage) et `npm run base:reinitialiser`.
--
-- NE JAMAIS exécuter ce fichier sur le serveur de production :
-- le mot de passe ci-dessous est écrit en clair.
--
-- Même mot de passe pour tous les comptes : voir v_mot_de_passe.
--   Tableau de bord (e-mail)  : admin@makisha.test, superviseur@makisha.test,
--                               inactif@makisha.test (désactivé → refusé)
--   Application mobile (tél.) : 90 00 00 01 à 90 00 00 05, les commerciaux C01 à C05
--                               (refusés par le tableau de bord)
-- =====================================================================
do $$
declare
  v_mot_de_passe constant text := 'Makisha-local-2026';
  v_admin uuid;
  v_sup uuid;
  v_inactif uuid;
  v_c1 uuid;
  v_c2 uuid;
  v_c3 uuid;
  v_c4 uuid;
  v_c5 uuid;
  v_categorie constant uuid := gen_random_uuid();
  v_npk constant uuid := gen_random_uuid();
  v_uree constant uuid := gen_random_uuid();
  v_entrepot constant uuid := gen_random_uuid();
  v_tour1 constant uuid := gen_random_uuid();
  v_tour2 constant uuid := gen_random_uuid();
  v_liv1 constant uuid := gen_random_uuid();
  v_cmd5 constant uuid := gen_random_uuid();
  v_cmd6 constant uuid := gen_random_uuid();
  v_r1 constant uuid := gen_random_uuid();
  v_r2 constant uuid := gen_random_uuid();
  v_r3 constant uuid := gen_random_uuid();
  v_r4 constant uuid := gen_random_uuid();
  v_r5 constant uuid := gen_random_uuid();
  v_r6 constant uuid := gen_random_uuid();
  v_r7 constant uuid := gen_random_uuid();
  v_r8 constant uuid := gen_random_uuid();
  v_r9 constant uuid := gen_random_uuid();
  v_cmd1 constant uuid := gen_random_uuid();
  v_cmd2 constant uuid := gen_random_uuid();
  v_cmd3 constant uuid := gen_random_uuid();
  v_cmd4 constant uuid := gen_random_uuid();
  v_visite constant uuid := gen_random_uuid();
  v_v2 constant uuid := gen_random_uuid();
  v_v3 constant uuid := gen_random_uuid();
  v_v4 constant uuid := gen_random_uuid();
  v_v5 constant uuid := gen_random_uuid();
  v_v_hier constant uuid := gen_random_uuid();
  v_releve constant uuid := gen_random_uuid();
  -- Début des journées d'aujourd'hui : Abdoulaye (C01) et Salissou (C03).
  v_t1 constant timestamptz := now() - interval '5 hours';
  v_t3 constant timestamptz := now() - interval '6 hours';
  v_jour constant date := public.aujourdhui();
  v_mois constant date := date_trunc('month', public.aujourdhui()::timestamp)::date;
  v_annee constant text := to_char(public.aujourdhui(), 'YYYY');
  v_hier constant date := public.aujourdhui() - 1;
  v_avant_hier constant date := public.aujourdhui() - 2;
  -- Historique des ventes (rapports).
  v_h record;
  v_h_jour date;
  v_h_cmd uuid;
  v_h_mois int;
begin
  -- ------------------------------------------------------------- siège
  v_admin := public.fn_creer_compte('administrateur', 'Aïchatou Moussa', v_mot_de_passe,
    'admin@makisha.test', '90 10 00 01', p_provisoire => false);
  v_sup := public.fn_creer_compte('superviseur', 'Ibrahim Souley', v_mot_de_passe,
    'superviseur@makisha.test', '90 10 00 02', p_provisoire => false);
  v_inactif := public.fn_creer_compte('superviseur', 'Mariama Hamidou', v_mot_de_passe,
    'inactif@makisha.test', p_provisoire => false);
  update public.profiles set actif = false where id = v_inactif;

  -- ------------------------------------------------------- commerciaux
  -- Codes agent attribués dans l'ordre : C01, C02, C03, C04, C05.
  v_c1 := public.fn_creer_compte('commercial', 'Abdoulaye Issa', v_mot_de_passe, null, '90 00 00 01', 'fr', null,
    (select id from public.zones where nom = 'Niamey I'), v_sup, false);
  -- Mot de passe encore provisoire : à changer à la première connexion.
  v_c2 := public.fn_creer_compte('commercial', 'Fatouma Abdou', v_mot_de_passe, null, '90 00 00 02', 'ha', null,
    (select id from public.zones where nom = 'Mirriah'), v_sup, true);
  v_c3 := public.fn_creer_compte('commercial', 'Salissou Maman', v_mot_de_passe, null, '90 00 00 03', 'ha', null,
    (select id from public.zones where nom = 'Madarounfa'), v_sup, false);
  v_c4 := public.fn_creer_compte('commercial', 'Hamsatou Idrissa', v_mot_de_passe, null, '90 00 00 04', 'dje', null,
    (select id from public.zones where nom = 'Dosso' and niveau = 'departement'), v_admin, false);
  v_c5 := public.fn_creer_compte('commercial', 'Moctar Alassane', v_mot_de_passe, null, '90 00 00 05', 'fr', null,
    (select id from public.zones where nom = 'Tahoua' and niveau = 'departement'), v_sup, false);

  -- ---------------------------------------- un peu de matière pour la démo
  insert into public.categories_produit (id, nom) values (v_categorie, 'Engrais');
  insert into public.produits (id, code, nom, categorie_id, unite, prix_base, suivi_par_lot) values
    (v_npk, 'NPK-50', 'NPK 15-15-15 sac 50 kg', v_categorie, 'sac', 18500, false),
    (v_uree, 'UREE-50', 'Urée 46 % sac 50 kg', v_categorie, 'sac', 17000, false);

  -- Le reste du catalogue de démonstration : semences et produits de traitement.
  insert into public.categories_produit (nom) values ('Semences'), ('Produits phytosanitaires');
  insert into public.produits (code, nom, categorie_id, unite, conditionnement, prix_base, seuil_stock_bas, suivi_par_lot, actif) values
    ('DAP-50', 'DAP 18-46-0 sac 50 kg', v_categorie, 'sac', '50 kg', 21000, 20, false, true),
    ('MAIS-25', 'Semence de maïs améliorée', (select id from public.categories_produit where nom = 'Semences'), 'sac', '25 kg', 22000, 10, true, true),
    ('NIEBE-10', 'Semence de niébé', (select id from public.categories_produit where nom = 'Semences'), 'sac', '10 kg', 9500, 10, true, true),
    ('MIL-10', 'Semence de mil HKP', (select id from public.categories_produit where nom = 'Semences'), 'sac', '10 kg', 7500, 10, true, false),
    ('HERBI-1', 'Herbicide glyphosate', (select id from public.categories_produit where nom = 'Produits phytosanitaires'), 'bidon', '1 litre', 4500, 30, true, true),
    ('INSECT-1', 'Insecticide coton et maraîchage', (select id from public.categories_produit where nom = 'Produits phytosanitaires'), 'bidon', '1 litre', 5200, 30, true, true);
  update public.produits set seuil_stock_bas = 50, conditionnement = '50 kg' where id in (v_npk, v_uree);

  -- Coûts de revient (administrateur) : l'ancien coût du NPK reste pour les marges passées.
  insert into public.couts_produits (produit_id, cout_unitaire, date_debut) values
    (v_npk, 13000, v_jour - 200),
    (v_npk, 14000, v_jour - 45),
    (v_uree, 13500, v_jour - 45),
    ((select id from public.produits where code = 'DAP-50'), 16500, v_jour - 45),
    ((select id from public.produits where code = 'MAIS-25'), 17000, v_jour - 45),
    ((select id from public.produits where code = 'NIEBE-10'), 7000, v_jour - 45),
    ((select id from public.produits where code = 'HERBI-1'), 3200, v_jour - 45),
    ((select id from public.produits where code = 'INSECT-1'), 3900, v_jour - 45);

  -- Prix par palier : moins cher par quantité, et pour les revendeurs premium.
  insert into public.prix_paliers (produit_id, niveau, quantite_min, prix_unitaire, date_debut) values
    (v_npk, null, 20, 18000, v_jour - 60),
    (v_npk, null, 50, 17500, v_jour - 60),
    (v_npk, 'premium', 1, 18000, v_jour - 60),
    (v_uree, null, 20, 16500, v_jour - 60),
    ((select id from public.produits where code = 'MAIS-25'), 'premium', 1, 21000, v_jour - 60);

  -- Promotions : en cours, à venir et terminée.
  insert into public.promotions (nom, description, type, valeur, produit_id, categorie_id, niveau, zone_id, quantite_min, quantite_offerte, date_debut, date_fin) values
    ('Campagne engrais Maradi', 'Avant la saison des pluies', 'remise_pourcentage', 5, null, v_categorie, null,
     (select id from public.zones where nom = 'Maradi' and niveau = 'region'), 1, 0, v_jour - 10, v_jour + 20),
    ('10 sacs de maïs, 1 offert', null, 'gratuite', 0, (select id from public.produits where code = 'MAIS-25'), null, null, null, 10, 1, v_jour - 5, v_jour + 25),
    ('Herbicide à prix spécial', 'Pour les revendeurs actifs', 'prix_special', 4000, (select id from public.produits where code = 'HERBI-1'), null, 'actif', null, 1, 0, v_jour + 10, v_jour + 40),
    ('Remise niébé', null, 'remise_montant', 500, (select id from public.produits where code = 'NIEBE-10'), null, null, null, 5, 0, v_jour - 60, v_jour - 30);
  insert into public.entrepots (id, nom, latitude, longitude) values (v_entrepot, 'Entrepôt central Niamey', 13.4985, 2.1105);

  -- Enregistrés le mois dernier, sauf le kiosque Wadata, recruté aujourd'hui
  -- pendant une visite, et une boutique encore sans position GPS.
  insert into public.revendeurs (id, nom, telephone, zone_id, commercial_id, cree_par, plafond_credit, delai_paiement_jours, latitude, longitude, created_at) values
    (v_r1, 'Boutique Alhéri', '96 11 00 01', (select id from public.zones where nom = 'Niamey I'), v_c1, v_c1, 500000, 30, 13.5247, 2.1098, now() - interval '40 days'),
    (v_r2, 'Kiosque Wadata', '96 11 00 02', (select id from public.zones where nom = 'Niamey II'), v_c1, v_c1, 200000, 15, 13.5196, 2.1312, v_t1 + interval '110 minutes'),
    (v_r3, 'Agro Service Lazaret', '96 11 00 03', (select id from public.zones where nom = 'Niamey III'), v_c1, v_sup, 300000, 30, 13.5489, 2.1203, now() - interval '40 days'),
    (v_r4, 'Dépôt Zinder Centre', '96 11 00 04', (select id from public.zones where nom = 'Mirriah'), v_c2, v_sup, 250000, 30, 13.8069, 8.9881, now() - interval '40 days'),
    (v_r5, 'Dépôt Madarounfa Centre', '96 11 00 05', (select id from public.zones where nom = 'Madarounfa'), v_c3, v_c3, 300000, 30, 13.3067, 7.1561, now() - interval '40 days'),
    (v_r6, 'Boutique Tessaoua Agri', '96 11 00 06', (select id from public.zones where nom = 'Tessaoua'), v_c3, v_sup, 150000, 15, 13.7574, 7.9874, now() - interval '40 days'),
    (v_r7, 'Magasin Dosso Marché', '96 11 00 07', (select id from public.zones where nom = 'Dosso' and niveau = 'departement'), v_c4, v_sup, 200000, 30, 13.0490, 3.1937, now() - interval '40 days'),
    (v_r8, 'Boutique Gaya Fleuve', '96 11 00 08', (select id from public.zones where nom = 'Gaya'), v_c4, v_sup, 100000, 15, 11.8841, 3.4491, now() - interval '40 days'),
    (v_r9, 'Boutique Mirriah Marché', '96 11 00 09', (select id from public.zones where nom = 'Mirriah'), v_c2, v_sup, 100000, 15, null, null, now() - interval '20 days');

  -- Gérants, types et niveaux variés, comme dans la réalité.
  update public.revendeurs set nom_gerant = 'Hamani Moussa', niveau = 'premium' where id = v_r1;
  update public.revendeurs set nom_gerant = 'Rakia Oumarou', type_pdv = 'kiosque' where id = v_r2;
  update public.revendeurs set nom_gerant = 'Ali Garba', niveau = 'actif', type_pdv = 'demi_grossiste' where id = v_r3;
  update public.revendeurs set nom_gerant = 'Sani Maazou', niveau = 'actif', type_pdv = 'grossiste' where id = v_r4;
  update public.revendeurs set nom_gerant = 'Habsou Issoufou', niveau = 'actif', type_pdv = 'demi_grossiste' where id = v_r5;
  update public.revendeurs set nom_gerant = 'Idi Mamane', type_pdv = 'boutique' where id = v_r6;
  update public.revendeurs set nom_gerant = 'Zara Hassane', type_pdv = 'etal_marche' where id = v_r7;
  update public.revendeurs set nom_gerant = 'Boubacar Djibo', type_pdv = 'cooperative' where id = v_r8;
  update public.revendeurs set nom_gerant = 'Hadiza Sani', adresse = 'Grand marché, rangée des céréales' where id = v_r9;

  -- Stock : l'entrepôt de l'entreprise, des lots (un périmé, un qui périme
  -- bientôt), puis le chargement des commerciaux. Tout passe par des
  -- mouvements : la base en déduit le stock et les alertes (stock bas sur
  -- l'insecticide, rupture sur le niébé, tout parti chez Salissou).
  update public.entrepots
  set zone_id = (select id from public.zones where nom = 'Niamey' and niveau = 'region'),
      adresse = 'Route de l''aéroport', responsable_id = v_sup
  where id = v_entrepot;
  insert into public.lots (produit_id, numero_lot, date_fabrication, date_peremption, fournisseur)
  select p.id, x.numero, v_jour + x.fabrication, v_jour + x.peremption, x.fournisseur
  from (values
    ('MAIS-25', 'MA-2606', -200, 300, 'Semences du Sahel'),
    ('NIEBE-10', 'NI-2607', -150, 200, 'Semences du Sahel'),
    ('HERBI-1', 'HE-2512', -340, 20, 'AgroChem Afrique'),
    ('HERBI-1', 'HE-2611', -30, 330, 'AgroChem Afrique'),
    ('INSECT-1', 'IN-2511', -380, -10, 'AgroChem Afrique'),
    ('INSECT-1', 'IN-2610', -60, 290, 'AgroChem Afrique')
  ) as x(code, numero, fabrication, peremption, fournisseur)
  join public.produits p on p.code = x.code;

  insert into public.mouvements_stock (type, produit_id, lot_id, quantite, source_id, destination_id, motif, effectue_par, effectue_le)
  select x.type::public.type_mouvement, p.id, l.id, x.quantite, x.source, x.destination, x.motif, x.par,
         (v_jour + x.jour + time '09:00') at time zone 'Africa/Niamey'
  from (values
    (1, 'reception', 'NPK-50', null, 500, null::uuid, v_entrepot, null, v_sup, -30),
    (2, 'reception', 'UREE-50', null, 300, null, v_entrepot, null, v_sup, -30),
    (3, 'reception', 'DAP-50', null, 120, null, v_entrepot, null, v_sup, -30),
    (4, 'reception', 'MAIS-25', 'MA-2606', 80, null, v_entrepot, null, v_sup, -30),
    (5, 'reception', 'NIEBE-10', 'NI-2607', 10, null, v_entrepot, null, v_sup, -30),
    (6, 'reception', 'HERBI-1', 'HE-2512', 40, null, v_entrepot, null, v_sup, -30),
    (7, 'reception', 'HERBI-1', 'HE-2611', 100, null, v_entrepot, null, v_sup, -30),
    (8, 'reception', 'INSECT-1', 'IN-2511', 15, null, v_entrepot, null, v_sup, -30),
    (9, 'reception', 'INSECT-1', 'IN-2610', 10, null, v_entrepot, null, v_sup, -30),
    -- Le lot n'est pas précisé : la base sort celui qui périme le premier.
    (14, 'chargement', 'NPK-50', null, 40, v_entrepot, v_c1, null, v_sup, -5),
    (15, 'chargement', 'UREE-50', null, 20, v_entrepot, v_c1, null, v_sup, -5),
    (16, 'chargement', 'HERBI-1', null, 10, v_entrepot, v_c1, null, v_sup, -5),
    (17, 'chargement', 'NPK-50', null, 25, v_entrepot, v_c4, null, v_sup, -5),
    (18, 'chargement', 'NPK-50', null, 30, v_entrepot, v_c3, null, v_sup, -2),
    (19, 'chargement', 'NIEBE-10', null, 10, v_entrepot, v_c3, null, v_sup, -2),
    (21, 'ajustement', 'DAP-50', null, 2, v_entrepot, null, 'Inventaire : 2 sacs manquants au comptage', v_sup, -1)
  ) as x(n, type, code, lot, quantite, source, destination, motif, par, jour)
  join public.produits p on p.code = x.code
  left join public.lots l on l.produit_id = p.id and l.numero_lot = x.lot
  order by x.n;

  -- Aujourd'hui sur le terrain : une vente directe, un retour, une perte, et
  -- Salissou (C03) qui livre plus de niébé qu'il n'en a (alerte).
  insert into public.mouvements_stock (type, produit_id, quantite, source_id, destination_id, motif, effectue_par, effectue_le) values
    ('livraison', v_uree, 5, v_c1, v_r1, null, v_c1, v_t1 + interval '50 minutes'),
    ('retour', v_npk, 2, v_r3, v_c1, 'Sacs mouillés', v_c1, v_t1 + interval '150 minutes'),
    ('perte', v_uree, 1, v_c1, null, 'Sac déchiré pendant le transport', v_c1, v_t1 + interval '160 minutes'),
    ('livraison', (select id from public.produits where code = 'NIEBE-10'), 12, v_c3, v_r5, null, v_c3, v_t3 + interval '80 minutes');

  -- ------------------------------------------------- suivi du terrain
  -- Les positions et les visites ont lieu pendant une journée de travail :
  -- chaque journée est créée avant ses positions et ses visites.

  -- Fatouma (C02), avant-hier à Zinder : une visite sans résultat.
  insert into public.journees_agent (agent_id, jour, debut_le, debut_latitude, debut_longitude, fin_le, fin_latitude, fin_longitude) values
    (v_c2, v_avant_hier, (v_avant_hier + time '08:30') at time zone 'Africa/Niamey', 13.8000, 8.9800,
     (v_avant_hier + time '12:00') at time zone 'Africa/Niamey', 13.8010, 8.9810);
  insert into public.positions_gps (agent_id, evenement, latitude, longitude, precision_gps_m, batterie_pct, capture_le) values
    (v_c2, 'debut_journee', 13.8000, 8.9800, 9, 88, (v_avant_hier + time '08:30') at time zone 'Africa/Niamey'),
    (v_c2, 'arrivee_pdv', 13.8071, 8.9884, 7, 85, (v_avant_hier + time '09:15') at time zone 'Africa/Niamey'),
    (v_c2, 'intervalle', 13.8150, 8.9700, 14, 80, (v_avant_hier + time '10:30') at time zone 'Africa/Niamey'),
    (v_c2, 'fin_journee', 13.8010, 8.9810, 10, 74, (v_avant_hier + time '12:00') at time zone 'Africa/Niamey');
  insert into public.visites (revendeur_id, agent_id, objet, arrivee_le, depart_le, latitude, longitude, precision_gps_m, motif_sans_resultat, notes) values
    (v_r4, v_c2, 'recouvrement', (v_avant_hier + time '09:15') at time zone 'Africa/Niamey', (v_avant_hier + time '09:40') at time zone 'Africa/Niamey',
     13.8071, 8.9884, 7, 'pas_argent', 'Paiement promis après la vente du mil.');

  -- Abdoulaye (C01), hier à Niamey : une visite sans résultat, un relevé de stock.
  insert into public.journees_agent (agent_id, jour, debut_le, debut_latitude, debut_longitude, fin_le, fin_latitude, fin_longitude) values
    (v_c1, v_hier, (v_hier + time '08:00') at time zone 'Africa/Niamey', 13.5130, 2.1180,
     (v_hier + time '17:10') at time zone 'Africa/Niamey', 13.5131, 2.1181);
  insert into public.positions_gps (agent_id, evenement, latitude, longitude, precision_gps_m, batterie_pct, capture_le) values
    (v_c1, 'debut_journee', 13.5130, 2.1180, 8, 95, (v_hier + time '08:00') at time zone 'Africa/Niamey'),
    (v_c1, 'intervalle', 13.5190, 2.1130, 12, 93, (v_hier + time '08:30') at time zone 'Africa/Niamey'),
    (v_c1, 'arrivee_pdv', 13.5246, 2.1097, 6, 91, (v_hier + time '09:10') at time zone 'Africa/Niamey'),
    (v_c1, 'intervalle', 13.5300, 2.1200, 15, 86, (v_hier + time '10:30') at time zone 'Africa/Niamey'),
    (v_c1, 'arrivee_pdv', 13.5488, 2.1201, 7, 82, (v_hier + time '11:20') at time zone 'Africa/Niamey'),
    (v_c1, 'intervalle', 13.5260, 2.1150, 10, 70, (v_hier + time '14:00') at time zone 'Africa/Niamey'),
    (v_c1, 'fin_journee', 13.5131, 2.1181, 9, 61, (v_hier + time '17:10') at time zone 'Africa/Niamey');
  insert into public.visites (revendeur_id, agent_id, objet, arrivee_le, depart_le, latitude, longitude, precision_gps_m, motif_sans_resultat, notes) values
    (v_r1, v_c1, 'commande', (v_hier + time '09:10') at time zone 'Africa/Niamey', (v_hier + time '09:25') at time zone 'Africa/Niamey',
     13.5246, 2.1097, 6, 'stock_suffisant', 'Il reste 12 sacs de NPK ; repasser la semaine prochaine.');
  insert into public.visites (id, revendeur_id, agent_id, objet, arrivee_le, latitude, longitude, precision_gps_m) values
    (v_v_hier, v_r3, v_c1, 'suivi', (v_hier + time '11:20') at time zone 'Africa/Niamey', 13.5488, 2.1201, 7);
  insert into public.releves_stock (id, revendeur_id, agent_id, visite_id, releve_le) values
    (v_releve, v_r3, v_c1, v_v_hier, (v_hier + time '11:35') at time zone 'Africa/Niamey');
  insert into public.releve_stock_lignes (releve_id, produit_id, quantite) values (v_releve, v_npk, 8), (v_releve, v_uree, 3);
  update public.visites set depart_le = (v_hier + time '11:50') at time zone 'Africa/Niamey' where id = v_v_hier;

  -- Abdoulaye (C01), aujourd'hui : journée en cours, trois visites dont une
  -- pointée trop loin du point de vente (alerte pour le siège).
  insert into public.journees_agent (agent_id, debut_le, debut_latitude, debut_longitude) values (v_c1, v_t1, 13.5130, 2.1180);
  insert into public.positions_gps (agent_id, evenement, latitude, longitude, precision_gps_m, batterie_pct, capture_le) values
    (v_c1, 'debut_journee', 13.5130, 2.1180, 8, 92, v_t1),
    (v_c1, 'intervalle', 13.5180, 2.1140, 11, 90, v_t1 + interval '15 minutes'),
    (v_c1, 'arrivee_pdv', 13.5249, 2.1101, 6, 88, v_t1 + interval '40 minutes'),
    (v_c1, 'vente', 13.5248, 2.1100, 6, 87, v_t1 + interval '55 minutes'),
    (v_c1, 'paiement', 13.5248, 2.1100, 7, 87, v_t1 + interval '60 minutes'),
    (v_c1, 'intervalle', 13.5225, 2.1210, 14, 84, v_t1 + interval '80 minutes'),
    (v_c1, 'arrivee_pdv', 13.5197, 2.1313, 5, 82, v_t1 + interval '105 minutes'),
    (v_c1, 'intervalle', 13.5300, 2.1250, 12, 78, v_t1 + interval '150 minutes'),
    (v_c1, 'arrivee_pdv', 13.5450, 2.1180, 9, 74, v_t1 + interval '190 minutes'),
    (v_c1, 'intervalle', 13.5380, 2.1230, 13, 71, v_t1 + interval '225 minutes'),
    (v_c1, 'intervalle', 13.5350, 2.1210, 11, 69, now() - interval '50 minutes'),
    (v_c1, 'intervalle', 13.5330, 2.1190, 10, 66, now() - interval '20 minutes');
  insert into public.visites (id, revendeur_id, agent_id, objet, arrivee_le, latitude, longitude, precision_gps_m) values
    (v_visite, v_r1, v_c1, 'commande', v_t1 + interval '40 minutes', 13.5249, 2.1101, 6);
  insert into public.visites (id, revendeur_id, agent_id, objet, arrivee_le, depart_le, latitude, longitude, precision_gps_m, notes) values
    (v_v2, v_r2, v_c1, 'prospection', v_t1 + interval '105 minutes', v_t1 + interval '125 minutes', 13.5197, 2.1313, 5,
     'Nouveau kiosque : première commande prévue la semaine prochaine.');
  insert into public.visites (id, revendeur_id, agent_id, objet, arrivee_le, depart_le, latitude, longitude, precision_gps_m,
                              justification, photo_url, motif_sans_resultat, notes) values
    (v_v3, v_r3, v_c1, 'recouvrement', v_t1 + interval '190 minutes', v_t1 + interval '210 minutes', 13.5450, 2.1180, 9,
     'La rue du marché était fermée, j''ai attendu au carrefour.', '/demo/photo-boutique.svg', 'gerant_absent', 'Le gérant revient demain.');

  -- Salissou (C03), aujourd'hui : journée terminée, de Madarounfa à Tessaoua,
  -- avec une visite sans GPS (alerte pour le siège).
  insert into public.journees_agent (agent_id, debut_le, debut_latitude, debut_longitude, fin_le, fin_latitude, fin_longitude) values
    (v_c3, v_t3, 13.3100, 7.1500, now() - interval '90 minutes', 13.7560, 7.9850);
  insert into public.positions_gps (agent_id, evenement, latitude, longitude, precision_gps_m, batterie_pct, capture_le) values
    (v_c3, 'debut_journee', 13.3100, 7.1500, 10, 97, v_t3),
    (v_c3, 'arrivee_pdv', 13.3069, 7.1563, 6, 95, v_t3 + interval '60 minutes'),
    (v_c3, 'vente', 13.3068, 7.1562, 6, 94, v_t3 + interval '75 minutes'),
    (v_c3, 'intervalle', 13.4200, 7.4000, 25, 90, v_t3 + interval '120 minutes'),
    (v_c3, 'intervalle', 13.6000, 7.7500, 30, 85, v_t3 + interval '165 minutes'),
    (v_c3, 'fin_journee', 13.7560, 7.9850, 12, 71, now() - interval '90 minutes');
  insert into public.visites (id, revendeur_id, agent_id, objet, arrivee_le, latitude, longitude, precision_gps_m) values
    (v_v4, v_r5, v_c3, 'commande', v_t3 + interval '60 minutes', 13.3069, 7.1563, 6);
  insert into public.visites (id, revendeur_id, agent_id, objet, arrivee_le, depart_le, justification, photo_url, motif_sans_resultat, notes) values
    (v_v5, v_r6, v_c3, 'suivi', now() - interval '150 minutes', now() - interval '130 minutes',
     'Le GPS du téléphone ne trouvait pas de signal.', '/demo/photo-boutique.svg', 'refus', 'Le gérant préfère attendre la fin des récoltes.');

  -- Commandes : les totaux sont calculés par la base à partir des lignes.
  insert into public.commandes (id, numero, revendeur_id, agent_id, visite_id, date_commande, saisie_le, latitude, longitude) values
    (v_cmd1, 'C01-' || v_annee || '-00001', v_r1, v_c1, v_visite, v_jour, v_t1 + interval '55 minutes', 13.5248, 2.1100),
    (v_cmd2, 'C01-' || v_annee || '-00002', v_r3, v_c1, null, greatest(v_mois, v_jour - 3),
     (greatest(v_mois, v_jour - 3) + time '10:00') at time zone 'Africa/Niamey', null, null),
    (v_cmd3, 'C03-' || v_annee || '-00001', v_r5, v_c3, v_v4, v_jour, v_t3 + interval '75 minutes', 13.3068, 7.1562);
  insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) values
    (v_cmd1, v_npk, 20, 18500), (v_cmd1, v_uree, 10, 17000),
    (v_cmd2, v_npk, 15, 18500),
    (v_cmd3, v_uree, 12, 17000);

  -- Espèces encaissées, pas encore reversées au siège.
  insert into public.paiements (revendeur_id, montant, mode_code, encaisse_par, encaisse_le, visite_id, latitude, longitude) values
    (v_r1, 100000, 'especes', v_c1, v_t1 + interval '60 minutes', v_visite, 13.5248, 2.1100),
    (v_r7, 35000, 'especes', v_c4, now(), null, null, null);

  -- D'autres commandes, pour voir tous les états : un devis, une commande
  -- saisie au bureau en préparation, une commande annulée.
  insert into public.commandes (numero, type, statut, revendeur_id, agent_id, date_commande, saisie_le, notes) values
    ('C03-' || v_annee || '-00002', 'prevente', 'devis', v_r6, v_c3, v_jour, now() - interval '135 minutes', 'Devis demandé par le gérant'),
    (null, 'prevente', 'confirmee', v_r9, v_c2, v_jour - 1, (v_jour - 1 + time '15:00') at time zone 'Africa/Niamey', 'Commande reçue par téléphone'),
    ('C01-' || v_annee || '-00003', 'prevente', 'confirmee', v_r2, v_c1, v_jour, v_t1 + interval '120 minutes', null);
  insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire)
  select c.id, p.id, x.quantite, 0
  from (values
    ('C03-' || v_annee || '-00002', 'NPK-50', 10), ('C03-' || v_annee || '-00002', 'MAIS-25', 12),
    ('C01-' || v_annee || '-00003', 'HERBI-1', 6)
  ) as x(numero, code, quantite)
  join public.commandes c on c.numero = x.numero
  join public.produits p on p.code = x.code;
  insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire)
  select c.id, p.id, 30, 0 from public.commandes c, public.produits p
  where c.revendeur_id = v_r9 and p.code = 'UREE-50';
  update public.commandes set statut = 'en_preparation' where revendeur_id = v_r9;
  update public.commandes set statut = 'annulee', motif_annulation = 'Le gérant préfère attendre la paie de fin de mois'
  where numero = 'C01-' || v_annee || '-00003';

  -- Une facture en retard (Dosso) et un revendeur suspendu (Gaya) : toutes
  -- les couleurs de la carte sont représentées.
  insert into public.commandes (id, numero, revendeur_id, agent_id, date_commande, date_echeance, saisie_le) values
    (v_cmd4, 'C04-' || to_char(v_jour - 45, 'YYYY') || '-00001', v_r7, v_c4, v_jour - 45, v_jour - 15,
     (v_jour - 45 + time '10:00') at time zone 'Africa/Niamey');
  insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) values (v_cmd4, v_npk, 5, 18500);

  -- Qui a saisi quoi : le commercial sur le terrain, le superviseur au bureau.
  update public.commandes set cree_par = case when numero like 'S-%' then v_sup else agent_id end;
  update public.commandes set annulee_par = v_sup where statut = 'annulee';

  -- Tournées : celle d'Abdoulaye (C01) aujourd'hui, en cours, avec une
  -- livraison prouvée et un arrêt sauté ; celle de Salissou (C03) demain,
  -- pas encore chargée ; et une livraison échouée hier, à replanifier.
  insert into public.tournees (id, nom, jour, agent_id, entrepot_id, vehicule, cree_par) values
    (v_tour1, 'Niamey rive gauche', v_jour, v_c1, v_entrepot, 'Tricycle NE-4521', v_sup),
    (v_tour2, 'Maradi sud', v_jour + 1, v_c3, v_entrepot, 'Pick-up NE-2210', v_sup);
  insert into public.tournee_arrets (tournee_id, revendeur_id, ordre, objet, commande_id) values
    (v_tour1, v_r1, 1, 'commande', null),
    (v_tour1, v_r2, 2, 'prospection', null),
    (v_tour1, v_r3, 3, 'livraison', v_cmd2),
    (v_tour1, v_r1, 4, 'recouvrement', null),
    (v_tour2, v_r5, 1, 'livraison', v_cmd3),
    (v_tour2, v_r6, 2, 'recouvrement', null);
  insert into public.livraisons (id, commande_id, revendeur_id, tournee_id, chargee_le) values
    (v_liv1, v_cmd2, v_r3, v_tour1, (v_jour - 1 + time '17:00') at time zone 'Africa/Niamey');
  insert into public.livraisons (commande_id, revendeur_id, tournee_id) values (v_cmd3, v_r5, v_tour2);

  update public.tournees set statut = 'en_cours', debut_le = v_t1 where id = v_tour1;
  update public.tournee_arrets a set statut = 'fait', visite_id = x.visite, fait_le = x.le, updated_at = x.le
  from (values (1, v_visite, v_t1 + interval '40 minutes'), (2, v_v2, v_t1 + interval '105 minutes'),
               (3, v_v3, v_t1 + interval '190 minutes')) as x(ordre, visite, le)
  where a.tournee_id = v_tour1 and a.ordre = x.ordre;
  update public.tournee_arrets
  set statut = 'saute', motif_saut = 'gerant_absent', note = 'Repasser demain matin pour l''encaissement',
      fait_le = v_t1 + interval '240 minutes', updated_at = v_t1 + interval '240 minutes'
  where tournee_id = v_tour1 and ordre = 4;
  -- Le bon signé, photographié : la base sort les 15 sacs du stock d'Abdoulaye.
  update public.livraisons
  set statut = 'livree', livree_le = v_t1 + interval '200 minutes', visite_id = v_v3,
      nom_receptionnaire = 'Ali Garba', photo_url = '/demo/bon-livraison-signe.svg',
      latitude = 13.5451, longitude = 2.1181, precision_gps_m = 8
  where id = v_liv1;

  insert into public.livraisons (commande_id, revendeur_id, livreur_id, date_prevue, statut, motif_echec, notes)
  select c.id, c.revendeur_id, v_c2, v_hier, 'echouee', 'Boutique fermée à notre arrivée', 'Le voisin dit que la gérante est au marché de Zinder'
  from public.commandes c where c.numero like 'S-%';

  -- Paiements : deux vieilles créances (Zinder, Gaya), des encaissements à
  -- valider (dont un Airtel Money avec la photo du reçu), un confirmé au
  -- bureau, un rejeté ; puis la base prépare les relances du jour.
  insert into public.commandes (id, numero, revendeur_id, agent_id, date_commande, saisie_le) values
    (v_cmd5, 'C02-' || to_char(v_jour - 100, 'YYYY') || '-00001', v_r4, v_c2, v_jour - 100, (v_jour - 100 + time '10:00') at time zone 'Africa/Niamey'),
    (v_cmd6, 'C04-' || to_char(v_jour - 130, 'YYYY') || '-00002', v_r8, v_c4, v_jour - 130, (v_jour - 130 + time '11:00') at time zone 'Africa/Niamey');
  insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) values
    (v_cmd5, v_npk, 20, 0), (v_cmd6, v_uree, 10, 0);
  -- Livrées il y a longtemps, depuis l'entrepôt, bon signé à l'appui.
  insert into public.livraisons (commande_id, revendeur_id, statut, date_prevue, livree_le, nom_receptionnaire, photo_url) values
    (v_cmd5, v_r4, 'livree', v_jour - 98, (v_jour - 98 + time '14:00') at time zone 'Africa/Niamey', 'Sani Maazou', '/demo/bon-livraison-signe.svg'),
    (v_cmd6, v_r8, 'livree', v_jour - 128, (v_jour - 128 + time '15:00') at time zone 'Africa/Niamey', 'Boubacar Djibo', '/demo/bon-livraison-signe.svg');

  insert into public.paiements (revendeur_id, montant, mode_code, reference_transaction, recu_url, encaisse_par, encaisse_le, statut, valide_par, valide_le, motif_rejet, notes) values
    (v_r5, 150000, 'airtel_money', 'AM261218.4471.C03', '/demo/recu-airtel.svg', v_c3, v_t3 + interval '85 minutes',
     'en_attente', null, null, null, null),
    (v_r3, 100000, 'orange_money', 'OM-88213904', null, v_sup, (v_hier + time '16:10') at time zone 'Africa/Niamey',
     'confirme', v_sup, (v_hier + time '16:10') at time zone 'Africa/Niamey', null, 'Payé par le gérant au bureau'),
    (v_r9, 200000, 'moov_money', 'MV-552190', '/demo/recu-airtel.svg', v_c2, (v_avant_hier + time '10:30') at time zone 'Africa/Niamey',
     'rejete', v_sup, (v_hier + time '09:00') at time zone 'Africa/Niamey', 'Référence introuvable chez Moov Money', null),
    (v_r4, 120000, 'especes', null, null, v_sup, (v_jour - 60 + time '09:30') at time zone 'Africa/Niamey',
     'confirme', v_sup, (v_jour - 60 + time '09:30') at time zone 'Africa/Niamey', null, null);
  -- Chaque encaissement est réparti sur les commandes les plus anciennes.
  perform public.imputer_paiement(p.id) from public.paiements p where p.deleted_at is null and p.statut <> 'rejete';

  -- Relances déjà faites : un message envoyé, un appel sans réponse.
  insert into public.relances (revendeur_id, commande_id, canal, destinataire, message, statut, planifiee_le, envoyee_le, erreur, cree_par)
  select c.revendeur_id, c.id, x.canal::public.canal_relance, r.telephone, public.message_relance(c.id, false), x.statut::public.statut_relance,
         now() - make_interval(days => x.jours), case when x.statut = 'envoyee' then now() - make_interval(days => x.jours) end, x.erreur, v_sup
  from (values (v_cmd4, 'whatsapp', 'envoyee', 10, null), (v_cmd6, 'appel', 'echouee', 3, 'Pas de réponse, rappeler')) as x(commande, canal, statut, jours, erreur)
  join public.commandes c on c.id = x.commande
  join public.revendeurs r on r.id = c.revendeur_id;
  perform public.fn_planifier_relances();
  update public.revendeurs set statut = 'suspendu' where id = v_r8;

  -- Deux ans de ventes livrées et payées, pour les rapports (saisonnalité,
  -- prévision) : engrais et semences partent avant et pendant les pluies,
  -- les produits de traitement pendant l'hivernage. Les douze derniers
  -- mois, 20 % de plus que l'année d'avant. Commandes datées d'au moins
  -- deux mois, toutes réglées : pas de créance ni d'alerte en plus.
  update public.revendeurs set created_at = now() - interval '26 months' where id in (v_r1, v_r3, v_r5, v_r7);
  -- Coûts de revient d'il y a deux ans (8 % de moins), pour les marges passées.
  insert into public.couts_produits (produit_id, cout_unitaire, date_debut)
  select k.produit_id, round(k.cout_unitaire * .92, -2), v_jour - 800
  from public.couts_produits k where k.date_debut = v_jour - 45;
  alter table public.commandes disable trigger trg_surveiller_credit;
  for v_h in
    select m, x.rev, x.agent, x.rang, x.produits, pr.code_agent
    from generate_series(2, 24) m
    cross join (values
      (v_r1, v_c1, 0, '{"UREE-50": 10, "NPK-50": 8, "HERBI-1": 6}'::jsonb),
      (v_r3, v_c1, 1, '{"NPK-50": 6, "DAP-50": 4, "NIEBE-10": 3}'::jsonb),
      (v_r5, v_c3, 2, '{"UREE-50": 8, "NIEBE-10": 6, "INSECT-1": 4}'::jsonb),
      (v_r7, v_c4, 3, '{"NPK-50": 5, "MAIS-25": 4, "HERBI-1": 3}'::jsonb)
    ) as x(rev, agent, rang, produits)
    join public.profiles pr on pr.id = x.agent
  loop
    v_h_jour := (v_mois - make_interval(months => v_h.m))::date + 8 + 3 * v_h.rang;
    v_h_mois := extract(month from v_h_jour)::int;
    v_h_cmd := gen_random_uuid();
    insert into public.commandes (id, numero, revendeur_id, agent_id, date_commande, saisie_le)
    values (v_h_cmd, v_h.code_agent || '-' || to_char(v_h_jour, 'YYYY') || '-' || lpad((100 + 4 * v_h.m + v_h.rang)::text, 5, '0'),
            v_h.rev, v_h.agent, v_h_jour, v_h_jour + time '10:00');
    insert into public.commande_lignes (commande_id, produit_id, quantite)
    select v_h_cmd, p.id, q.quantite
    from jsonb_each_text(v_h.produits) as e(code, base)
    join public.produits p on p.code = e.code
    cross join lateral (
      select ceil(e.base::numeric
        * case
            when e.code in ('UREE-50', 'NPK-50', 'DAP-50') then (array[.2, .2, .3, .5, 1, 1.6, 1.5, .9, .4, .3, .3, .4])[v_h_mois]
            when e.code in ('NIEBE-10', 'MAIS-25') then (array[0, 0, .1, .3, 1.2, 1.5, .6, .1, 0, 0, 0, 0])[v_h_mois]
            else (array[.1, .1, .1, .2, .4, 1, 1.3, 1.2, .8, .4, .2, .1])[v_h_mois]
          end
        * case when v_h.m > 12 then 1 else 1.2 end) as quantite
    ) q
    where q.quantite > 0;
    if not found then
      delete from public.commandes where id = v_h_cmd;
      continue;
    end if;
    update public.commandes set statut = 'livree' where id = v_h_cmd;
    insert into public.paiements (revendeur_id, montant, mode_code, statut, encaisse_le, notes)
    select v_h.rev, c.montant_total, 'especes', 'confirme', v_h_jour + 15 + time '11:00', 'Historique'
    from public.commandes c where c.id = v_h_cmd;
    insert into public.paiement_affectations (paiement_id, commande_id, montant)
    select p.id, v_h_cmd, p.montant from public.paiements p
    where p.revendeur_id = v_h.rev and p.notes = 'Historique'
      and not exists (select 1 from public.paiement_affectations a where a.paiement_id = p.id);
  end loop;
  alter table public.commandes enable trigger trg_surveiller_credit;

  -- Revendeurs sans commande depuis 30 jours ou plus : alerte « inactif ».
  perform public.fn_surveiller_inactifs();

  -- Les visites avec commande ou encaissement se terminent après ceux-ci.
  update public.visites set depart_le = v_t1 + interval '65 minutes' where id = v_visite;
  update public.visites set depart_le = v_t3 + interval '90 minutes' where id = v_v4;

  -- Objectifs du mois.
  insert into public.objectifs_commerciaux (commercial_id, mois, chiffre_affaires, visites, nouveaux_revendeurs, fixe_par) values
    (v_c1, v_mois, 1500000, 60, 5, v_sup),
    (v_c3, v_mois, 1000000, 50, 4, v_sup);

  -- Un commercial désactivé (avec du stock, des espèces et des revendeurs
  -- encore à son nom) et un autre à la corbeille.
  update public.profiles set actif = false where id = v_c4;
  update public.profiles set actif = false, deleted_at = now() where id = v_c5;
end $$;
