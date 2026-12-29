#!/usr/bin/env bash
# =====================================================================
# Makisha — étape 2 : installer Supabase auto-hébergé (Docker) et le
# proxy HTTPS Caddy.
#
#   * récupère le dossier docker/ du dépôt officiel supabase/supabase à la
#     version épinglée SUPABASE_REF (SHA complet ou tag, jamais master) ;
#   * crée les secrets dans $SUPABASE_DOSSIER/docker/.env (droits 600,
#     sur le serveur seulement) ;
#   * règle l'authentification : inscription publique fermée, connexion par
#     téléphone + mot de passe sans SMS, e-mail pour le siège ;
#   * fichiers sur disque ; Studio jamais exposé sur Internet ;
#   * Caddy : https://app.<domaine> (tableau de bord), https://api.<domaine> (API).
#
# Usage :
#   sudo bash installer-supabase.sh --choisir-version   # propose une version et l'écrit dans les réglages
#   sudo bash installer-supabase.sh                     # installe ou met à jour (relançable)
#   sudo bash installer-supabase.sh --caddy             # régénère seulement la configuration de Caddy
#   sudo bash installer-supabase.sh --verifier          # contrôles seulement
# =====================================================================
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/commun.sh"

exiger_root
charger_config
MODE="${1:-installer}"

GITHUB_API="https://api.github.com/repos/supabase/supabase"

# ---------------------------------------------------------------------
# Choix de la version (dossier docker/ du dépôt officiel)
# ---------------------------------------------------------------------
choisir_version() {
  titre "Versions récentes du dossier docker/ de Supabase"
  local liste limite propose
  liste=$(curl -fsSL -m 30 "$GITHUB_API/commits?sha=master&path=docker&per_page=12") \
    || erreur "GitHub ne répond pas. Choisissez un commit sur https://github.com/supabase/supabase/commits/master/docker
   et écrivez son SHA complet dans SUPABASE_REF ($MAKISHA_CONFIG)."
  jq -r '.[] | "\(.sha)  \(.commit.committer.date[:10])  \(.commit.message | split("\n")[0] | .[:70])"' <<< "$liste"
  # On propose le dernier changement vieux d'au moins 14 jours : les régressions
  # éventuelles d'une version toute neuve ont eu le temps d'être corrigées.
  limite=$(date -u -d '14 days ago' +%Y-%m-%dT%H:%M:%SZ)
  propose=$(curl -fsSL -m 30 "$GITHUB_API/commits?sha=master&path=docker&per_page=1&until=$limite" | jq -r '.[0].sha // empty')
  [ -n "$propose" ] || erreur "Aucun commit trouvé avant $limite."
  echo
  info "Proposition (dernier changement de docker/ datant d'au moins 14 jours) : $propose"
  info "Images de cette version :"
  curl -fsSL -m 30 "https://raw.githubusercontent.com/supabase/supabase/$propose/docker/docker-compose.yml" \
    | grep -E '^\s+image:' | sed 's/^\s*image:\s*/     /' || true
  echo
  if confirmer "Épingler cette version dans $MAKISHA_CONFIG ?"; then
    regler_config SUPABASE_REF "$propose"
    ok "SUPABASE_REF=$propose"
    info "Étape suivante : sudo bash $0"
  else
    info "Rien n'a changé. Vous pouvez écrire vous-même un SHA de la liste dans SUPABASE_REF."
  fi
}

