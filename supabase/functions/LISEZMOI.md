# Branchements externes (module 14)

Envoi automatique des relances par SMS et WhatsApp, vérification automatique
du Mobile Money, relevé consultable par les revendeurs.

**Tout est éteint au départ.** Tant que rien n'est branché, Makisha marche
comme avant : chaque relance s'envoie en un clic depuis la page Relances
(WhatsApp ou SMS déjà écrit, ou appel), et le siège confirme lui-même chaque
encaissement Mobile Money.

Aucune clé ne va dans le dépôt ni dans les applications (cahier, 7.3) : elles
vont dans les **secrets des fonctions Edge** de Supabase (`supabase/functions/.env`
en local, jamais envoyé sur GitHub ; la liste est dans `.env.example`).

## Ce qui est prêt

| Quoi | Où | Prêt ? |
| --- | --- | --- |
| Interrupteurs (4), tous éteints | Administration › Réglages › Branchements externes | oui |
| Envoi des relances, suivi envoyée / échouée | fonction `envoyer-relances` | oui ; reste à choisir le fournisseur |
| Adaptateur « HTTP générique » (passerelles SMS) | `envoyer-relances/adaptateurs.ts` | oui, réglé par variables |
| WhatsApp Cloud API (Meta) | `envoyer-relances/adaptateurs.ts` | squelette à vérifier |
| Réception des notifications Mobile Money, signature vérifiée | fonction `notification-mobile-money` | oui |
| Rapprochement automatique avec l'encaissement saisi | base (`fn_rapprocher_notification_mobile_money`) | oui |
| Adaptateurs Airtel, Moov, Orange, Nita | `notification-mobile-money/operateurs.ts` | squelettes : format à obtenir au contrat |
| Notifications non rapprochées, pour le siège | page Paiements (s'affiche seulement s'il y en a) | oui |
| Lien de consultation du relevé | fiche d'un revendeur › menu ⋮ › Lien de consultation ; page `/releve/…` | oui, sans fournisseur |

Les règles sont dans la migration `supabase/migrations/20261229000001_integrations.sql`
et vérifiées par `supabase/tests/scenario_integrations.sql` (`npm run base:tester`).

## Mettre en service (une fois pour toutes)

1. Mettre les deux fonctions sur le serveur Contabo (Supabase installé par
   `deploy/`, voir `deploy/LISEZMOI.md`). Elles se protègent elles-mêmes (clé
   ou signature) : la vérification du jeton Supabase est désactivée pour elles.

   ```bash
   sudo cp -r /opt/makisha/supabase/functions/* /opt/supabase/docker/volumes/functions/
   ```

   Ouvrir ensuite dans `deploy/Caddyfile.modele` la seule route utile depuis
   Internet, `/functions/v1/notification-mobile-money/*` (les relances sont
   appelées depuis le serveur lui-même), puis relancer Caddy.

2. Créer la clé des tâches et les secrets des fournisseurs (liste dans
   `.env.example`), les ajouter au `.env` du serveur (`/opt/supabase/docker/.env`)
   avec `FUNCTIONS_VERIFY_JWT=false`, puis redémarrer le service des fonctions :

   ```bash
   openssl rand -base64 32        # → MAKISHA_CLE_TACHES
   cd /opt/supabase/docker && sudo docker compose up -d functions
   ```

3. Allumer le branchement voulu dans **Administration › Réglages ›
   Branchements externes** (administrateur), seulement quand le fournisseur
   est branché.

