-- =====================================================================
-- MAKISHA — 1/3 : tables, automatismes et vues
-- =====================================================================
-- Conventions
--   • Les id (uuid) peuvent être créés sur le téléphone : une vente saisie
--     hors ligne garde le même id après synchronisation (pas de doublon).
--   • created_at / updated_at / deleted_at : la synchronisation s'appuie sur
--     updated_at ; on ne supprime pas, on renseigne deleted_at.
--   • Montants en FCFA.
--   • Stock : l'id d'un emplacement EST l'id de l'entrepôt, du commercial ou
--     du revendeur. Le téléphone le connaît donc sans appeler le serveur.
-- =====================================================================

create or replace function public.aujourdhui() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Africa/Niamey')::date
$$;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.role_utilisateur as enum ('administrateur', 'superviseur', 'commercial', 'revendeur');
create type public.langue_app as enum ('fr', 'ha', 'dje'); -- français, haoussa, zarma
create type public.niveau_zone as enum ('region', 'departement', 'commune', 'quartier');
create type public.type_pdv as enum ('boutique', 'kiosque', 'etal_marche', 'demi_grossiste', 'grossiste', 'cooperative', 'autre');
create type public.statut_revendeur as enum ('actif', 'inactif', 'suspendu');
create type public.niveau_revendeur as enum ('nouveau', 'actif', 'premium');
create type public.type_promotion as enum ('remise_pourcentage', 'remise_montant', 'prix_special', 'gratuite');
create type public.type_emplacement as enum ('entrepot', 'agent', 'revendeur');
create type public.type_mouvement as enum ('reception', 'transfert', 'chargement', 'dechargement', 'livraison', 'retour', 'perte', 'peremption', 'ajustement');
create type public.evenement_gps as enum ('debut_journee', 'arrivee_pdv', 'vente', 'livraison', 'paiement', 'intervalle', 'fin_journee');
create type public.objet_visite as enum ('prospection', 'commande', 'livraison', 'recouvrement', 'suivi');
create type public.type_commande as enum ('prevente', 'vente_directe');
create type public.statut_commande as enum ('devis', 'confirmee', 'en_preparation', 'en_livraison', 'livree', 'annulee');
create type public.statut_paiement_commande as enum ('impaye', 'partiel', 'paye');
create type public.type_document as enum ('devis', 'bon_livraison', 'facture', 'recu');
create type public.statut_tournee as enum ('planifiee', 'en_cours', 'terminee', 'annulee');
create type public.statut_arret as enum ('prevu', 'fait', 'saute');
create type public.statut_livraison as enum ('planifiee', 'en_cours', 'livree', 'partielle', 'echouee', 'annulee');
create type public.type_mode_paiement as enum ('especes', 'mobile_money', 'transfert', 'autre');
create type public.statut_paiement as enum ('en_attente', 'confirme', 'rejete');
create type public.canal_relance as enum ('sms', 'whatsapp', 'appel');
create type public.statut_relance as enum ('planifiee', 'envoyee', 'echouee', 'annulee');
create type public.type_alerte as enum ('revendeur_inactif', 'stock_bas', 'rupture', 'impaye', 'peremption_proche');
create type public.gravite_alerte as enum ('info', 'attention', 'critique');
create type public.statut_alerte as enum ('ouverte', 'vue', 'resolue');