# ---------------------------------------------------------------------
# Récupération du dossier docker/ à la version épinglée
# ---------------------------------------------------------------------
verifier_ref() {
  case "$SUPABASE_REF" in
    "") erreur "SUPABASE_REF est vide : lancez d'abord sudo bash $0 --choisir-version" ;;
    master|main|HEAD|origin/*|refs/heads/*) erreur "SUPABASE_REF=$SUPABASE_REF : une branche bouge, il faut une version fixe (SHA complet ou tag)." ;;
  esac
  if [[ "$SUPABASE_REF" =~ ^[0-9a-f]+$ ]] && [ "${#SUPABASE_REF}" -ne 40 ]; then
    erreur "SUPABASE_REF doit être un SHA complet de 40 caractères (ou un tag)."
  fi
}

recuperer_source() {
  titre "Récupération de Supabase (docker/) à la version $SUPABASE_REF"
  install -d -m 755 "$SUPABASE_DOSSIER" "$SUPABASE_SOURCE"
  if [ ! -d "$SUPABASE_SOURCE/.git" ]; then
    git -C "$SUPABASE_SOURCE" init -q
    git -C "$SUPABASE_SOURCE" remote add origin "$SUPABASE_DEPOT"
  fi
  # Seul le dossier docker/ est téléchargé (le dépôt complet est très gros).
  git -C "$SUPABASE_SOURCE" config core.sparseCheckout true
  echo '/docker/' > "$SUPABASE_SOURCE/.git/info/sparse-checkout"
  if [[ "$SUPABASE_REF" =~ ^[0-9a-f]{40}$ ]]; then
    git -C "$SUPABASE_SOURCE" fetch -q --depth 1 --filter=blob:none origin "$SUPABASE_REF"
  else
    git -C "$SUPABASE_SOURCE" fetch -q --depth 1 --filter=blob:none origin "refs/tags/$SUPABASE_REF:refs/tags/$SUPABASE_REF"
    git -C "$SUPABASE_SOURCE" rev-parse -q --verify "refs/tags/$SUPABASE_REF^{commit}" >/dev/null \
      || erreur "« $SUPABASE_REF » n'est pas un tag du dépôt Supabase."
  fi
  git -C "$SUPABASE_SOURCE" checkout -q --force --detach FETCH_HEAD
  local sha
  sha=$(git -C "$SUPABASE_SOURCE" rev-parse HEAD)
  [ -f "$SUPABASE_SOURCE/docker/docker-compose.yml" ] || erreur "docker/docker-compose.yml introuvable à cette version."
  ok "Commit $sha"

  # Mise à jour d'une installation existante : une sauvegarde récente est exigée.
  if [ -f "$SUPABASE_DOSSIER/VERSION" ] && ! grep -q "$sha" "$SUPABASE_DOSSIER/VERSION"; then
    attention "Changement de version de Supabase : $(head -n 1 "$SUPABASE_DOSSIER/VERSION") -> $sha"
    if [ ! -f "$ETAT_DIR/derniere-sauvegarde" ] || [ -n "$(find "$ETAT_DIR/derniere-sauvegarde" -mmin +1440)" ]; then
      attention "Aucune sauvegarde réussie depuis 24 h : lancez d'abord sudo bash $DEPLOY_DIR/sauvegarde.sh"
    fi
    confirmer "Continuer la mise à jour ?" || exit 1
  fi

  # Copie vers le dossier de travail, sans toucher aux secrets ni aux données.
  install -d -m 755 "$SUPABASE_DOCKER"
  rsync -a \
    --exclude '.env' --exclude 'docker-compose.override.yml' \
    --exclude 'volumes/db/data' --exclude 'volumes/storage' \
    "$SUPABASE_SOURCE/docker/" "$SUPABASE_DOCKER/"
  printf '%s\nversion demandée : %s\ninstallée le : %s\n' "$sha" "$SUPABASE_REF" "$(date -Iseconds)" > "$SUPABASE_DOSSIER/VERSION"
}

# ---------------------------------------------------------------------
# Secrets et réglages (.env)
# ---------------------------------------------------------------------
alea_hex() { openssl rand -hex "$1"; }

# Jeton JWT (HS256) signé avec JWT_SECRET, valable 10 ans. Le secret passe
# par l'environnement de python3, jamais par la ligne de commande.
jwt_supabase() {
  ROLE="$1" SECRET_JWT="$2" python3 - <<'EOF'
import base64, hashlib, hmac, json, os, time
def b64(donnees):
    return base64.urlsafe_b64encode(donnees).rstrip(b"=").decode()
iat = int(time.time())
entete = b64(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
charge = b64(json.dumps({"role": os.environ["ROLE"], "iss": "supabase", "iat": iat,
                         "exp": iat + 10 * 365 * 24 * 3600}, separators=(",", ":")).encode())
signature = b64(hmac.new(os.environ["SECRET_JWT"].encode(), f"{entete}.{charge}".encode(), hashlib.sha256).digest())
print(f"{entete}.{charge}.{signature}")
EOF
}

# Vrai si la valeur est vide ou encore celle de l'exemple fourni par Supabase.
est_exemple() {
  local actuelle exemple
  actuelle=$(lire_env "$1")
  exemple=$(lire_env "$1" "$SUPABASE_DOCKER/.env.example")
  [ -z "$actuelle" ] || [ "$actuelle" = "$exemple" ]
}

# Crée un secret une seule fois : jamais remplacé s'il a déjà été généré.
secret_unique() {
  local cle=$1 valeur=$2
  grep -q "^${cle}=" "$SUPABASE_DOCKER/.env.example" "$SUPABASE_ENV" 2>/dev/null || return 0
  if est_exemple "$cle"; then
    regler_env "$cle" "$valeur"
    SECRETS_CREES+=("$cle")
  fi
}

preparer_env() {
  titre "Secrets et réglages (.env, droits 600)"
  [ -f "$SUPABASE_DOCKER/.env.example" ] || erreur ".env.example absent de la version de Supabase récupérée."
  local umask_avant
  umask_avant=$(umask)
  umask 077
  if [ ! -f "$SUPABASE_ENV" ]; then
    cp "$SUPABASE_DOCKER/.env.example" "$SUPABASE_ENV"
  fi
  chmod 600 "$SUPABASE_ENV"

  # Variables apparues dans une nouvelle version : ajoutées avec leur valeur d'exemple.
  local cle
  while IFS= read -r cle; do
    grep -q "^${cle}=" "$SUPABASE_ENV" || grep "^${cle}=" "$SUPABASE_DOCKER/.env.example" | head -n 1 >> "$SUPABASE_ENV"
  done < <(grep -oE '^[A-Z0-9_]+=' "$SUPABASE_DOCKER/.env.example" | tr -d '=')

  SECRETS_CREES=()
  secret_unique POSTGRES_PASSWORD "$(alea_hex 24)"
  local jwt_avant
  jwt_avant=$(lire_env JWT_SECRET)
  secret_unique JWT_SECRET "$(alea_hex 32)"
  local jwt
  jwt=$(lire_env JWT_SECRET)
  # Clés anon / service_role : refaites seulement si le secret JWT vient d'être créé.
  if [ "$jwt" != "$jwt_avant" ] || est_exemple ANON_KEY || est_exemple SERVICE_ROLE_KEY; then
    regler_env ANON_KEY "$(jwt_supabase anon "$jwt")"
    regler_env SERVICE_ROLE_KEY "$(jwt_supabase service_role "$jwt")"
    SECRETS_CREES+=(ANON_KEY SERVICE_ROLE_KEY)
  fi
  secret_unique DASHBOARD_PASSWORD "$(alea_hex 16)"
  secret_unique SECRET_KEY_BASE "$(alea_hex 48)"
  secret_unique VAULT_ENC_KEY "$(alea_hex 16)"          # exactement 32 caractères
  secret_unique PG_META_CRYPTO_KEY "$(alea_hex 16)"
  secret_unique LOGFLARE_PUBLIC_ACCESS_TOKEN "$(alea_hex 24)"
  secret_unique LOGFLARE_PRIVATE_ACCESS_TOKEN "$(alea_hex 24)"
  secret_unique LOGFLARE_API_KEY "$(alea_hex 24)"
  secret_unique LOGFLARE_LOGGER_BACKEND_API_KEY "$(alea_hex 24)"
  secret_unique S3_PROTOCOL_ACCESS_KEY_ID "$(alea_hex 16)"
  secret_unique S3_PROTOCOL_ACCESS_KEY_SECRET "$(alea_hex 32)"
  secret_unique MINIO_ROOT_PASSWORD "$(alea_hex 24)"
  if [ "${#SECRETS_CREES[@]}" -gt 0 ]; then
    ok "Secrets créés : ${SECRETS_CREES[*]}"
  else
    ok "Secrets déjà présents (conservés)"
  fi

  # Réglages non secrets
  regler_env DASHBOARD_USERNAME "makisha"
  regler_env POOLER_TENANT_ID "makisha"
  regler_env SITE_URL "https://$DOMAINE_APP"
  regler_env ADDITIONAL_REDIRECT_URLS "https://$DOMAINE_APP/**"
  regler_env API_EXTERNAL_URL "https://$DOMAINE_API"
  regler_env SUPABASE_PUBLIC_URL "https://$DOMAINE_API"
  regler_env JWT_EXPIRY "3600"
  # Aucune inscription libre : les comptes sont créés par l'administrateur.
  regler_env DISABLE_SIGNUP "true"
  regler_env ENABLE_ANONYMOUS_USERS "false"
  # « SIGNUP » est trompeur : ces deux lignes activent les MOYENS de connexion.
  # Siège : e-mail + mot de passe ; commerciaux : téléphone + mot de passe, sans SMS.
  regler_env ENABLE_EMAIL_SIGNUP "true"
  regler_env ENABLE_EMAIL_AUTOCONFIRM "false"
  regler_env ENABLE_PHONE_SIGNUP "true"
  regler_env ENABLE_PHONE_AUTOCONFIRM "true"
  # Comme en local : seuls les schémas public et graphql_public sont servis par l'API.
  regler_env PGRST_DB_SCHEMAS "public,graphql_public"
  regler_env STUDIO_DEFAULT_ORGANIZATION "Makisha"
  regler_env STUDIO_DEFAULT_PROJECT "Makisha"

  # Envoi des e-mails « mot de passe oublié » (facultatif)
  if [ -n "$SMTP_HOTE" ]; then
    regler_env SMTP_HOST "$SMTP_HOTE"
    regler_env SMTP_PORT "$SMTP_PORT"
    regler_env SMTP_USER "$SMTP_UTILISATEUR"
    regler_env SMTP_ADMIN_EMAIL "$SMTP_EXPEDITEUR"
    regler_env SMTP_SENDER_NAME "$SMTP_NOM_EXPEDITEUR"
    if est_exemple SMTP_PASS; then
      if [ -t 0 ]; then
        local mdp=""
        read -r -s -p "   Mot de passe du serveur d'envoi $SMTP_HOTE (non affiché) : " mdp; echo
        [ -n "$mdp" ] && regler_env SMTP_PASS "$mdp"
        unset mdp
      else
        attention "SMTP_PASS non renseigné : relancez ce script dans un terminal."
      fi
    fi
  fi

  # Garde-fou : aucune valeur d'exemple ne doit rester pour un secret.
  local reste=() valeur
  while IFS= read -r cle; do
    case "$cle" in
      OPENAI_API_KEY|DASHBOARD_USERNAME|GOOGLE_*) continue ;;
      SMTP_PASS|SMTP_USER) [ -z "$SMTP_HOTE" ] && continue ;;
    esac
    valeur=$(lire_env "$cle")
    if [ -n "$valeur" ] && est_exemple "$cle"; then
      reste+=("$cle")
    fi
  done < <(grep -oE '^[A-Z0-9_]*(PASSWORD|SECRET|KEY|TOKEN|PASS|_ID)[A-Z0-9_]*=' "$SUPABASE_ENV" | tr -d '=' | sort -u)
  if grep -v '^[[:space:]]*#' "$SUPABASE_ENV" | grep -qiE 'your-super-secret|this_password_is_insecure|your-encryption-key|your-tenant-id'; then
    reste+=("(valeur d'exemple « your-… » trouvée)")
  fi
  if [ "${#reste[@]}" -gt 0 ]; then
    erreur "Secrets encore à leur valeur d'exemple : ${reste[*]}
   Cette version de Supabase a de nouveaux secrets : à traiter avant de continuer (voir docker/CHANGELOG.md)."
  fi
  ok "Aucun secret d'exemple restant"
  umask "$umask_avant"
}

# ---------------------------------------------------------------------
# Réglages propres à Makisha, ajoutés sans modifier les fichiers de Supabase
# ---------------------------------------------------------------------
ecrire_override() {
  cat > "$SUPABASE_DOCKER/docker-compose.override.yml" <<EOF
# Généré par installer-supabase.sh (Makisha) — ne pas modifier à la main.
# Complète docker-compose.yml de Supabase ; docker compose le lit tout seul.
services:
  auth:
    environment:
      # Redit ici, quel que soit le nom des variables dans .env :
      GOTRUE_DISABLE_SIGNUP: "true"
      GOTRUE_EXTERNAL_EMAIL_ENABLED: "true"
      GOTRUE_EXTERNAL_PHONE_ENABLED: "true"
      GOTRUE_SMS_AUTOCONFIRM: "true"
      GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED: "false"
      # Même règle que la base (8 caractères minimum)
      GOTRUE_PASSWORD_MIN_LENGTH: "8"
      # E-mail « mot de passe oublié » en français (modèle publié avec le tableau de bord)
      GOTRUE_MAILER_SUBJECTS_RECOVERY: "Makisha — choisir un nouveau mot de passe"
      GOTRUE_MAILER_TEMPLATES_RECOVERY: "https://$DOMAINE_APP/courriels/recovery.html"
  storage:
    environment:
      # Fichiers (photos, reçus) enregistrés sur le disque du serveur, 10 Mo au plus
      STORAGE_BACKEND: "file"
      FILE_SIZE_LIMIT: "10485760"
EOF
  ok "docker-compose.override.yml écrit"
}

# ---------------------------------------------------------------------
# Contrôles de la configuration fusionnée
# ---------------------------------------------------------------------
verifier_compose() {
  titre "Contrôle de la configuration Docker"
  local min version json service image pg_image pg_donnees chemin cible
  version=$(docker compose version --short | sed 's/^v//')
  min="2.20.0"
  [ "$(printf '%s\n%s\n' "$min" "$version" | sort -V | head -n 1)" = "$min" ] || erreur "docker compose $version trop ancien (>= $min)."
  json=$(dc config --format json) || erreur "docker compose config a échoué."
  for service in db auth rest storage kong studio meta realtime; do
    jq -e --arg s "$service" '.services[$s]' <<< "$json" >/dev/null \
      || erreur "Service « $service » absent de cette version de Supabase : version incompatible avec ces scripts."
  done
  jq -e '.ip == "127.0.0.1"' /etc/docker/daemon.json >/dev/null 2>&1 \
    || erreur "/etc/docker/daemon.json doit contenir \"ip\": \"127.0.0.1\" (lancez preparer-serveur.sh)."

  # Version de Postgres de l'image et des données déjà présentes
  image=$(jq -r '.services.db.image' <<< "$json")
  pg_image=$(sed -E 's/.*:([0-9]+)\..*/\1/' <<< "$image")
  chemin=$(jq -r '.services.db.volumes[]? | select(.target == "/var/lib/postgresql/data") | .source' <<< "$json" | head -n 1)
  [ -n "$chemin" ] || erreur "Dossier des données de la base introuvable dans docker-compose.yml."
  echo "$chemin" > "$ETAT_DIR/chemin-donnees-base"
  if [ -f "$chemin/PG_VERSION" ]; then
    pg_donnees=$(cat "$chemin/PG_VERSION")
    [ "$pg_donnees" = "$pg_image" ] || erreur "Les données sont en Postgres $pg_donnees, la nouvelle image en Postgres $pg_image :
   passage de version majeure = sauvegarde puis restauration complète dans une base neuve (voir LISEZMOI.md)."
  fi
  info "Base : $image"
  [ "$pg_image" = "17" ] || attention "Les tests locaux de Makisha tournent sur Postgres 17 ; cette version utilise Postgres $pg_image."

  # Dossier des fichiers (photos…) sur le serveur, utilisé par les sauvegardes
  cible=$(jq -r '.services.storage.environment.FILE_STORAGE_BACKEND_PATH // "/var/lib/storage"' <<< "$json")
  chemin=$(jq -r --arg c "$cible" '.services.storage.volumes[]? | select(.target == $c) | .source' <<< "$json" | head -n 1)
  [ -n "$chemin" ] || erreur "Dossier des fichiers du stockage introuvable (cible $cible)."
  [ "$(jq -r '.services.storage.environment.STORAGE_BACKEND' <<< "$json")" = "file" ] || erreur "Le stockage n'est pas réglé sur le disque."
  install -d -m 755 "$ETAT_DIR"
  echo "$chemin" > "$ETAT_DIR/chemin-stockage"
  info "Fichiers : $chemin"
  ok "Configuration valide"
}

