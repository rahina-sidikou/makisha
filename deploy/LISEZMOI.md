# Mise en service de Makisha sur un serveur (module 13)

Ce dossier contient tout ce qu'il faut pour installer Makisha sur un serveur
VPS Contabo, en quelques commandes, le jour où le serveur sera disponible.

```
 Téléphones des commerciaux (APK)      Navigateur du siège
                 \                         /
                  \   HTTPS (cadenas)     /
                   v                     v
        +-------------------- Serveur VPS (Ubuntu 24.04) --------------------+
        |  Caddy : certificats HTTPS automatiques                            |
        |    app.<domaine>  ->  tableau de bord (fichiers du site)           |
        |    api.<domaine>  ->  Supabase (base, connexion, fichiers, temps   |
        |                       réel) dans Docker                            |
        |  Pare-feu : seuls 22 (SSH), 80 et 443 sont ouverts                 |
        +--------------------------------------------------------------------+
                   |  chaque nuit : sauvegarde chiffrée
                   v
        Stockage hors du serveur (S3, ex. Contabo Object Storage), 30 jours
```

Les scripts sont relançables : en cas d'erreur, on corrige puis on relance la
même commande. Aucun mot de passe ni aucune clé secrète n'est écrit dans ce
dépôt : les secrets sont créés sur le serveur, dans des fichiers que seul
l'administrateur du serveur (root) peut lire.

---

## 1. À acheter et à préparer avant le jour J

### 1.1 Le serveur (VPS Contabo)

- Sur <https://contabo.com>, une offre **Cloud VPS** avec **au moins 4 cœurs
  (vCPU) et 8 Go de mémoire** (en 2025 : « Cloud VPS 10 » ; la suivante, avec
  12 Go, laisse plus de marge si le budget le permet).
- Disque **SSD** : choisir l'option avec le **plus d'espace** (les photos des
  visites et les sauvegardes s'accumulent).
- Région : **Union européenne** (Allemagne par exemple).
- Système (« image ») : **Ubuntu 24.04 LTS**.
- À la commande, Contabo demande un mot de passe root et propose d'ajouter une
  **clé SSH** : ajoutez-la (voir 1.2), c'est plus sûr qu'un mot de passe.
- Notez l'**adresse IP** du serveur (dans l'e-mail de Contabo ou le panneau).

### 1.2 Une clé SSH (votre « badge » pour entrer sur le serveur)

Sur votre ordinateur (Linux, macOS ou Windows 10/11, dans un terminal) :

```bash
ssh-keygen -t ed25519 -C "makisha"
```

Appuyez sur Entrée pour l'emplacement proposé et choisissez une phrase de
passe. La partie **publique** est dans le fichier `~/.ssh/id_ed25519.pub` :
c'est elle (et seulement elle) qu'on donne à Contabo. Ne donnez jamais le
fichier sans `.pub`.

### 1.3 Le nom de domaine et ses deux sous-domaines

- Achetez un nom de domaine chez un bureau d'enregistrement (OVH, Gandi,
  Namecheap… ou un registraire du `.ne`).
- Dans la zone DNS de ce domaine, créez **deux enregistrements de type A**
  vers l'adresse IP du serveur :

  | Nom   | Type | Valeur              | Sert à                    |
  | ----- | ---- | ------------------- | ------------------------- |
  | `app` | A    | adresse IP du VPS   | tableau de bord du siège  |
  | `api` | A    | adresse IP du VPS   | Supabase (applications)   |

- Faites-le **la veille** si possible : la prise en compte peut prendre
  quelques heures. Les certificats HTTPS ne peuvent être obtenus qu'une fois
  ces deux noms pointés vers le serveur.

### 1.4 Un espace de stockage hors du serveur pour les sauvegardes

Un service compatible S3, par exemple **Contabo Object Storage** (ou Backblaze
B2, Scaleway, Hetzner…). Il faut :

- créer un **seau** (« bucket ») nommé par exemple `makisha-sauvegardes` ;
- noter l'**adresse du service** (ex. `https://eu2.contabostorage.com`), la
  **clé d'accès** et la **clé secrète** (dans le panneau du fournisseur).

Si le seau porte un autre nom, changez `RCLONE_DESTINATION` dans les réglages.