-- ---------------------------------------------------------------------
-- 1. Zones et utilisateurs
-- ---------------------------------------------------------------------
-- Arbre : région → département → commune → quartier (tout le Niger).
create table public.zones (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.zones (id) on delete restrict,
  niveau public.niveau_zone not null,
  nom text not null,
  code text unique,
  latitude double precision,
  longitude double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique nulls not distinct (parent_id, nom)
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nom_complet text not null,
  telephone text,
  -- Rôle le moins puissant par défaut : c'est l'administrateur qui l'élève.
  role public.role_utilisateur not null default 'revendeur',
  langue public.langue_app not null default 'fr',
  code_agent text unique, -- préfixe des numéros créés hors ligne, ex. C07
  superviseur_id uuid references public.profiles (id) on delete set null,
  zone_id uuid references public.zones (id) on delete set null,
  revendeur_id uuid, -- compte d'un revendeur (clé ajoutée plus bas)
  photo_url text,
  -- Un nouveau compte ne voit rien tant que l'administrateur ne l'a pas activé.
  actif boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------------------------------------------------------------------
-- 2. Revendeurs (points de vente)
-- ---------------------------------------------------------------------
create table public.revendeurs (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  nom text not null,
  nom_gerant text,
  telephone text not null,
  telephone_2 text,
  type_pdv public.type_pdv not null default 'boutique',
  zone_id uuid references public.zones (id) on delete set null,
  adresse text,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  precision_gps_m real,
  statut public.statut_revendeur not null default 'actif',
  niveau public.niveau_revendeur not null default 'nouveau',
  plafond_credit numeric(14, 2) not null default 0 check (plafond_credit >= 0),
  delai_paiement_jours integer not null default 0 check (delai_paiement_jours >= 0),
  commercial_id uuid references public.profiles (id) on delete set null,
  langue public.langue_app not null default 'fr', -- langue des SMS / WhatsApp
  photo_url text,
  notes text,
  cree_par uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.profiles
  add constraint profiles_revendeur_id_fkey
  foreign key (revendeur_id) references public.revendeurs (id) on delete set null;

-- ---------------------------------------------------------------------
-- 3. Produits, prix et promotions
-- ---------------------------------------------------------------------
create table public.categories_produit (
  id uuid primary key default gen_random_uuid(),
  nom text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.produits (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  nom text not null,
  traductions jsonb not null default '{}'::jsonb, -- {"ha": "...", "dje": "..."}
  categorie_id uuid references public.categories_produit (id) on delete set null,
  unite text not null default 'unité', -- sac, carton, kg, litre…
  conditionnement text,
  prix_base numeric(14, 2) not null check (prix_base >= 0),
  seuil_stock_bas numeric(14, 3) not null default 0 check (seuil_stock_bas >= 0),
  suivi_par_lot boolean not null default true,
  image_url text,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Coûts de revient : table à part, visible du siège uniquement (marges).
create table public.couts_produits (
  id uuid primary key default gen_random_uuid(),
  produit_id uuid not null references public.produits (id) on delete cascade,
  cout_unitaire numeric(14, 2) not null check (cout_unitaire >= 0),
  date_debut date not null default public.aujourdhui(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (produit_id, date_debut)
);

-- Prix par palier : selon la quantité ET/OU le niveau du revendeur.
create table public.prix_paliers (
  id uuid primary key default gen_random_uuid(),
  produit_id uuid not null references public.produits (id) on delete cascade,
  niveau public.niveau_revendeur, -- vide = tous les niveaux
  quantite_min numeric(14, 3) not null default 1 check (quantite_min > 0),
  prix_unitaire numeric(14, 2) not null check (prix_unitaire >= 0),
  date_debut date not null default public.aujourdhui(),
  date_fin date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (date_fin is null or date_fin >= date_debut)
);

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  description text,
  type public.type_promotion not null,
  valeur numeric(14, 2) not null default 0 check (valeur >= 0), -- %, montant ou prix spécial
  produit_id uuid references public.produits (id) on delete cascade,
  categorie_id uuid references public.categories_produit (id) on delete cascade,
  niveau public.niveau_revendeur,
  zone_id uuid references public.zones (id) on delete set null,
  quantite_min numeric(14, 3) not null default 1 check (quantite_min > 0),
  quantite_offerte numeric(14, 3) not null default 0 check (quantite_offerte >= 0),
  date_debut date not null,
  date_fin date not null,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (date_fin >= date_debut),
  check (type <> 'remise_pourcentage' or valeur <= 100)
);

-- ---------------------------------------------------------------------
-- 4. Entrepôts, emplacements de stock et lots
-- ---------------------------------------------------------------------
create table public.entrepots (
  id uuid primary key default gen_random_uuid(),
  nom text not null unique,
  zone_id uuid references public.zones (id) on delete set null,
  adresse text,
  latitude double precision,
  longitude double precision,
  responsable_id uuid references public.profiles (id) on delete set null,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Les 3 niveaux de stock : central (entrepôt), embarqué (commercial), livré (revendeur).
-- Lignes créées automatiquement (voir les déclencheurs).
create table public.emplacements (
  id uuid primary key,
  type public.type_emplacement not null,
  created_at timestamptz not null default now()
);

create table public.lots (
  id uuid primary key default gen_random_uuid(),
  produit_id uuid not null references public.produits (id) on delete restrict,
  numero_lot text not null,
  date_fabrication date,
  date_peremption date,
  fournisseur text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (produit_id, numero_lot)
);

-- ---------------------------------------------------------------------
-- 5. Terrain : journées, visites, positions GPS
-- ---------------------------------------------------------------------
create table public.journees_agent (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles (id) on delete cascade,
  jour date not null default public.aujourdhui(),
  debut_le timestamptz not null default now(),
  debut_latitude double precision,
  debut_longitude double precision,
  fin_le timestamptz,
  fin_latitude double precision,
  fin_longitude double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (agent_id, jour)
);

create table public.visites (
  id uuid primary key default gen_random_uuid(),
  revendeur_id uuid not null references public.revendeurs (id) on delete cascade,
  agent_id uuid not null references public.profiles (id) on delete cascade,
  journee_id uuid references public.journees_agent (id) on delete set null,
  objet public.objet_visite not null default 'suivi',
  arrivee_le timestamptz not null default now(),
  depart_le timestamptz,
  latitude double precision,
  longitude double precision,
  precision_gps_m real,
  distance_pdv_m real, -- écart entre le GPS du téléphone et celui du revendeur
  notes text,
  photo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Une ligne par événement clé (pas de suivi continu : économie de batterie).
create table public.positions_gps (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.profiles (id) on delete cascade,
  evenement public.evenement_gps not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  precision_gps_m real,
  batterie_pct smallint check (batterie_pct between 0 and 100),
  visite_id uuid references public.visites (id) on delete set null,
  capture_le timestamptz not null default now(), -- heure sur le téléphone
  created_at timestamptz not null default now() -- heure d'arrivée au serveur
);

-- ---------------------------------------------------------------------
-- 6. Ventes et commandes
-- ---------------------------------------------------------------------
create table public.commandes (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique, -- ex. C07-2026-00123 (créé sur le téléphone)
  type public.type_commande not null default 'prevente',
  statut public.statut_commande not null default 'confirmee',
  revendeur_id uuid not null references public.revendeurs (id) on delete restrict,
  agent_id uuid references public.profiles (id) on delete set null,
  visite_id uuid references public.visites (id) on delete set null,
  entrepot_id uuid references public.entrepots (id) on delete set null,
  date_commande date not null default public.aujourdhui(),
  date_livraison_souhaitee date,
  date_echeance date,
  -- Les 4 montants sont calculés par la base, jamais saisis.
  montant_brut numeric(14, 2) not null default 0,
  montant_remise numeric(14, 2) not null default 0,
  montant_total numeric(14, 2) not null default 0,
  montant_paye numeric(14, 2) not null default 0,
  statut_paiement public.statut_paiement_commande generated always as (
    case
      when montant_paye <= 0 then 'impaye'::public.statut_paiement_commande
      when montant_paye < montant_total then 'partiel'::public.statut_paiement_commande
      else 'paye'::public.statut_paiement_commande
    end
  ) stored,
  latitude double precision,
  longitude double precision,
  notes text,
  saisie_le timestamptz not null default now(), -- heure sur le téléphone
  cree_par uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.commande_lignes (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references public.commandes (id) on delete cascade,
  produit_id uuid not null references public.produits (id) on delete restrict,
  lot_id uuid references public.lots (id) on delete set null,
  quantite numeric(14, 3) not null check (quantite > 0),
  quantite_gratuite numeric(14, 3) not null default 0 check (quantite_gratuite >= 0),
  prix_unitaire numeric(14, 2) not null check (prix_unitaire >= 0),
  remise numeric(14, 2) not null default 0 check (remise >= 0),
  promotion_id uuid references public.promotions (id) on delete set null,
  montant_ligne numeric(14, 2) generated always as (round(quantite * prix_unitaire - remise, 2)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (remise <= quantite * prix_unitaire)
);

-- ---------------------------------------------------------------------
-- 7. Tournées et livraisons
-- ---------------------------------------------------------------------
create table public.tournees (
  id uuid primary key default gen_random_uuid(),
  nom text,
  jour date not null,
  agent_id uuid not null references public.profiles (id) on delete cascade,
  entrepot_id uuid references public.entrepots (id) on delete set null,
  vehicule text,
  statut public.statut_tournee not null default 'planifiee',
  debut_le timestamptz,
  fin_le timestamptz,
  cree_par uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.tournee_arrets (
  id uuid primary key default gen_random_uuid(),
  tournee_id uuid not null references public.tournees (id) on delete cascade,
  revendeur_id uuid not null references public.revendeurs (id) on delete cascade,
  ordre integer not null,
  objet public.objet_visite not null default 'suivi',
  commande_id uuid references public.commandes (id) on delete set null,
  visite_id uuid references public.visites (id) on delete set null,
  statut public.statut_arret not null default 'prevu',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.livraisons (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references public.commandes (id) on delete cascade,
  tournee_id uuid references public.tournees (id) on delete set null,
  revendeur_id uuid not null references public.revendeurs (id) on delete restrict,
  livreur_id uuid references public.profiles (id) on delete set null,
  statut public.statut_livraison not null default 'planifiee',
  date_prevue date,
  livree_le timestamptz,
  latitude double precision,
  longitude double precision,
  precision_gps_m real,
  nom_receptionnaire text,
  signature_url text,
  photo_url text,
  motif_echec text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Pas de livraison validée sans preuve (signature ou photo).
  constraint livraisons_preuve_obligatoire
    check (statut not in ('livree', 'partielle') or signature_url is not null or photo_url is not null)
);

create table public.livraison_lignes (
  id uuid primary key default gen_random_uuid(),
  livraison_id uuid not null references public.livraisons (id) on delete cascade,
  commande_ligne_id uuid references public.commande_lignes (id) on delete set null,
  produit_id uuid not null references public.produits (id) on delete restrict,
  lot_id uuid references public.lots (id) on delete set null,
  quantite numeric(14, 3) not null check (quantite > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------------------------------------------------------------------
-- 8. Mouvements de stock (journal non modifiable) et relevés
-- ---------------------------------------------------------------------
-- source vide = vient de l'extérieur (fournisseur) ; destination vide = sort
-- du circuit (perte, péremption). Une erreur se corrige par un « ajustement ».
create table public.mouvements_stock (
  id uuid primary key default gen_random_uuid(),
  type public.type_mouvement not null,
  produit_id uuid not null references public.produits (id) on delete restrict,
  lot_id uuid references public.lots (id) on delete restrict,
  quantite numeric(14, 3) not null check (quantite > 0),
  source_id uuid references public.emplacements (id) on delete restrict,
  destination_id uuid references public.emplacements (id) on delete restrict,
  commande_id uuid references public.commandes (id) on delete set null,
  livraison_id uuid references public.livraisons (id) on delete set null,
  motif text,
  effectue_par uuid default auth.uid() references public.profiles (id) on delete set null,
  effectue_le timestamptz not null default now(), -- heure sur le téléphone
  created_at timestamptz not null default now(), -- heure d'arrivée au serveur
  check (source_id is not null or destination_id is not null),
  check (source_id is distinct from destination_id)
);

-- Comptage du stock chez le revendeur pendant une visite.
create table public.releves_stock (
  id uuid primary key default gen_random_uuid(),
  revendeur_id uuid not null references public.revendeurs (id) on delete cascade,
  agent_id uuid default auth.uid() references public.profiles (id) on delete set null,
  visite_id uuid references public.visites (id) on delete set null,
  releve_le timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.releve_stock_lignes (
  id uuid primary key default gen_random_uuid(),
  releve_id uuid not null references public.releves_stock (id) on delete cascade,
  produit_id uuid not null references public.produits (id) on delete restrict,
  quantite numeric(14, 3) not null check (quantite >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (releve_id, produit_id)
);

-- ---------------------------------------------------------------------
-- 9. Paiements et crédit
-- ---------------------------------------------------------------------
-- Liste modifiable depuis le dashboard (opérateurs Mobile Money, espèces…).
create table public.modes_paiement (
  code text primary key,
  libelle text not null,
  type public.type_mode_paiement not null,
  reference_obligatoire boolean not null default false,
  actif boolean not null default true,
  ordre integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.paiements (
  id uuid primary key default gen_random_uuid(),
  numero text unique, -- numéro du reçu
  revendeur_id uuid not null references public.revendeurs (id) on delete restrict,
  montant numeric(14, 2) not null check (montant > 0),
  mode_code text not null references public.modes_paiement (code) on update cascade,
  reference_transaction text,
  telephone_payeur text,
  statut public.statut_paiement not null default 'en_attente',
  recu_url text, -- photo du reçu ou capture d'écran
  encaisse_par uuid default auth.uid() references public.profiles (id) on delete set null,
  encaisse_le timestamptz not null default now(),
  valide_par uuid references public.profiles (id) on delete set null,
  valide_le timestamptz,
  motif_rejet text,
  visite_id uuid references public.visites (id) on delete set null,
  latitude double precision,
  longitude double precision,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Une même transaction Mobile Money ne peut pas être saisie deux fois.
create unique index paiements_reference_unique
  on public.paiements (mode_code, reference_transaction)
  where reference_transaction is not null and deleted_at is null and statut <> 'rejete';

-- Répartition d'un paiement sur une ou plusieurs commandes.
create table public.paiement_affectations (
  id uuid primary key default gen_random_uuid(),
  paiement_id uuid not null references public.paiements (id) on delete cascade,
  commande_id uuid not null references public.commandes (id) on delete restrict,
  montant numeric(14, 2) not null check (montant > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (paiement_id, commande_id)
);

-- Échéancier : facultatif. Sans ligne ici, la commande a une seule échéance
-- (commandes.date_echeance).
create table public.echeances (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references public.commandes (id) on delete cascade,
  date_echeance date not null,
  montant numeric(14, 2) not null check (montant > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.relances (
  id uuid primary key default gen_random_uuid(),
  revendeur_id uuid not null references public.revendeurs (id) on delete cascade,
  commande_id uuid references public.commandes (id) on delete set null,
  echeance_id uuid references public.echeances (id) on delete set null,
  canal public.canal_relance not null,
  destinataire text not null,
  message text not null,
  statut public.statut_relance not null default 'planifiee',
  planifiee_le timestamptz not null default now(),
  envoyee_le timestamptz,
  reference_fournisseur text,
  erreur text,
  cree_par uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 10. Documents PDF (devis, bon de livraison, facture, reçu)
-- ---------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  type public.type_document not null,
  numero text not null,
  commande_id uuid references public.commandes (id) on delete cascade,
  livraison_id uuid references public.livraisons (id) on delete set null,
  paiement_id uuid references public.paiements (id) on delete set null,
  fichier_url text not null,
  genere_par uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (type, numero)
);

-- ---------------------------------------------------------------------
-- 11. Alertes, journal d'activité, paramètres
-- ---------------------------------------------------------------------
create table public.alertes (
  id uuid primary key default gen_random_uuid(),
  type public.type_alerte not null,
  gravite public.gravite_alerte not null default 'attention',
  titre text not null,
  message text,
  revendeur_id uuid references public.revendeurs (id) on delete cascade,
  produit_id uuid references public.produits (id) on delete cascade,
  lot_id uuid references public.lots (id) on delete cascade,
  emplacement_id uuid references public.emplacements (id) on delete cascade,
  commande_id uuid references public.commandes (id) on delete cascade,
  agent_id uuid references public.profiles (id) on delete set null,
  statut public.statut_alerte not null default 'ouverte',
  resolue_le timestamptz,
  resolue_par uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Une seule alerte ouverte par sujet (pas de doublons chaque nuit).
create unique index alertes_ouvertes_uniques on public.alertes (
  type,
  coalesce(revendeur_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(produit_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(lot_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(emplacement_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(commande_id, '00000000-0000-0000-0000-000000000000'::uuid)
) where statut <> 'resolue';

create table public.journal_activite (
  id bigint generated always as identity primary key,
  utilisateur_id uuid,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_nom text not null,
  enregistrement_id text,
  avant jsonb,
  apres jsonb,
  created_at timestamptz not null default now()
);

create table public.parametres (
  cle text primary key,
  valeur jsonb not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- Fonctions d'aide (qui suis-je ?) — utilisées par les règles d'accès
-- =====================================================================
create or replace function public.mon_role() returns public.role_utilisateur
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.actif and p.deleted_at is null
$$;

create or replace function public.est_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.mon_role() = 'administrateur', false)
$$;

-- Le siège : administrateur ou superviseur.
create or replace function public.est_siege() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.mon_role() in ('administrateur', 'superviseur'), false)
$$;

create or replace function public.est_commercial() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.mon_role() = 'commercial', false)
$$;

-- L'équipe : siège + commerciaux (tout le monde sauf les revendeurs).
create or replace function public.est_equipe() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.mon_role() in ('administrateur', 'superviseur', 'commercial'), false)
$$;

-- Vrai si ce revendeur est suivi par le commercial connecté.
create or replace function public.est_mon_revendeur(p_revendeur uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_commercial() and exists (
    select 1 from public.revendeurs r
    where r.id = p_revendeur and r.commercial_id = auth.uid() and r.deleted_at is null
  )
$$;

-- Commande saisie par le commercial connecté (le siège : toutes).
create or replace function public.est_ma_commande(p_commande uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_siege() or (public.est_commercial() and exists (
    select 1 from public.commandes c
    where c.id = p_commande and c.agent_id = auth.uid()
  ))
$$;

-- Une commande livrée ou annulée ne se modifie plus sur le terrain.
create or replace function public.commande_modifiable(p_commande uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_siege() or (public.est_commercial() and exists (
    select 1 from public.commandes c
    where c.id = p_commande and c.agent_id = auth.uid() and c.statut not in ('livree', 'annulee')
  ))
$$;

-- Revendeur que le commercial connecté doit visiter ou livrer (tournée ou
-- livraison à son nom), même s'il n'est pas dans son portefeuille.
create or replace function public.est_sur_ma_route(p_revendeur uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_commercial() and (
    exists (
      select 1 from public.livraisons l
      where l.revendeur_id = p_revendeur and l.livreur_id = auth.uid() and l.deleted_at is null
    )
    or exists (
      select 1 from public.tournee_arrets a
      join public.tournees t on t.id = a.tournee_id
      where a.revendeur_id = p_revendeur and t.agent_id = auth.uid()
        and a.deleted_at is null and t.deleted_at is null
    )
  )
$$;

-- Commande que le commercial connecté doit livrer.
create or replace function public.est_a_livrer_par_moi(p_commande uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_commercial() and exists (
    select 1 from public.livraisons l
    where l.commande_id = p_commande and l.livreur_id = auth.uid() and l.deleted_at is null
  )
$$;

create or replace function public.emplacement_est(p_id uuid, p_type public.type_emplacement) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.emplacements e where e.id = p_id and e.type = p_type)
$$;

-- =====================================================================
-- Automatismes (déclencheurs)
-- =====================================================================

-- updated_at tenu à jour partout + index pour la synchronisation.
create or replace function public.fn_maj_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    join pg_tables pt on pt.schemaname = c.table_schema and pt.tablename = c.table_name
    where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format('create trigger trg_maj_updated_at before update on public.%I for each row execute function public.fn_maj_updated_at()', t);
    execute format('create index %I on public.%I (updated_at)', t || '_updated_at_idx', t);
  end loop;
end $$;

-- Création automatique du profil à l'inscription (rôle minimal).
create or replace function public.fn_creer_profil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nom_complet, telephone)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nom_complet', ''), new.email, new.phone, 'Utilisateur'),
    new.phone
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger trg_creer_profil after insert on auth.users
  for each row execute function public.fn_creer_profil();

-- Seul un administrateur change le rôle ou le rattachement d'un compte.
create or replace function public.fn_proteger_profil() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and not public.est_admin() then
    if new.role is distinct from old.role
      or new.actif is distinct from old.actif
      or new.code_agent is distinct from old.code_agent
      or new.superviseur_id is distinct from old.superviseur_id
      or new.revendeur_id is distinct from old.revendeur_id
      or new.zone_id is distinct from old.zone_id
      or new.deleted_at is distinct from old.deleted_at
    then
      raise exception 'Seul un administrateur peut modifier le rôle ou le rattachement d''un compte'
        using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger trg_proteger_profil before update on public.profiles
  for each row execute function public.fn_proteger_profil();

-- Un commercial ne fixe ni le niveau ni le crédit d'un revendeur.
create or replace function public.fn_proteger_revendeur() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or public.est_siege() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.niveau := 'nouveau';
    new.statut := 'actif';
    new.plafond_credit := 0;
    new.delai_paiement_jours := 0;
  else
    new.niveau := old.niveau;
    new.statut := old.statut;
    new.plafond_credit := old.plafond_credit;
    new.delai_paiement_jours := old.delai_paiement_jours;
    new.commercial_id := old.commercial_id;
    new.deleted_at := old.deleted_at;
  end if;
  return new;
end $$;

create trigger trg_proteger_revendeur before insert or update on public.revendeurs
  for each row execute function public.fn_proteger_revendeur();

-- Emplacement de stock créé avec l'entrepôt, le commercial ou le revendeur.
create or replace function public.fn_creer_emplacement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.emplacements (id, type)
  values (new.id, tg_argv[0]::public.type_emplacement)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger trg_emplacement_entrepot after insert on public.entrepots
  for each row execute function public.fn_creer_emplacement('entrepot');
create trigger trg_emplacement_revendeur after insert on public.revendeurs
  for each row execute function public.fn_creer_emplacement('revendeur');
create trigger trg_emplacement_agent after insert or update of role on public.profiles
  for each row when (new.role = 'commercial')
  execute function public.fn_creer_emplacement('agent');

-- Totaux d'une commande recalculés à partir de ses lignes.
create or replace function public.fn_recalculer_commande(p_commande uuid) returns void
language sql security definer set search_path = '' as $$
  update public.commandes c
  set montant_brut = t.brut, montant_remise = t.remise, montant_total = t.total
  from (
    select coalesce(sum(round(l.quantite * l.prix_unitaire, 2)), 0) as brut,
           coalesce(sum(l.remise), 0) as remise,
           coalesce(sum(l.montant_ligne), 0) as total
    from public.commande_lignes l
    where l.commande_id = p_commande and l.deleted_at is null
  ) t
  where c.id = p_commande
$$;

-- Montant payé = paiements non rejetés affectés à la commande.
create or replace function public.fn_recalculer_paye(p_commande uuid) returns void
language sql security definer set search_path = '' as $$
  update public.commandes c
  set montant_paye = coalesce((
    select sum(a.montant)
    from public.paiement_affectations a
    join public.paiements p on p.id = a.paiement_id
    where a.commande_id = p_commande
      and a.deleted_at is null and p.deleted_at is null and p.statut <> 'rejete'
  ), 0)
  where c.id = p_commande
$$;

revoke all on function public.fn_recalculer_commande(uuid) from public, anon, authenticated;
revoke all on function public.fn_recalculer_paye(uuid) from public, anon, authenticated;

create or replace function public.fn_trg_commande_lignes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    perform public.fn_recalculer_commande(old.commande_id);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.commande_id is distinct from old.commande_id) then
    perform public.fn_recalculer_commande(new.commande_id);
  end if;
  return null;
end $$;

create trigger trg_commande_lignes after insert or update or delete on public.commande_lignes
  for each row execute function public.fn_trg_commande_lignes();

create or replace function public.fn_trg_affectations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    perform public.fn_recalculer_paye(old.commande_id);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.commande_id is distinct from old.commande_id) then
    perform public.fn_recalculer_paye(new.commande_id);
  end if;
  return null;
end $$;

create trigger trg_affectations after insert or update or delete on public.paiement_affectations
  for each row execute function public.fn_trg_affectations();

-- Un paiement rejeté, rétabli ou supprimé met à jour les commandes concernées.
create or replace function public.fn_trg_paiement_statut() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.fn_recalculer_paye(a.commande_id)
  from public.paiement_affectations a
  where a.paiement_id = new.id;
  return null;
end $$;

create trigger trg_paiement_statut after update of statut, deleted_at on public.paiements
  for each row execute function public.fn_trg_paiement_statut();

-- Les montants d'une commande ne se saisissent pas à la main : seuls les
-- recalculs ci-dessus (déclencheurs imbriqués) peuvent les changer.
create or replace function public.fn_proteger_montants() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 then
    if tg_op = 'INSERT' then
      new.montant_brut := 0;
      new.montant_remise := 0;
      new.montant_total := 0;
      new.montant_paye := 0;
    else
      new.montant_brut := old.montant_brut;
      new.montant_remise := old.montant_remise;
      new.montant_total := old.montant_total;
      new.montant_paye := old.montant_paye;
    end if;
  end if;
  return new;
end $$;

create trigger trg_proteger_montants before insert or update on public.commandes
  for each row execute function public.fn_proteger_montants();

-- Échéance par défaut = date de commande + délai accordé au revendeur.
create or replace function public.fn_echeance_defaut() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.date_echeance is null then
    select new.date_commande + r.delai_paiement_jours into new.date_echeance
    from public.revendeurs r
    where r.id = new.revendeur_id;
  end if;
  return new;
end $$;

create trigger trg_echeance_defaut before insert on public.commandes
  for each row execute function public.fn_echeance_defaut();

-- Le statut de la commande suit celui de sa livraison.
create or replace function public.fn_suivre_livraison() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is null and new.statut in ('en_cours', 'partielle', 'livree') then
    update public.commandes c
    set statut = (case when new.statut = 'livree' then 'livree' else 'en_livraison' end)::public.statut_commande
    where c.id = new.commande_id
      and c.statut in ('confirmee', 'en_preparation', 'en_livraison');
  end if;
  return null;
end $$;

create trigger trg_suivre_livraison after insert or update of statut on public.livraisons
  for each row execute function public.fn_suivre_livraison();

-- Un paiement ne se répartit ni au-delà de son montant, ni sur la commande
-- d'un autre revendeur.
create or replace function public.fn_verifier_affectation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_montant numeric;
  v_revendeur uuid;
  v_deja numeric;
begin
  select p.montant, p.revendeur_id into v_montant, v_revendeur
  from public.paiements p
  where p.id = new.paiement_id
  for update;

  if not exists (
    select 1 from public.commandes c
    where c.id = new.commande_id and c.revendeur_id = v_revendeur
  ) then
    raise exception 'Le paiement et la commande ne concernent pas le même revendeur'
      using errcode = '23514';
  end if;

  select coalesce(sum(a.montant), 0) into v_deja
  from public.paiement_affectations a
  where a.paiement_id = new.paiement_id and a.id <> new.id and a.deleted_at is null;

  if new.deleted_at is null and v_deja + new.montant > v_montant then
    raise exception 'La répartition dépasse le montant du paiement'
      using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_verifier_affectation before insert or update on public.paiement_affectations
  for each row execute function public.fn_verifier_affectation();

create or replace function public.fn_verifier_paiement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_reparti numeric;
begin
  select coalesce(sum(a.montant), 0) into v_reparti
  from public.paiement_affectations a
  where a.paiement_id = new.id and a.deleted_at is null;

  if v_reparti > 0 and new.revendeur_id is distinct from old.revendeur_id then
    raise exception 'Ce paiement est déjà réparti sur des commandes : le revendeur ne peut plus changer'
      using errcode = '23514';
  end if;
  if new.montant < v_reparti then
    raise exception 'Le montant du paiement est inférieur à ce qui est déjà réparti'
      using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_verifier_paiement before update of montant, revendeur_id on public.paiements
  for each row execute function public.fn_verifier_paiement();

-- Journal d'activité : qui a changé quoi, avant / après.
create or replace function public.fn_journaliser() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  -- colonnes calculées : leur seul changement n'est pas journalisé
  ignorees constant text[] := array['updated_at', 'montant_brut', 'montant_remise', 'montant_total', 'montant_paye', 'statut_paiement'];
  v_avant jsonb;
  v_apres jsonb;
begin
  if tg_op <> 'INSERT' then v_avant := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_apres := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and (v_avant - ignorees) = (v_apres - ignorees) then
    return null;
  end if;
  insert into public.journal_activite (utilisateur_id, action, table_nom, enregistrement_id, avant, apres)
  values (
    auth.uid(), tg_op, tg_table_name,
    coalesce(v_apres ->> 'id', v_avant ->> 'id', v_apres ->> 'cle', v_avant ->> 'cle', v_apres ->> 'code', v_avant ->> 'code'),
    v_avant, v_apres
  );
  return null;
end $$;

do $$
declare t text;
begin
  -- Données de référence : création, modification et suppression.
  foreach t in array array['profiles', 'revendeurs', 'zones', 'categories_produit', 'produits', 'couts_produits',
                           'prix_paliers', 'promotions', 'entrepots', 'modes_paiement', 'parametres'] loop
    execute format('create trigger trg_journal after insert or update or delete on public.%I for each row execute function public.fn_journaliser()', t);
  end loop;
  -- Opérations : la création est déjà tracée par la ligne elle-même.
  foreach t in array array['commandes', 'commande_lignes', 'paiements', 'paiement_affectations', 'echeances',
                           'livraisons', 'livraison_lignes', 'tournees', 'lots', 'releves_stock'] loop
    execute format('create trigger trg_journal after update or delete on public.%I for each row execute function public.fn_journaliser()', t);
  end loop;
end $$;

-- =====================================================================
-- Index
-- =====================================================================
create index on public.zones (parent_id);
create index on public.revendeurs (commercial_id);
create index on public.revendeurs (zone_id);
create index on public.prix_paliers (produit_id);
create index on public.couts_produits (produit_id, date_debut desc);
create index on public.lots (date_peremption);
create index on public.visites (revendeur_id, arrivee_le desc);
create index on public.visites (agent_id, arrivee_le desc);
create index on public.positions_gps (agent_id, capture_le desc);
create index on public.commandes (revendeur_id, date_commande desc);
create index on public.commandes (agent_id, date_commande desc);
create index on public.commandes (date_commande);
create index on public.commande_lignes (commande_id);
create index on public.commande_lignes (produit_id);
create index on public.tournees (agent_id, jour);
create index on public.tournee_arrets (tournee_id, ordre);
create index on public.tournee_arrets (revendeur_id);
create index on public.livraisons (revendeur_id);
create index on public.livraisons (commande_id);
create index on public.livraisons (tournee_id);
create index on public.livraisons (livreur_id, statut);
create index on public.livraison_lignes (livraison_id);
create index on public.mouvements_stock (destination_id, produit_id);
create index on public.mouvements_stock (source_id, produit_id);
create index on public.mouvements_stock (commande_id);
create index on public.mouvements_stock (created_at);
create index on public.releves_stock (revendeur_id, releve_le desc);
create index on public.paiements (revendeur_id, encaisse_le desc);
create index on public.paiements (encaisse_par);
create index on public.paiement_affectations (commande_id);
create index on public.echeances (commande_id);
create index on public.echeances (date_echeance);
create index on public.relances (statut, planifiee_le);
create index on public.documents (commande_id);
create index on public.alertes (statut, created_at desc);
create index on public.journal_activite (table_nom, enregistrement_id);
create index on public.journal_activite (created_at desc);

-- =====================================================================
-- Vues (lecture pour le dashboard). security_invoker : chacun n'y voit
-- que ce que les règles d'accès lui autorisent.
-- =====================================================================

-- Région de rattachement de n'importe quelle zone (pour les totaux par région).
create view public.zones_regions with (security_invoker = true) as
with recursive arbre as (
  select z.id as zone_id, z.id as ancetre_id, z.parent_id, z.niveau
  from public.zones z
  union all
  select a.zone_id, z.id, z.parent_id, z.niveau
  from arbre a
  join public.zones z on z.id = a.parent_id
)
select zone_id, ancetre_id as region_id from arbre where niveau = 'region';

-- Stock par entrepôt et par commercial (somme des mouvements).
create view public.stock_actuel with (security_invoker = true) as
select e.id as emplacement_id, e.type as type_emplacement, m.produit_id, m.lot_id, sum(m.q) as quantite
from (
  select destination_id as emplacement_id, produit_id, lot_id, quantite as q
  from public.mouvements_stock where destination_id is not null
  union all
  select source_id, produit_id, lot_id, -quantite
  from public.mouvements_stock where source_id is not null
) m
join public.emplacements e on e.id = m.emplacement_id
where e.type in ('entrepot', 'agent')
  and ((select public.est_siege()) or e.id = (select auth.uid()))
group by e.id, e.type, m.produit_id, m.lot_id;

-- Stock estimé chez chaque revendeur : dernier comptage + livraisons depuis.
create view public.stock_revendeurs with (security_invoker = true) as
with dernier_releve as (
  select distinct on (r.revendeur_id, l.produit_id)
    r.revendeur_id, l.produit_id, l.quantite, r.releve_le
  from public.releves_stock r
  join public.releve_stock_lignes l on l.releve_id = r.id
  where r.deleted_at is null
  order by r.revendeur_id, l.produit_id, r.releve_le desc
),
flux as (
  select m.destination_id as revendeur_id, m.produit_id, m.quantite as q, m.effectue_le
  from public.mouvements_stock m
  join public.emplacements e on e.id = m.destination_id and e.type = 'revendeur'
  union all
  select m.source_id, m.produit_id, -m.quantite, m.effectue_le
  from public.mouvements_stock m
  join public.emplacements e on e.id = m.source_id and e.type = 'revendeur'
),
couples as (
  select revendeur_id, produit_id from dernier_releve
  union
  select revendeur_id, produit_id from flux
)
select
  c.revendeur_id,
  c.produit_id,
  coalesce(d.quantite, 0)
    + coalesce(sum(f.q) filter (where d.releve_le is null or f.effectue_le > d.releve_le), 0) as quantite_estimee,
  d.releve_le as dernier_releve_le
from couples c
join public.revendeurs r on r.id = c.revendeur_id
left join dernier_releve d using (revendeur_id, produit_id)
left join flux f using (revendeur_id, produit_id)
group by c.revendeur_id, c.produit_id, d.quantite, d.releve_le;

-- Dernière position connue de chaque commercial (carte temps réel).
create view public.dernieres_positions with (security_invoker = true) as
select distinct on (p.agent_id)
  p.agent_id, p.evenement, p.latitude, p.longitude, p.precision_gps_m, p.batterie_pct, p.capture_le
from public.positions_gps p
order by p.agent_id, p.capture_le desc;

-- Ventes par jour / région / commercial / produit, avec la marge (siège uniquement).
create view public.ventes_quotidiennes with (security_invoker = true) as
select
  c.date_commande as jour,
  zr.region_id,
  r.zone_id,
  c.agent_id,
  l.produit_id,
  count(distinct c.id) as nb_commandes,
  sum(l.quantite) as quantite,
  sum(l.montant_ligne) as chiffre_affaires,
  sum(l.montant_ligne - (l.quantite + l.quantite_gratuite) * k.cout_unitaire) as marge
from public.commandes c
join public.commande_lignes l on l.commande_id = c.id and l.deleted_at is null
join public.revendeurs r on r.id = c.revendeur_id
left join public.zones_regions zr on zr.zone_id = r.zone_id
left join lateral (
  select cp.cout_unitaire
  from public.couts_produits cp
  where cp.produit_id = l.produit_id and cp.date_debut <= c.date_commande
  order by cp.date_debut desc
  limit 1
) k on true
where c.deleted_at is null and c.statut not in ('devis', 'annulee')
group by c.date_commande, zr.region_id, r.zone_id, c.agent_id, l.produit_id;

-- Échéancier : ce qui reste dû sur chaque échéance (paiements imputés aux
-- échéances les plus anciennes d'abord).
create view public.echeancier with (security_invoker = true) as
select
  x.echeance_id, x.commande_id, x.numero, x.revendeur_id, x.agent_id,
  x.date_echeance, x.montant, x.reste_du,
  case when x.reste_du > 0 and x.date_echeance < public.aujourdhui()
       then public.aujourdhui() - x.date_echeance else 0 end as jours_retard
from (
  select
    l.echeance_id, l.commande_id, c.numero, c.revendeur_id, c.agent_id, l.date_echeance, l.montant,
    least(l.montant, greatest(0, sum(l.montant) over w - c.montant_paye)) as reste_du
  from (
    select e.id as echeance_id, e.commande_id, e.date_echeance, e.montant
    from public.echeances e
    where e.deleted_at is null
    union all
    select null, c2.id, coalesce(c2.date_echeance, c2.date_commande), c2.montant_total
    from public.commandes c2
    where c2.montant_total > 0
      and not exists (
        select 1 from public.echeances e2 where e2.commande_id = c2.id and e2.deleted_at is null
      )
  ) l
  join public.commandes c on c.id = l.commande_id
  where c.deleted_at is null and c.statut not in ('devis', 'annulee')
  window w as (partition by l.commande_id order by l.date_echeance, l.echeance_id)
) x;

-- Créances par revendeur.
create view public.creances_revendeurs with (security_invoker = true) as
select
  e.revendeur_id,
  sum(e.reste_du) as total_du,
  coalesce(sum(e.reste_du) filter (where e.jours_retard > 0), 0) as total_en_retard,
  max(e.jours_retard) as jours_retard_max,
  min(e.date_echeance) filter (where e.reste_du > 0) as prochaine_echeance
from public.echeancier e
group by e.revendeur_id
having sum(e.reste_du) > 0;

-- Activité des revendeurs (sert aux alertes « revendeur inactif »).
create view public.activite_revendeurs with (security_invoker = true) as
select
  r.id as revendeur_id,
  v.derniere_visite_le,
  c.derniere_commande_le,
  public.aujourdhui() - c.derniere_commande_le as jours_sans_commande,
  coalesce(c.nb_commandes_30j, 0) as nb_commandes_30j,
  coalesce(c.ca_30j, 0) as ca_30j
from public.revendeurs r
left join lateral (
  select max(v1.arrivee_le) as derniere_visite_le
  from public.visites v1
  where v1.revendeur_id = r.id and v1.deleted_at is null
) v on true
left join lateral (
  select
    max(c1.date_commande) as derniere_commande_le,
    count(*) filter (where c1.date_commande > public.aujourdhui() - 30) as nb_commandes_30j,
    sum(c1.montant_total) filter (where c1.date_commande > public.aujourdhui() - 30) as ca_30j
  from public.commandes c1
  where c1.revendeur_id = r.id and c1.deleted_at is null and c1.statut not in ('devis', 'annulee')
) c on true
where r.deleted_at is null;