demarrer() {
  titre "Téléchargement des images et démarrage (plusieurs minutes la première fois)"
  dc pull -q
  dc up -d --remove-orphans
  attendre_services 900 || erreur "Supabase n'a pas démarré correctement : sudo docker compose -f $SUPABASE_DOCKER/docker-compose.yml logs --tail 50"
  ok "Tous les services tournent"
}

# Aucun port de conteneur ne doit être joignable depuis Internet.
verifier_ports() {
  titre "Contrôle des ports"
  local exposes
  exposes=$(dc ps --format json | jq -rs 'flatten | .[] | .Service as $s | .Publishers[]?
              | select((.PublishedPort // 0) > 0) | select(.URL != "127.0.0.1")
              | "\($s) \(.URL):\(.PublishedPort)"')
  if [ -n "$exposes" ]; then
    dc stop
    erreur "Ports de conteneurs ouverts sur Internet (services arrêtés par sécurité) :
$exposes"
  fi
  ok "Ports des conteneurs limités à 127.0.0.1 ; seuls 22, 80 et 443 sont ouverts (ufw)"
}

# L'inscription libre doit être refusée, la connexion par téléphone acceptée.
verifier_auth() {
  titre "Contrôle de l'authentification"
  local anon port reglages code
  anon=$(lire_env ANON_KEY)
  port=$(lire_env KONG_HTTP_PORT); port=${port:-8000}
  reglages=$(curl -fsS -m 15 -H "apikey: $anon" "http://127.0.0.1:$port/auth/v1/settings") \
    || erreur "L'authentification ne répond pas (http://127.0.0.1:$port/auth/v1/settings)."
  jq -e '.disable_signup == true' <<< "$reglages" >/dev/null || erreur "L'inscription publique n'est PAS fermée."
  jq -e '.external.phone == true and .external.email == true' <<< "$reglages" >/dev/null \
    || erreur "Connexion par téléphone ou par e-mail désactivée."
  jq -e '.phone_autoconfirm == true' <<< "$reglages" >/dev/null || erreur "La confirmation par SMS est encore demandée."
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 15 -H "apikey: $anon" -H 'Content-Type: application/json' \
    --data '{"email":"essai-inscription@example.com","password":"Essai-inscription-2026"}' \
    "http://127.0.0.1:$port/auth/v1/signup")
  case "$code" in
    2*) erreur "Une inscription libre a été ACCEPTÉE (code $code) : vérifiez DISABLE_SIGNUP." ;;
    *) ok "Inscription libre refusée (code $code) ; téléphone + mot de passe sans SMS ; e-mail pour le siège" ;;
  esac
}

