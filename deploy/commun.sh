#!/usr/bin/env bash
# =====================================================================
# Makisha — outils communs aux scripts de mise en service.
# Ce fichier n'est pas lancé seul : les autres scripts le chargent.
# =====================================================================
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPOT="$(cd "$DEPLOY_DIR/.." && pwd)"
MAKISHA_CONFIG="${MAKISHA_CONFIG:-/etc/makisha/config}"
ETAT_DIR="/var/lib/makisha"
JOURNAL_DIR="/var/log/makisha"

# ---------------------------------------------------------------------
# Messages
# ---------------------------------------------------------------------
if [ -t 1 ]; then
  _V=$'\e[32m'; _J=$'\e[33m'; _R=$'\e[31m'; _G=$'\e[1m'; _N=$'\e[0m'
else
  _V=""; _J=""; _R=""; _G=""; _N=""
fi
titre()     { printf '\n%s== %s ==%s\n' "$_G" "$*" "$_N"; }
info()      { printf '   %s\n' "$*"; }
ok()        { printf '%s[ok]%s %s\n' "$_V" "$_N" "$*"; }
attention() { printf '%s[attention]%s %s\n' "$_J" "$_N" "$*" >&2; }
erreur()    { printf '%s[erreur]%s %s\n' "$_R" "$_N" "$*" >&2; exit 1; }

# Question oui/non (non par défaut). Hors terminal : non.
confirmer() {
  local reponse=""
  [ -t 0 ] || return 1
  read -r -p "$1 [o/N] " reponse
  [[ "$reponse" =~ ^[oOyY]$ ]]
}

exiger_root() {
  [ "${EUID:-$(id -u)}" -eq 0 ] || erreur "À lancer en administrateur : sudo bash $0 $*"
}

# ---------------------------------------------------------------------
# Configuration (/etc/makisha/config)
# ---------------------------------------------------------------------
charger_config() {
  [ -f "$MAKISHA_CONFIG" ] || erreur "Réglages introuvables : $MAKISHA_CONFIG
   Copiez le modèle : sudo mkdir -p /etc/makisha && sudo cp $DEPLOY_DIR/config.exemple $MAKISHA_CONFIG
   puis remplissez-le : sudo nano $MAKISHA_CONFIG"
  # Le fichier est exécuté par root : il doit appartenir à root et ne pas être modifiable par d'autres.
  if [ "$(stat -c %u "$MAKISHA_CONFIG")" != "0" ] || [ -n "$(find "$MAKISHA_CONFIG" -perm /022)" ]; then
    erreur "$MAKISHA_CONFIG doit appartenir à root et n'être modifiable que par lui (sudo chown root:root, sudo chmod 640)."
  fi
  # shellcheck source=/dev/null
  . "$MAKISHA_CONFIG"

  : "${DOMAINE:=}" "${SOUS_DOMAINE_APP:=app}" "${SOUS_DOMAINE_API:=api}" "${EMAIL_CERTIFICATS:=}"
  : "${FUSEAU_HORAIRE:=Africa/Niamey}" "${UTILISATEUR_ADMIN:=makisha}" "${TAILLE_SWAP:=4G}"
  : "${SUPABASE_DEPOT:=https://github.com/supabase/supabase.git}" "${SUPABASE_REF:=}"
  : "${SUPABASE_DOSSIER:=/opt/supabase}"
  : "${WEB_RACINE:=/var/www/makisha}" "${NODE_IMAGE:=node:22-bookworm-slim}" "${CSP_APPLIQUEE:=non}"
  : "${SMTP_HOTE:=}" "${SMTP_PORT:=587}" "${SMTP_UTILISATEUR:=}" "${SMTP_EXPEDITEUR:=}" "${SMTP_NOM_EXPEDITEUR:=Makisha}"
  : "${SAUVEGARDE_DOSSIER:=/var/backups/makisha}" "${SAUVEGARDE_HEURE:=02:30}"
  : "${RCLONE_DESTINATION:=sauvegardes:makisha-sauvegardes/quotidiennes}"
  : "${GARDER_JOURS_LOCAL:=30}" "${GARDER_JOURS_DISTANT:=30}" "${GARDER_MINIMUM:=7}"
  : "${PHRASE_SAUVEGARDE_FICHIER:=/etc/makisha/phrase-sauvegarde}" "${URL_PING_SAUVEGARDE:=}"
  : "${ALERTE_URL:=}" "${URL_PING_SURVEILLANCE:=}" "${SEUIL_DISQUE:=85}"

  DOMAINE_APP="${SOUS_DOMAINE_APP}.${DOMAINE}"
  DOMAINE_API="${SOUS_DOMAINE_API}.${DOMAINE}"
  SUPABASE_DOCKER="$SUPABASE_DOSSIER/docker"
  SUPABASE_SOURCE="$SUPABASE_DOSSIER/source"
  SUPABASE_ENV="$SUPABASE_DOCKER/.env"
  export DOMAINE_APP DOMAINE_API SUPABASE_DOCKER SUPABASE_SOURCE SUPABASE_ENV
}