### 1.5 Facultatif : l'envoi d'e-mails « mot de passe oublié »

Sans serveur d'envoi (SMTP), le lien « mot de passe oublié » du tableau de bord
ne fonctionne pas, mais l'administrateur peut toujours réinitialiser un mot de
passe depuis la gestion des comptes. Pour l'activer : un compte chez un service
d'envoi (Brevo, Mailjet… souvent gratuit pour quelques centaines d'e-mails par
jour), son adresse SMTP, son identifiant et son mot de passe.

### 1.6 La surveillance (gratuite)

- **UptimeRobot** (<https://uptimerobot.com>, offre gratuite) : vérifie de
  l'extérieur, toutes les 5 minutes, que `https://app.<domaine>` et
  `https://api.<domaine>/auth/v1/health` répondent, et prévient par e-mail.
  Indispensable : si le serveur s'éteint, il ne peut pas prévenir lui-même.
- **ntfy** (application gratuite sur le téléphone, <https://ntfy.sh>) : choisissez
  un nom de sujet long et difficile à deviner ; l'adresse
  `https://ntfy.sh/<votre-sujet>` va dans `ALERTE_URL`. Le serveur vous y
  enverra ses alertes (disque plein, service arrêté, sauvegarde ratée…).
- Facultatif : **Healthchecks.io** (gratuit) : deux contrôles, un pour la
  sauvegarde (`URL_PING_SAUVEGARDE`), un pour la surveillance
  (`URL_PING_SURVEILLANCE`). Il prévient quand le serveur cesse de donner signe
  de vie.

### 1.7 Un compte Expo (pour fabriquer l'application Android)

Créez un compte gratuit sur <https://expo.dev> (voir la partie 4).

### 1.8 Un gestionnaire de mots de passe

Bitwarden, KeePassXC… Vous y rangerez la phrase secrète des sauvegardes, le mot
de passe de Studio, les clés du stockage, le mot de passe administrateur.

### 1.9 Publier ce dossier

Le serveur récupère le projet depuis GitHub : le dossier `deploy/` et
`mobile/eas.json` doivent être enregistrés (commit) et envoyés (push) sur
GitHub avant le jour J.

---

## 2. Le jour J : l'installation, dans l'ordre

Les commandes marquées **[à taper vous-même]** demandent un mot de passe ou une
clé : c'est vous qui les tapez, personne d'autre ne doit les voir.

### Étape 0 — Se connecter au serveur

```bash
ssh root@ADRESSE_IP
```

### Étape 1 — Récupérer le projet

```bash
git clone https://github.com/rahina-sidikou/makisha.git /opt/makisha
```

### Étape 2 — Remplir les réglages

```bash
mkdir -p /etc/makisha
cp /opt/makisha/deploy/config.exemple /etc/makisha/config
nano /etc/makisha/config
```

À remplir au minimum : `DOMAINE`, `EMAIL_CERTIFICATS`, et si vous les avez
`ALERTE_URL`, `URL_PING_…`, `SMTP_…`. (Dans nano : Ctrl+O pour enregistrer,
Ctrl+X pour quitter.)

### Étape 3 — Préparer le serveur **[à taper vous-même : mot de passe du compte]**

```bash
bash /opt/makisha/deploy/preparer-serveur.sh
```

Mises à jour, mises à jour de sécurité automatiques (avec redémarrage la nuit si
nécessaire), pare-feu, fail2ban, Docker, Caddy, fichier d'échange, fuseau
horaire de Niamey, et création du compte de travail `makisha` (vous choisissez
son mot de passe, demandé ensuite par `sudo`). Si le script le demande :
`reboot`, puis reconnectez-vous.

Dans un **deuxième terminal**, vérifiez que le compte de travail fonctionne :

```bash
ssh makisha@ADRESSE_IP
sudo whoami        # doit répondre : root
```

Si c'est bon, interdisez root et les mots de passe en SSH (clé obligatoire) :

```bash
sudo bash /opt/makisha/deploy/preparer-serveur.sh --verrouiller-ssh
```

À partir d'ici, on se connecte toujours avec `ssh makisha@ADRESSE_IP` et on
lance les scripts avec `sudo`.

### Étape 4 — Installer Supabase et le HTTPS

```bash
sudo bash /opt/makisha/deploy/installer-supabase.sh --choisir-version
sudo bash /opt/makisha/deploy/installer-supabase.sh
```

La première commande affiche les dernières versions du dossier `docker/` de
Supabase et propose la plus récente datant d'au moins 14 jours ; en répondant
`o`, son identifiant (SHA) est écrit dans les réglages : l'installation sera
toujours faite à cette version exacte, jamais à la « dernière » du moment.

La seconde (10 à 20 minutes la première fois) : récupère Supabase à cette
version, crée tous les secrets, ferme l'inscription publique, active la
connexion par téléphone + mot de passe sans SMS (et l'e-mail pour le siège),
démarre les services, vérifie qu'aucun port n'est ouvert sur Internet en
dehors de 22, 80 et 443, que l'inscription libre est bien refusée, puis
configure Caddy et les certificats HTTPS.

### Étape 5 — Créer les tables

```bash
sudo bash /opt/makisha/deploy/appliquer-migrations.sh
```

Applique les fichiers de `supabase/migrations/` dans l'ordre, une seule fois
chacun. Les données de démonstration (`supabase/seed.sql`) ne sont **jamais**
chargées en production.

### Étape 6 — Créer le premier administrateur **[à taper vous-même]**

```bash
sudo bash /opt/makisha/deploy/creer-administrateur.sh
```

Le script demande l'e-mail (c'est l'identifiant de connexion au tableau de
bord, comme pour tout le siège), le nom, le téléphone (facultatif) et le mot de
passe (non affiché, jamais enregistré). Il vérifie ensuite que la connexion
fonctionne.

### Étape 7 — Mettre le tableau de bord en ligne

```bash
sudo bash /opt/makisha/deploy/deployer-web.sh
```

Ouvrez `https://app.<domaine>` : connectez-vous avec le compte administrateur,
puis créez les superviseurs et les commerciaux depuis le tableau de bord.

### Étape 8 — Les sauvegardes

```bash
sudo bash /opt/makisha/deploy/sauvegarde.sh --configurer-stockage   # [à taper vous-même : clés du stockage]
sudo bash /opt/makisha/deploy/sauvegarde.sh --initialiser            # [vous-même : notez la phrase affichée]
sudo bash /opt/makisha/deploy/sauvegarde.sh --installer
sudo bash /opt/makisha/deploy/sauvegarde.sh                          # première sauvegarde, tout de suite
```

- `--initialiser` crée et affiche **une seule fois** la phrase secrète de
  chiffrement : recopiez-la dans votre gestionnaire de mots de passe **et** sur
  papier, rangé en lieu sûr. Sans elle, les sauvegardes sont illisibles.
- Chaque nuit à 02 h 30 : la base complète (`pg_dump`), les fichiers (photos,
  preuves, reçus) et la configuration du serveur sont réunis, **chiffrés**
  (AES-256), vérifiés, copiés sur le stockage hors serveur, puis les copies de
  plus de 30 jours sont effacées, ici et là-bas (les 7 plus récentes sont
  toujours gardées). Journal : `/var/log/makisha/sauvegarde.log`.
- Pour voir les sauvegardes : `sudo bash /opt/makisha/deploy/restauration.sh --lister`

### Étape 9 — Restauration d'essai complète (obligatoire avant la mise en service)

Le cahier des charges demande une restauration complète réussie avant la mise
en service. On la fait maintenant, tant qu'il n'y a pas encore de vraies données :

1. Dans le tableau de bord, créez un revendeur nommé **ESSAI RESTAURATION**
   (avec, si possible, une photo envoyée depuis un téléphone).
2. Faites une sauvegarde et notez son nom (`makisha-AAAAMMJJ-HHMMSS.tar.gpg`) :
   ```bash
   sudo bash /opt/makisha/deploy/sauvegarde.sh
   ```
3. Supprimez le revendeur ESSAI RESTAURATION dans le tableau de bord.
4. Restaurez **depuis la copie hors du serveur** (cela prouve aussi qu'elle est
   bonne) :
   ```bash
   sudo bash /opt/makisha/deploy/restauration.sh --complete distant:makisha-AAAAMMJJ-HHMMSS.tar.gpg
   ```
   Tapez `RESTAURER` pour confirmer. Le site est coupé quelques minutes.
   Le script compare le nombre de lignes de chaque table avec celui noté au
   moment de la sauvegarde et doit afficher **RESTAURATION COMPLÈTE RÉUSSIE**.
5. Vérifiez : le revendeur ESSAI RESTAURATION est revenu, sa photo s'affiche,
   la connexion administrateur et la connexion d'un commercial fonctionnent.
6. Notez la date et le nom de la sauvegarde dans le procès-verbal de recette,
   puis supprimez le revendeur d'essai.

Ensuite, **chaque mois**, une restauration d'essai sans toucher à la production
(dans une base neuve à part, effacée à la fin) :

```bash
sudo bash /opt/makisha/deploy/restauration.sh --essai distant:makisha-AAAAMMJJ-HHMMSS.tar.gpg
```

**Si le serveur est perdu** : nouveau VPS, étapes 0 à 4, puis
`--configurer-stockage`, puis
`sudo bash /opt/makisha/deploy/restauration.sh --complete distant:<nom> --avec-configuration`
(la phrase secrète est demandée au clavier), puis l'étape 7. L'option
`--avec-configuration` reprend les clés de l'ancien serveur : les téléphones
déjà installés continuent de fonctionner.

### Étape 10 — La surveillance

```bash
sudo bash /opt/makisha/deploy/surveillance.sh --installer
sudo bash /opt/makisha/deploy/surveillance.sh --tester-alerte
sudo bash /opt/makisha/deploy/surveillance.sh
```

Toutes les 5 minutes : `https://app.` et `https://api.` répondent-ils ? les
conteneurs tournent-ils ? les disques sont-ils sous 85 % ? la sauvegarde de la
nuit a-t-elle réussi ? les certificats sont-ils valides ? En cas de problème :
message dans le journal système (`journalctl -t makisha-surveillance`) et
alerte sur `ALERTE_URL` (une fois, puis un rappel par heure, puis « retour à la
normale »). Configurez aussi UptimeRobot (1.6) pour la surveillance extérieure.

### Étape 11 — L'application Android

Voir la partie 4.

### Étape 12 — Contrôles de recette

| Contrôle | Comment |
| --- | --- |
| HTTPS sur les deux adresses | cadenas dans le navigateur sur `https://app.<domaine>` |
| Aucun accès sans connexion | ouvrir le tableau de bord sans être connecté : page de connexion |
| Pas d'inscription libre | vérifié par `installer-supabase.sh --verifier` |
| Studio invisible depuis Internet | `https://api.<domaine>/` répond « 404 » |
| Ports fermés | `sudo ufw status` : seulement 22, 80, 443 |
| Connexion siège et commercial | tableau de bord (e-mail) et application (téléphone) |
| Sauvegarde de la nuit, ici et hors serveur | `restauration.sh --lister` |
| Restauration complète réussie | étape 9, date notée |
| Alertes reçues | `surveillance.sh --tester-alerte` |
| Mises à jour automatiques | `systemctl status unattended-upgrades` |

---

## 3. Studio (l'outil d'administration de Supabase) par tunnel SSH

Studio n'est **pas** accessible depuis Internet : Caddy ne laisse passer que
les adresses utilisées par les applications. Pour l'ouvrir, depuis votre
ordinateur :

```bash
ssh -N -L 8000:127.0.0.1:8000 makisha@ADRESSE_IP
```

Laissez ce terminal ouvert, puis ouvrez <http://localhost:8000> dans votre
navigateur. L'identifiant et le mot de passe de Studio se lisent sur le serveur
**[vous-même]** :

```bash
sudo grep '^DASHBOARD_' /opt/supabase/docker/.env
```

Fermez le tunnel (Ctrl+C) quand vous avez fini. Attention : dans Studio, on agit
directement sur la base de production.

---

## 4. L'application Android (APK) avec EAS

Le fichier `mobile/eas.json` prévoit deux façons de fabriquer l'APK :

- `preview` : APK « interne », pour les essais sur quelques téléphones ;
- `production` : APK des commerciaux (numéro de version augmenté à chaque fois).

Sur votre ordinateur, dans le dossier du projet :

1. Installer l'outil et se connecter au compte Expo :
   ```bash
   npm install -g eas-cli
   cd mobile
   eas login
   eas init          # relie le projet à votre compte (ajoute un identifiant dans app.json)
   ```
2. Dans `mobile/eas.json`, remplacer `https://api.votre-domaine.example` par
   `https://api.<votre domaine>`.
3. Donner à Expo la clé **publique** (anon). Elle se lit sur le serveur avec
   `sudo cat /etc/makisha/mobile.env` (ligne `EXPO_PUBLIC_SUPABASE_KEY`). Elle
   n'est pas secrète (elle est dans l'application), mais on ne la met pas dans
   le dépôt :
   ```bash
   eas env:create --name EXPO_PUBLIC_SUPABASE_KEY --value "LA_CLE_ANON" --environment preview --visibility sensitive
   eas env:create --name EXPO_PUBLIC_SUPABASE_KEY --value "LA_CLE_ANON" --environment production --visibility sensitive
   ```
   Jamais la clé `SERVICE_ROLE_KEY` : elle ne quitte pas le serveur.
4. Fabriquer l'APK (sur les serveurs d'Expo, environ 15 minutes) :
   ```bash
   eas build --platform android --profile preview      # essais
   eas build --platform android --profile production   # commerciaux
   ```
   À la première fois, laissez EAS créer la clé de signature Android.
