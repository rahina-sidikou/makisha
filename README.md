# Makisha

Gestion commerciale et suivi du terrain pour une entreprise d'agrobusiness au Niger
(toutes les régions) : un tableau de bord pour le siège et, à venir, une application
mobile hors ligne pour les commerciaux.

## Ce que fait l'application

- **Commerciaux et comptes** : création des comptes par le siège, rôles (administrateur,
  superviseur, commercial), objectifs mensuels, portefeuille de revendeurs, réattribution.
- **Suivi du terrain** : journées de travail, positions GPS aux moments clés (économie de
  batterie), carte en direct de l'équipe, trajet du jour et fil d'activité.
- **Preuve de passage** : la base de données calcule elle-même la distance entre le
  téléphone et le point de vente ; une visite pointée trop loin, sans GPS ou avec une
  fausse position n'est pas confirmée et déclenche une alerte. Les visites ne peuvent
  être ni modifiées ni supprimées par le commercial.
- **Revendeurs** : fiche, crédit (plafond, encours, retards), état (à jour, impayé,
  ne commande plus, suspendu), position sur la carte, import d'une liste existante.

## Technologies

- **Tableau de bord** : React 19, TypeScript, Vite, Tailwind CSS 4 (modèle TailAdmin),
  React Router, React Hook Form + Zod, Leaflet et OpenStreetMap.
- **Base de données** : Supabase (PostgreSQL, authentification) — règles d'accès ligne
  par ligne (RLS), déclencheurs et vues SQL ; 200 contrôles automatiques des règles
  métier (`npm run base:tester`).
- **Application mobile** : React Native + Expo, fonctionnement hors ligne.
- **Hébergement prévu** : Supabase auto-hébergé sur un serveur Contabo.

## Organisation du dépôt

- `supabase/` — la base de données : tables, règles de sécurité, données de départ, tests.
- `web/` — le tableau de bord (administrateur et superviseur).
- `mobile/` — l’application des commerciaux (Expo, Expo Router, base locale SQLite).

## Lancer le projet sur son ordinateur

Il faut Node.js 22 et Docker.

```bash
npm install
npm --prefix web install
```

1. Démarrer la base de données locale (la première fois, le téléchargement est long) :

   ```bash
   npm run base:demarrer
   ```

2. Copier `web/.env.example` en `web/.env.local` et y mettre l'adresse et la clé
   affichées par `npm run base:etat`.

3. Démarrer le tableau de bord, puis ouvrir http://localhost:5173 :

   ```bash
   npm run web
   ```

Les comptes de test (administrateur, superviseur, commercial) et leur mot de passe sont
dans `supabase/seed.sql`. Ils n'existent que sur la base locale.

Les e-mails envoyés en local (« mot de passe oublié ») ne partent pas vraiment :
ils se lisent sur http://127.0.0.1:54324.

### Application mobile des commerciaux (`mobile/`)

Application Android (React Native avec Expo), qui fonctionne sans réseau : tout est
d'abord enregistré dans le téléphone, puis envoyé au siège dès que le réseau revient.

1. Copier l'adresse et la clé publique de la base dans `mobile/.env.local`
   (`EXPO_PUBLIC_SUPABASE_URL` = adresse de l'ordinateur sur le Wi-Fi, port 54321 ;
   `EXPO_PUBLIC_SUPABASE_KEY` = la même clé publique que `web/.env.local`).
2. Sur un téléphone Android branché au même Wi-Fi, installer **Expo Go**, puis :

   ```bash
   npm run mobile
   ```

   et scanner le QR code affiché. Pour un essai dans le navigateur : `npm run mobile:web`.

Les commerciaux se connectent avec leur numéro de téléphone (comptes de test dans
`supabase/seed.sql`).

## Commandes utiles

| Commande | Effet |
| --- | --- |
| `npm run base:demarrer` | démarre la base locale |
| `npm run base:arreter` | l'arrête (les données sont gardées) |
| `npm run base:reinitialiser` | la vide et la recrée (migrations + comptes de test) |
| `npm run base:tester` | vérifie les règles de sécurité de la base |
| `npm run web` | démarre le tableau de bord |
| `npm run mobile` | démarre l'application mobile (Expo Go sur le téléphone) |

## Avancement

| Module | Contenu | État |
| --- | --- | --- |
| 1 | Socle du tableau de bord : connexion, rôles, menu | validé |
| 2 | Commerciaux et utilisateurs | validé |
| 3 | Carte et suivi du terrain | validé |
| 4 | Revendeurs | validé |
| 5 | Catalogue, prix, promotions | validé |
| 6 | Commandes | validé |
| 7 | Stock | validé |
| 8 | Tournées et livraisons | fait — à confirmer par l’entreprise |
| 9 | Paiements, créances, relances | validé — photo du reçu au bureau à confirmer par l’entreprise |
| 10 | Vue d'ensemble, alertes, rapports | validé |
| 11 | Administration : zones, modes de paiement, réglages, journal, corbeille | validé |
| 12 | Application mobile : journée, tournée (liste et carte), visites, revendeurs, commande, livraison avec signature, encaissement, mon stock, relevé, documents PDF, alertes | 12.1 et 12.2 validés ; 12.3 à 12.6 à valider |
| 13 | Mise en service sur le serveur Contabo | préparé (dossier `deploy/`), à faire quand le serveur sera loué |
| 14 | Branchements externes : SMS, WhatsApp, Mobile Money, accès des revendeurs | préparé, désactivé ; à brancher après les contrats avec les fournisseurs |

Le suivi GPS quand l'application est fermée demandera la version installable
(APK) de l'application : Expo Go ne le permet pas.