# Refuse de continuer si le domaine est encore celui de l'exemple.
exiger_domaine() {
  if [ -z "$DOMAINE" ] || [[ "$DOMAINE" == *".example" ]] || [[ "$DOMAINE" == *"/"* ]]; then
    erreur "DOMAINE n'est pas rempli correctement dans $MAKISHA_CONFIG (exemple : makisha.ne, sans https://)."
  fi
  if [ -z "$EMAIL_CERTIFICATS" ] || [[ "$EMAIL_CERTIFICATS" == *".example" ]]; then
    erreur "EMAIL_CERTIFICATS n'est pas rempli dans $MAKISHA_CONFIG."
  fi
}

# Écrit (ou remplace) une ligne CLE="valeur" dans le fichier de réglages.
regler_config() {
  local cle=$1 valeur=$2
  if grep -q "^${cle}=" "$MAKISHA_CONFIG"; then
    CLE="$cle" VAL="$valeur" awk '
      index($0, ENVIRON["CLE"] "=") == 1 { print ENVIRON["CLE"] "=\"" ENVIRON["VAL"] "\""; next }
      { print }' "$MAKISHA_CONFIG" > "$MAKISHA_CONFIG.tmp"
    cat "$MAKISHA_CONFIG.tmp" > "$MAKISHA_CONFIG" && rm -f "$MAKISHA_CONFIG.tmp"
  else
    printf '%s="%s"\n' "$cle" "$valeur" >> "$MAKISHA_CONFIG"
  fi
}

# ---------------------------------------------------------------------
# Fichier .env de Supabase (sur le serveur seulement, droits 600)
# ---------------------------------------------------------------------
# Lit la valeur d'une variable sans exécuter le fichier.
lire_env() {
  local cle=$1 fichier=${2:-$SUPABASE_ENV}
  [ -f "$fichier" ] || return 0
  grep -E "^${cle}=" "$fichier" | tail -n 1 | cut -d= -f2- \
    | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"
}

# Écrit (ou remplace) CLE=valeur. La valeur passe par l'environnement
# (jamais sur la ligne de commande, visible par « ps »).
regler_env() {
  local cle=$1 valeur=$2 fichier=${3:-$SUPABASE_ENV}
  if grep -q "^${cle}=" "$fichier"; then
    CLE="$cle" VAL="$valeur" awk '
      index($0, ENVIRON["CLE"] "=") == 1 { print ENVIRON["CLE"] "=" ENVIRON["VAL"]; next }
      { print }' "$fichier" > "$fichier.tmp"
    cat "$fichier.tmp" > "$fichier" && rm -f "$fichier.tmp"
  else
    printf '%s=%s\n' "$cle" "$valeur" >> "$fichier"
  fi
}

exiger_supabase() {
  [ -f "$SUPABASE_ENV" ] || erreur "Supabase n'est pas installé ($SUPABASE_ENV absent) : lancez d'abord installer-supabase.sh."
}

# ---------------------------------------------------------------------
# Docker et base de données
# ---------------------------------------------------------------------
# docker compose lancé dans le dossier de Supabase (charge .env et docker-compose.override.yml).
dc() {
  (cd "$SUPABASE_DOCKER" && docker compose "$@")
}

# psql dans le conteneur de la base. Le mot de passe est pris dans
# l'environnement du conteneur : il n'apparaît jamais sur le serveur.
#   psql_db UTILISATEUR BASE [options psql...]   (le SQL arrive par l'entrée standard)
psql_db() {
  local utilisateur=$1 base=$2
  shift 2
  dc exec -T db sh -c 'u=$1; b=$2; shift 2; PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -q -h 127.0.0.1 -U "$u" -d "$b" -v ON_ERROR_STOP=1 "$@"' \
    sh "$utilisateur" "$base" "$@"
}