5. Enregistrez (commit) `app.json` et `eas.json` modifiés.

**Installer sur les téléphones** : à la fin de la construction, EAS donne un
lien et un QR code. Sur le téléphone, ouvrez le lien, téléchargez l'APK,
autorisez « Installer des applications inconnues » pour le navigateur quand
Android le demande, puis installez. Pour une nouvelle version : refaire une
construction `production` et installer le nouvel APK par-dessus l'ancien (les
données hors ligne du téléphone sont gardées).

**Clé de signature** : sans elle, aucune mise à jour ne pourra s'installer
par-dessus l'application existante. Téléchargez-en une copie de secours
(`eas credentials` → Android → keystore) et rangez-la avec vos mots de passe.

**Suivi GPS en arrière-plan** : Expo Go ne le permet pas. Le suivi de position
quand l'application n'est pas à l'écran demandera cette version compilée (APK
EAS), avec les autorisations de localisation en arrière-plan à ajouter dans
`app.json` au moment de développer cette fonction.

---

## 5. Au quotidien

**Mettre à jour Makisha** (nouvelles migrations, nouvelle version du site) :

```bash
cd /opt/makisha && sudo git pull
sudo bash deploy/appliquer-migrations.sh
sudo bash deploy/deployer-web.sh
```

En cas de problème avec le nouveau site : `sudo bash deploy/deployer-web.sh --revenir`.