Pour essayer en local : `supabase functions serve --no-verify-jwt --env-file supabase/functions/.env`
(il faut l'exécution des fonctions : `edge_runtime.enabled` dans `supabase/config.jsonc`).

## 1. Relances par SMS et WhatsApp

### Comment ça marche

- Chaque matin, la base prépare les rappels et relances (module 9, inchangé).
- `envoyer-relances` passe régulièrement : elle prend les relances SMS et
  WhatsApp **à envoyer** dont l'heure est passée, des canaux **allumés** dans
  les réglages **et** branchés ici, et les confie au fournisseur.
- Chaque relance est notée : **envoyée** (avec la référence du fournisseur),
  **échouée** (avec la raison, le siège peut la refaire en un clic), ou laissée
  à envoyer après une panne passagère (3 essais au plus, à 15 minutes d'écart).
- Les appels ne partent jamais tout seuls. Une commande payée arrête ses
  relances, même pendant l'envoi.

### La faire passer régulièrement

Toutes les 15 minutes de 8 h à 20 h (heure de Niamey = UTC+1), au choix :

**Sur Supabase** (extensions `pg_cron` et `pg_net` à activer dans
Database › Extensions ; la clé est gardée dans le coffre « Vault ») :

```sql
select vault.create_secret('<la valeur de MAKISHA_CLE_TACHES>', 'makisha_cle_taches');

select cron.schedule('makisha-envoyer-relances', '*/15 7-18 * * *', $$
  select net.http_post(
    url := 'https://api.<votre-domaine>/functions/v1/envoyer-relances',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'makisha_cle_taches')),
    body := '{}'::jsonb
  )
$$);
```

**Ou depuis un serveur** (crontab, horloge en UTC) :

```cron
*/15 7-18 * * * curl -fsS -X POST -H "Authorization: Bearer $MAKISHA_CLE_TACHES" https://api.<votre-domaine>/functions/v1/envoyer-relances
```

La réponse dit combien de relances sont parties, ont échoué ou sont reportées.

### Brancher un fournisseur SMS

À obtenir avec le contrat :

- l'adresse de l'API d'envoi et sa documentation (méthode, champs, réponse) ;
- la **clé d'API** ;
- un **nom d'expéditeur** autorisé (ex. MAKISHA) ;
- le format des numéros attendu (+227…, 227… ou 8 chiffres) ;
- où lire l'identifiant du message dans la réponse, et comment l'API signale
  un refus (code HTTP, ou un champ « status ») ;
- les tarifs, la limite d'envois par seconde, et un compte d'essai.

Puis `RELANCES_SMS_ADAPTATEUR=http` et les variables `SMS_HTTP_…` (détail
dans `adaptateurs.ts`). Exemple pour une API JSON avec une clé en en-tête :

```env
RELANCES_SMS_ADAPTATEUR=http
SMS_HTTP_URL=https://api.fournisseur.example/v1/sms
SMS_HTTP_CLE=...
SMS_HTTP_ENTETES={"Authorization": "Bearer {cle}"}
SMS_HTTP_CORPS={"to": "{destinataire}", "from": "{expediteur}", "text": "{message}"}
SMS_HTTP_EXPEDITEUR=MAKISHA
SMS_HTTP_CHAMP_REFERENCE=messages.0.id
```

Si l'API ne se règle pas ainsi, écrire un adaptateur dans `adaptateurs.ts`
(une fonction qui rend un `Envoyeur`) et l'ajouter dans `envoyeurDuCanal`.

### Brancher WhatsApp

Deux chemins : un fournisseur qui revend WhatsApp avec une API simple
(adaptateur `http`, comme le SMS), ou directement la **WhatsApp Cloud API**
de Meta (adaptateur `meta`, squelette à vérifier). Pour Meta, il faut :

- un compte **WhatsApp Business** validé (Meta Business Manager) et un numéro dédié ;
- un **jeton d'accès permanent** (utilisateur système) et le « Phone number ID » ;
- des **modèles de message approuvés** par Meta, en français et en haoussa
  (le zarma n'existe pas chez Meta : le français le remplace) — un pour le
  rappel avant l'échéance, un pour la relance après. Meta refuse le texte libre
  hors des 24 h qui suivent un message du revendeur. Paramètres dans l'ordre :
  - avant : revendeur, commande, montant, échéance ;
  - après : revendeur, commande, jours de retard, reste à payer.

Une relance sans commande (message libre écrit par le siège) n'a pas de
modèle : elle passe « échouée » avec la raison, et s'envoie en un clic.

### Notifications urgentes par SMS (cahier, 5.3)

Pas encore branchées : l'adaptateur SMS ci-dessus pourra les envoyer quand
le fournisseur sera choisi.

## 2. Vérification automatique du Mobile Money

### Comment ça marche

- L'opérateur appelle l'adresse de Makisha à chaque paiement reçu.
  `notification-mobile-money` vérifie la **signature**, garde la notification
  telle quelle, puis la base cherche l'encaissement saisi par le commercial
  (même mode, même référence de transaction, sans tenir compte des espaces
  ni des majuscules).
- **Tout correspond** (montant égal, et même téléphone quand les deux sont
  connus) : l'encaissement « en attente » est **confirmé** ; « confirmé par »
  reste vide (c'est l'opérateur qui l'a vérifié).
- **Sinon** (montant différent, téléphone différent, encaissement rejeté ou
  pas encore saisi) : la notification reste **non rapprochée** et apparaît en
  haut de la page Paiements, avec la raison. Le siège vérifie, puis « Classer ».
- Jamais de confirmation si le montant diffère ; jamais deux fois (une même
  notification renvoyée est gardée une fois, une même transaction notifiée à
  nouveau est un « doublon »).
- La notification arrive souvent avant la saisie du commercial (envoyée quand
  le réseau revient) : toutes les 10 minutes, la base réessaie celles de la
  semaine. La migration programme cette tâche si `pg_cron` est déjà activé
  quand elle passe ; sinon, une fois `pg_cron` activé :

  ```sql
  select cron.schedule('makisha-rapprochement-mobile-money', '*/10 * * * *',
    'select public.fn_rapprocher_notifications_en_attente()');
  ```

### À obtenir de chaque opérateur (Airtel Money, Moov Money, Orange Money, Nita)

- le contrat marchand et la **documentation des notifications** (« callback »,
  « webhook », « IPN ») : les champs envoyés, le statut « réussi », le montant ;
- la méthode de **signature** et le **secret** partagé (sinon : un jeton secret
  dans l'adresse, et la liste des adresses IP de l'opérateur) ;
- la **référence** de la transaction : ce doit être celle que le payeur reçoit
  par SMS et que le commercial saisit, sinon le rapprochement est impossible ;
- si l'opérateur renvoie ses notifications (et avec quel identifiant), et la
  réponse qu'il attend ;
- un environnement d'essai.

**Adresse de rappel à donner à l'opérateur :**

```text
https://api.<votre-domaine>/functions/v1/notification-mobile-money/airtel
https://api.<votre-domaine>/functions/v1/notification-mobile-money/moov
https://api.<votre-domaine>/functions/v1/notification-mobile-money/orange
https://api.<votre-domaine>/functions/v1/notification-mobile-money/nita
```

Puis, dans `notification-mobile-money/operateurs.ts` : écrire `verifier` et
`lire` pour cet opérateur d'après sa documentation, passer `pret` à `true`,
mettre son secret dans `MOMO_<OPERATEUR>_SECRET`, redéployer, et allumer
« Vérification automatique du Mobile Money » dans les réglages. Sans secret,
l'adresse répond « inconnu » ; avec un secret mais un adaptateur pas prêt,
elle répond 501.

### Format générique signé (prêt)

Pour un agrégateur de paiement ou pour les essais : `…/notification-mobile-money/generique`,
secret `MOMO_GENERIQUE_SECRET`. Ne laisser ce secret en place que s'il sert :
qui le connaît peut faire confirmer un encaissement.

```bash
CORPS='{"identifiant":"essai-1","mode":"airtel_money","reference":"MP2612.1234","montant":5000,"telephone":"+22790123456","statut":"reussie"}'
H=$(date +%s)
SIG=$(printf '%s.%s' "$H" "$CORPS" | openssl dgst -sha256 -hmac "$MOMO_GENERIQUE_SECRET" -hex | sed 's/^.* //')
curl -X POST https://api.<votre-domaine>/functions/v1/notification-mobile-money/generique \
  -H "Content-Type: application/json" -H "X-Makisha-Horodatage: $H" -H "X-Makisha-Signature: $SIG" -d "$CORPS"
```

Une notification signée il y a plus de 5 minutes est refusée.

## 3. Lien de consultation pour les revendeurs

Ne dépend d'aucun fournisseur. Il faut seulement que le tableau de bord soit
en ligne : le lien reprend son adresse (`https://…/releve/<jeton>`).

- Allumer « Liens de consultation pour les revendeurs » dans les réglages.
- Sur la fiche d'un revendeur, menu ⋮ › **Lien de consultation** › Créer un
  lien : il est montré **une seule fois**, à copier ou à envoyer par WhatsApp
  (message déjà écrit). Le siège voit ensuite s'il est actif, combien de fois
  il a été ouvert, et peut le révoquer. Un nouveau lien remplace l'ancien.
- Le revendeur voit, sans compte : son nom, ses commandes non soldées (numéro,
  date, total, payé, reste, échéance, retard) et ses 10 derniers paiements
  avec leur statut. Rien d'autre : ni plafond de crédit, ni commercial, ni
  autre revendeur.
- Un lien vaut 90 jours (réglage `integration_consultation_jours`, de 1 à 365).

Sécurité : le jeton fait 32 octets tirés au hasard (impossible à deviner, même
par des millions d'essais) ; la base n'en garde que l'empreinte SHA-256 ; un
lien inconnu, révoqué ou expiré reçoit toujours la même réponse vide (rien à
apprendre en essayant) ; la page ne transmet pas son adresse aux sites
ouverts depuis elle et n'est pas indexée.