# ---------------------------------------------------------------------
# Caddy : HTTPS automatique
# ---------------------------------------------------------------------
configurer_caddy() {
  titre "Proxy HTTPS (Caddy)"
  local port ip_serveur ip_dns d entete_csp
  port=$(lire_env KONG_HTTP_PORT); port=${port:-8000}

  # Page d'attente tant que le tableau de bord n'est pas déployé
  install -d -m 755 "$WEB_RACINE/versions"
  if [ ! -e "$WEB_RACINE/actuel" ]; then
    install -d -m 755 "$WEB_RACINE/versions/attente"
    printf '<!doctype html><html lang="fr"><meta charset="utf-8"><title>Makisha</title><p>Makisha : installation en cours.</p></html>\n' \
      > "$WEB_RACINE/versions/attente/index.html"
    chmod 644 "$WEB_RACINE/versions/attente/index.html"
    ln -sfn versions/attente "$WEB_RACINE/actuel"
  fi

  if [ "$CSP_APPLIQUEE" = "oui" ]; then entete_csp="Content-Security-Policy"; else entete_csp="Content-Security-Policy-Report-Only"; fi
  sed -e "s|__DOMAINE_APP__|$DOMAINE_APP|g" \
      -e "s|__DOMAINE_API__|$DOMAINE_API|g" \
      -e "s|__EMAIL_CERTIFICATS__|$EMAIL_CERTIFICATS|g" \
      -e "s|__RACINE_WEB__|$WEB_RACINE|g" \
      -e "s|__PORT_KONG__|$port|g" \
      -e "s|__ENTETE_CSP__|$entete_csp|g" \
      "$DEPLOY_DIR/Caddyfile.modele" > /etc/caddy/Caddyfile.nouveau
  caddy validate --config /etc/caddy/Caddyfile.nouveau --adapter caddyfile >/dev/null 2>&1 \
    || { caddy validate --config /etc/caddy/Caddyfile.nouveau --adapter caddyfile; erreur "Caddyfile invalide."; }
  [ -f /etc/caddy/Caddyfile ] && cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.precedent
  mv /etc/caddy/Caddyfile.nouveau /etc/caddy/Caddyfile
  chmod 644 /etc/caddy/Caddyfile
  systemctl reload caddy || systemctl restart caddy
  ok "Caddy rechargé ($entete_csp)"

  # Les certificats ne s'obtiennent que si les deux noms pointent sur ce serveur.
  ip_serveur=$(ip -4 route get 192.0.2.1 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit }}')
  for d in "$DOMAINE_APP" "$DOMAINE_API"; do
    ip_dns=$(getent ahostsv4 "$d" | awk 'NR == 1 { print $1 }')
    if [ -z "$ip_dns" ]; then
      attention "$d n'existe pas encore dans le DNS : créez l'enregistrement A vers $ip_serveur."
    elif [ "$ip_dns" != "$ip_serveur" ]; then
      attention "$d pointe sur $ip_dns, pas sur ce serveur ($ip_serveur)."
    else
      ok "$d -> $ip_serveur"
    fi
  done
}