**Chaque mois** (30 minutes) :

- une restauration d'essai (`restauration.sh --essai distant:<dernière>`) ;
- `sudo apt update && sudo apt full-upgrade` (en plus des mises à jour
  automatiques), puis `sudo reboot` si demandé ;
- un coup d'œil à `sudo bash deploy/surveillance.sh` et à l'espace disque.

**Mettre à jour Supabase** (2 à 4 fois par an, hors des heures de travail) :

```bash
sudo bash /opt/makisha/deploy/sauvegarde.sh
sudo bash /opt/makisha/deploy/installer-supabase.sh --choisir-version
sudo bash /opt/makisha/deploy/installer-supabase.sh
```

Lire d'abord les changements dans
<https://github.com/supabase/supabase/blob/master/docker/CHANGELOG.md>. Si la
nouvelle version change la version majeure de Postgres, le script s'arrête :
il faut alors une sauvegarde puis une restauration complète dans une base
neuve (à faire accompagnée).

**Protection du navigateur (CSP)** : elle est d'abord en mode « observation ».
Après avoir parcouru toutes les pages du tableau de bord sans message
« Content-Security-Policy » dans la console du navigateur (F12), mettez
`CSP_APPLIQUEE="oui"` dans `/etc/makisha/config` puis
`sudo bash /opt/makisha/deploy/installer-supabase.sh --caddy`.

