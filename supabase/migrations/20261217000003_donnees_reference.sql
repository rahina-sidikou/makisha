-- =====================================================================
-- MAKISHA — 3/3 : données de départ
-- =====================================================================
-- Tout ce qui suit se modifie ensuite depuis le dashboard.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Les 8 régions du Niger (coordonnées du chef-lieu, pour centrer la carte)
-- ---------------------------------------------------------------------
insert into public.zones (niveau, nom, code, latitude, longitude) values
  ('region', 'Agadez', 'AGA', 16.9742, 7.9865),
  ('region', 'Diffa', 'DIF', 13.3154, 12.6113),
  ('region', 'Dosso', 'DOS', 13.0490, 3.1937),
  ('region', 'Maradi', 'MAR', 13.5000, 7.1017),
  ('region', 'Niamey', 'NIA', 13.5116, 2.1254),
  ('region', 'Tahoua', 'TAH', 14.8888, 5.2692),
  ('region', 'Tillabéri', 'TIL', 14.2117, 1.4531),
  ('region', 'Zinder', 'ZIN', 13.8072, 8.9881);

-- ---------------------------------------------------------------------
-- Les 63 départements, et les 5 arrondissements communaux de Niamey.
-- Les communes et les quartiers s'ajoutent au fil de l'eau.
-- ---------------------------------------------------------------------
insert into public.zones (parent_id, niveau, nom)
select r.id, 'departement'::public.niveau_zone, d.nom
from (values
  ('AGA', 'Aderbissinat'), ('AGA', 'Arlit'), ('AGA', 'Bilma'), ('AGA', 'Iférouane'), ('AGA', 'Ingall'), ('AGA', 'Tchirozérine'),
  ('DIF', 'Bosso'), ('DIF', 'Diffa'), ('DIF', 'Goudoumaria'), ('DIF', 'Maïné-Soroa'), ('DIF', 'N''Gourti'), ('DIF', 'N''Guigmi'),
  ('DOS', 'Boboye'), ('DOS', 'Dioundiou'), ('DOS', 'Dogondoutchi'), ('DOS', 'Dosso'), ('DOS', 'Falmey'), ('DOS', 'Gaya'), ('DOS', 'Loga'), ('DOS', 'Tibiri'),
  ('MAR', 'Aguié'), ('MAR', 'Bermo'), ('MAR', 'Dakoro'), ('MAR', 'Gazaoua'), ('MAR', 'Guidan-Roumdji'), ('MAR', 'Madarounfa'), ('MAR', 'Mayahi'), ('MAR', 'Tessaoua'),
  ('TAH', 'Abalak'), ('TAH', 'Bagaroua'), ('TAH', 'Birni N''Konni'), ('TAH', 'Bouza'), ('TAH', 'Illéla'), ('TAH', 'Keita'), ('TAH', 'Madaoua'), ('TAH', 'Malbaza'), ('TAH', 'Tahoua'), ('TAH', 'Tassara'), ('TAH', 'Tchintabaraden'), ('TAH', 'Tillia'),
  ('TIL', 'Abala'), ('TIL', 'Ayorou'), ('TIL', 'Balleyara'), ('TIL', 'Banibangou'), ('TIL', 'Bankilaré'), ('TIL', 'Filingué'), ('TIL', 'Gothèye'), ('TIL', 'Kollo'), ('TIL', 'Ouallam'), ('TIL', 'Say'), ('TIL', 'Téra'), ('TIL', 'Tillabéri'), ('TIL', 'Torodi'),
  ('ZIN', 'Belbédji'), ('ZIN', 'Damagaram Takaya'), ('ZIN', 'Dungass'), ('ZIN', 'Gouré'), ('ZIN', 'Kantché'), ('ZIN', 'Magaria'), ('ZIN', 'Mirriah'), ('ZIN', 'Takeita'), ('ZIN', 'Tanout'), ('ZIN', 'Tesker')
) as d (code_region, nom)
join public.zones r on r.code = d.code_region;

insert into public.zones (parent_id, niveau, nom)
select r.id, 'commune'::public.niveau_zone, c.nom
from (values ('Niamey I'), ('Niamey II'), ('Niamey III'), ('Niamey IV'), ('Niamey V')) as c (nom)
join public.zones r on r.code = 'NIA';

-- ---------------------------------------------------------------------
-- Modes de paiement du cahier des charges
-- ---------------------------------------------------------------------
insert into public.modes_paiement (code, libelle, type, reference_obligatoire, ordre) values
  ('especes', 'Espèces', 'especes', false, 1),
  ('airtel_money', 'Airtel Money', 'mobile_money', true, 2),
  ('moov_money', 'Moov Money', 'mobile_money', true, 3),
  ('orange_money', 'Orange Money', 'mobile_money', true, 4),
  ('nita', 'Nita', 'transfert', true, 5);

-- ---------------------------------------------------------------------
-- Réglages (jamais de mot de passe ni de clé ici : toute l'équipe les lit)
-- ---------------------------------------------------------------------
insert into public.parametres (cle, valeur, description) values
  ('revendeur_inactif_jours', '30', 'Alerte « revendeur inactif » après ce nombre de jours sans commande'),
  ('peremption_alerte_jours', '30', 'Alerte quand un lot périme dans moins de ce nombre de jours'),
  ('gps_intervalle_minutes', '15', 'Intervalle entre deux positions GPS en dehors des événements clés'),
  ('visite_distance_max_m', '200', 'Distance maximale entre le téléphone et le point de vente pour une visite « sur place »');