# Requête courte, résultat brut (une ligne par résultat, colonnes séparées par une tabulation).
#   sql_valeur "SELECT …" [base]
sql_valeur() {
  local base=${2:-postgres}
  printf '%s\n' "$1" | psql_db supabase_admin "$base" -t -A -F "$(printf '\t')"
}

attendre_base() {
  local i
  for i in $(seq 1 60); do
    if dc exec -T db pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
      return 0
    fi
    sleep 3
  done
  erreur "La base de données ne répond pas (docker compose logs db)."
}

# État des conteneurs : « service<TAB>état<TAB>santé » (format JSON de compose, ancien ou récent).
etat_conteneurs() {
  dc ps --all --format json | jq -rs 'flatten | .[] | "\(.Service)\t\(.State)\t\(.Health // "")"'
}

# Attend que tous les services soient démarrés et en bonne santé.
attendre_services() {
  local delai=${1:-600} fin attendus lignes pas_prets
  fin=$((SECONDS + delai))
  attendus=$(dc config --services | wc -l)
  while :; do
    lignes=$(etat_conteneurs 2>/dev/null || true)
    pas_prets=$(awk -F'\t' '$2 != "running" || ($3 != "" && $3 != "healthy")' <<< "$lignes")
    if [ -z "$pas_prets" ] && [ "$(grep -c . <<< "$lignes")" -ge "$attendus" ]; then
      return 0
    fi
    if (( SECONDS > fin )); then
      attention "Services pas encore prêts :"
      printf '%s\n' "${pas_prets:-(services manquants)}" >&2
      return 1
    fi
    sleep 5
  done
}

# ---------------------------------------------------------------------
# Journal et alertes
# ---------------------------------------------------------------------
# journaliser ETIQUETTE MESSAGE : journal système + fichier /var/log/makisha/<etiquette>.log
journaliser() {
  local etiquette=$1
  shift
  mkdir -p "$JOURNAL_DIR"
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "$JOURNAL_DIR/$etiquette.log"
  logger -t "makisha-$etiquette" -- "$*" 2>/dev/null || true
}

# Envoie un message à l'adresse d'alerte (ntfy, Healthchecks…), si elle est réglée.
alerter() {
  [ -n "${ALERTE_URL:-}" ] || return 0
  curl -fsS -m 15 --retry 2 -H "Title: Makisha ($(hostname))" --data-binary "$*" "$ALERTE_URL" >/dev/null 2>&1 || true
}

# Appelle une adresse « ping » (Healthchecks) ; $2 = suffixe facultatif (ex. /fail).
pinger() {
  [ -n "${1:-}" ] || return 0
  curl -fsS -m 15 --retry 2 --data-binary "${3:-}" "$1${2:-}" >/dev/null 2>&1 || true
}

# ---------------------------------------------------------------------
# Fichiers d'environnement des applications (adresse + clé publique)
# ---------------------------------------------------------------------
# La clé « anon » est publique par nature (présente dans le site et l'APK) ;
# la clé service_role n'en sort jamais.
ecrire_env_applis() {
  local anon
  anon=$(lire_env ANON_KEY)
  install -d -m 755 /etc/makisha
  umask 022
  cat > /etc/makisha/web.env <<EOF
# Généré par installer-supabase.sh — lu par deployer-web.sh
VITE_SUPABASE_URL=https://$DOMAINE_API
VITE_SUPABASE_ANON_KEY=$anon
EOF
  cat > /etc/makisha/mobile.env <<EOF
# Généré par installer-supabase.sh — valeurs à donner à EAS (voir LISEZMOI.md)
EXPO_PUBLIC_SUPABASE_URL=https://$DOMAINE_API
EXPO_PUBLIC_SUPABASE_KEY=$anon
EOF
  chmod 644 /etc/makisha/web.env /etc/makisha/mobile.env
}

# Rôle contenu dans un jeton JWT (sans vérifier la signature).
role_jwt() {
  JETON="$1" python3 - <<'EOF'
import base64, json, os
try:
    charge = os.environ["JETON"].split(".")[1]
    charge += "=" * (-len(charge) % 4)
    print(json.loads(base64.urlsafe_b64decode(charge)).get("role", ""))
except Exception:
    print("")
EOF
}