**Fonctions Edge (module 14)** : les fonctions de `supabase/functions/`
(notifications Mobile Money, envoi des relances) ne sont pas installées par
ces scripts (voir `supabase/functions/LISEZMOI.md`). Il faudra les copier dans
`/opt/supabase/docker/volumes/functions/`, mettre leurs secrets dans le `.env`
du serveur, et ouvrir dans `Caddyfile.modele` la seule route utile depuis
Internet (`/functions/v1/notification-mobile-money/*`) ; d'ici là, Caddy
refuse `/functions/v1/`.

**En cas d'alerte** :

| Alerte | Premier geste |
| --- | --- |
| Disque rempli | `sudo du -sh /var/backups/makisha /opt/supabase/docker/volumes/*` ; baisser `GARDER_JOURS_LOCAL` (les copies hors serveur restent 30 jours) |
| Conteneur arrêté | `cd /opt/supabase/docker && sudo docker compose ps` puis `sudo docker compose up -d` |
| Sauvegarde ratée | `sudo journalctl -u makisha-sauvegarde -n 50` |
| Site injoignable | `sudo systemctl status caddy` ; `sudo journalctl -u caddy -n 50` |

---

## 6. Où sont les choses sur le serveur

| Quoi | Où |
| --- | --- |
| Le projet (scripts, migrations, site) | `/opt/makisha` |
| Réglages de Makisha (sans secret) | `/etc/makisha/config` |
| Supabase (version épinglée, données) | `/opt/supabase/docker` (version : `/opt/supabase/VERSION`) |
| Secrets de Supabase | `/opt/supabase/docker/.env` (droits 600) |
| Phrase secrète des sauvegardes | `/etc/makisha/phrase-sauvegarde` (droits 600) |
| Accès au stockage distant | `/root/.config/rclone/rclone.conf` (droits 600) |
| Site en ligne | `/var/www/makisha/actuel` (3 versions gardées) |
| Configuration HTTPS | `/etc/caddy/Caddyfile` (modèle : `deploy/Caddyfile.modele`) |
| Sauvegardes locales | `/var/backups/makisha` |
| Journaux | `/var/log/makisha/` et `journalctl -t makisha-surveillance` |