verifier_public() {
  titre "Contrôle depuis l'adresse publique"
  local anon code i
  anon=$(lire_env ANON_KEY)
  for i in $(seq 1 24); do
    code=$(curl -s -o /dev/null -w '%{http_code}' -m 10 -H "apikey: $anon" "https://$DOMAINE_API/auth/v1/health" || true)
    [ "$code" = "200" ] && break
    sleep 5
  done
  if [ "$code" = "200" ]; then ok "https://$DOMAINE_API répond (certificat valide)"; else attention "https://$DOMAINE_API ne répond pas encore (code $code) : DNS ou certificat en attente ?"; return 0; fi
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 10 "https://$DOMAINE_API/")
  [ "$code" = "404" ] && ok "Studio n'est pas visible depuis Internet" || attention "https://$DOMAINE_API/ répond $code (404 attendu)."
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 10 "https://$DOMAINE_APP/")
  [ "$code" = "200" ] && ok "https://$DOMAINE_APP répond" || attention "https://$DOMAINE_APP répond $code."
}

# ---------------------------------------------------------------------
case "$MODE" in
  --choisir-version)
    choisir_version
    ;;
  --caddy)
    exiger_domaine; exiger_supabase
    configurer_caddy; verifier_public
    ;;
  --verifier)
    exiger_domaine; exiger_supabase
    verifier_compose; verifier_ports; verifier_auth; verifier_public
    ;;
  installer)
    exiger_domaine
    command -v docker >/dev/null || erreur "Docker absent : lancez d'abord preparer-serveur.sh."
    command -v caddy >/dev/null || erreur "Caddy absent : lancez d'abord preparer-serveur.sh."
    verifier_ref
    recuperer_source
    preparer_env
    ecrire_override
    verifier_compose
    demarrer
    verifier_ports
    verifier_auth
    ecrire_env_applis
    configurer_caddy
    verifier_public
    titre "Supabase est installé"
    info "Version : $(head -n 1 "$SUPABASE_DOSSIER/VERSION")"
    info "Secrets : $SUPABASE_ENV (droits 600, jamais à copier dans le dépôt)"
    info "Étape suivante : sudo bash $DEPLOY_DIR/appliquer-migrations.sh"
    ;;
  *)
    erreur "Option inconnue : $MODE (voir l'en-tête du script)."
    ;;
esac