Les fichiers de ce dossier :

| Fichier | Rôle |
| --- | --- |
| `config.exemple` | modèle des réglages (domaine, e-mail, stockage…) |
| `commun.sh` | outils partagés par les scripts |
| `preparer-serveur.sh` | étape 3 : sécurité et logiciels du serveur |
| `installer-supabase.sh` | étape 4 : Supabase épinglé, secrets, Caddy |
| `supabase.env.exemple` | aperçu (valeurs factices) des réglages de Supabase |
| `Caddyfile.modele` | modèle de la configuration HTTPS |
| `appliquer-migrations.sh` | étape 5 : tables et règles de la base |
| `creer-administrateur.sh` | étape 6 : premier compte administrateur |
| `deployer-web.sh` | étape 7 : construction et mise en ligne du site |
| `sauvegarde.sh` | étape 8 : sauvegarde quotidienne chiffrée |
| `restauration.sh` | étape 9 : restauration d'essai ou complète |
| `surveillance.sh` | étape 10 : contrôles toutes les 5 minutes |

---

## 7. Ce qu'il me faudra le jour J

- [ ] L'**adresse IP** du serveur et l'**accès SSH** (votre clé SSH déposée chez
      Contabo ; vous présente pour taper les mots de passe).
- [ ] Le **nom de domaine** et l'accès à sa zone DNS (ou les deux
      enregistrements `app` et `api` déjà créés vers l'adresse IP).
- [ ] L'**e-mail** à donner pour les certificats HTTPS.
- [ ] L'**accès au stockage des sauvegardes** : adresse du service, nom du
      seau, et les clés (que vous taperez vous-même).
- [ ] L'**e-mail, le nom et le téléphone** du premier administrateur (le mot de
      passe, c'est vous qui le taperez).
- [ ] Si vous les avez : l'adresse **ntfy** ou **Healthchecks**, un compte
      **UptimeRobot**, les réglages **SMTP**.
- [ ] Votre **compte Expo** (pour l'APK) et un téléphone Android de test.
- [ ] Votre **gestionnaire de mots de passe** ouvert, pour y ranger la phrase
      secrète des sauvegardes.
- [ ] Le dossier `deploy/` publié sur GitHub.
- [ ] Environ une demi-journée.
