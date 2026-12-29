#!/usr/bin/env bash
# =====================================================================
# Makisha — surveillance (toutes les 5 minutes, par cron).
#
# Vérifie :
#   * https://app.<domaine> et https://api.<domaine> répondent ;
#   * tous les conteneurs de Supabase tournent (et sont en bonne santé) ;
#   * aucun disque n'est rempli au-delà de SEUIL_DISQUE % ;
#   * la dernière sauvegarde réussie date de moins de 26 heures ;
#   * les certificats HTTPS ne vont pas expirer (renouvellement bloqué).
#
# En cas de problème : message dans le journal système (makisha-surveillance)
# et appel de ALERTE_URL (ntfy, Healthchecks…). Pour ne pas inonder : une
# alerte quand un problème apparaît, un rappel toutes les heures, et un
# message quand tout est revenu à la normale.
#
# Usage :
#   sudo bash surveillance.sh                 # contrôle et affiche le résultat
#   sudo bash surveillance.sh --installer     # lance le contrôle toutes les 5 minutes
#   sudo bash surveillance.sh --tester-alerte # envoie un message d'essai
# =====================================================================
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/commun.sh"

exiger_root
charger_config
MODE="${1:-controler}"
ETAT="$ETAT_DIR/surveillance.etat"
RAPPEL_MINUTES=60

case "$MODE" in
  --installer)
    script="$(readlink -f "$0")"
    cat > /etc/cron.d/makisha-surveillance <<EOF
# Makisha : surveillance toutes les 5 minutes (voir $script)
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/5 * * * * root /usr/bin/bash $script --cron >/dev/null 2>&1
EOF
    chmod 644 /etc/cron.d/makisha-surveillance
    ok "Surveillance programmée toutes les 5 minutes"
    [ -n "$ALERTE_URL" ] || attention "ALERTE_URL est vide : les problèmes n'iront que dans le journal système."
    exit 0
    ;;
  --tester-alerte)
    [ -n "$ALERTE_URL" ] || erreur "ALERTE_URL est vide dans $MAKISHA_CONFIG."
    alerter "Essai d'alerte Makisha : si vous lisez ceci, les alertes fonctionnent."
    ok "Message d'essai envoyé à l'adresse d'alerte"
    exit 0
    ;;
  controler|--cron) ;;
  *) erreur "Option inconnue : $MODE" ;;
esac

# Une seule exécution à la fois.
exec 9> /run/lock/makisha-surveillance.lock
flock -n 9 || exit 0

PROBLEMES=()
probleme() { PROBLEMES+=("$*"); }

# --- Adresses publiques -------------------------------------------------
ANON=$(lire_env ANON_KEY)
code=$(curl -s -o /dev/null -w '%{http_code}' -m 20 "https://$DOMAINE_APP/" || true)
[ "$code" = "200" ] || probleme "https://$DOMAINE_APP ne répond pas (code $code)"
code=$(curl -s -o /dev/null -w '%{http_code}' -m 20 -H "apikey: $ANON" "https://$DOMAINE_API/auth/v1/health" || true)
[ "$code" = "200" ] || probleme "Authentification (https://$DOMAINE_API/auth/v1) en panne (code $code)"
code=$(curl -s -o /dev/null -w '%{http_code}' -m 20 -H "apikey: $ANON" "https://$DOMAINE_API/rest/v1/" || true)
[[ "$code" =~ ^[1-4][0-9][0-9]$ ]] || probleme "API des données (https://$DOMAINE_API/rest/v1) en panne (code $code)"

# --- Conteneurs ---------------------------------------------------------
if ! docker info >/dev/null 2>&1; then
  probleme "Docker ne répond pas"
elif [ -f "$SUPABASE_DOCKER/docker-compose.yml" ]; then
  attendus=$(dc config --services 2>/dev/null | sort)
  lignes=$(etat_conteneurs 2>/dev/null || true)
  while IFS= read -r service; do
    [ -n "$service" ] || continue
    etat=$(awk -F'\t' -v s="$service" '$1 == s { print $2 " " $3 }' <<< "$lignes" | head -n 1)
    case "$etat" in
      "running "|"running healthy") ;;
      "running starting") ;;   # démarrage en cours : pas encore une panne
      "") probleme "Conteneur $service absent" ;;
      *) probleme "Conteneur $service : $etat" ;;
    esac
  done <<< "$attendus"
fi

# --- Disques ------------------------------------------------------------
while read -r point utilise; do
  utilise=${utilise%\%}
  [ "$utilise" -lt "$SEUIL_DISQUE" ] || probleme "Disque $point rempli à $utilise % (seuil $SEUIL_DISQUE %)"
done < <(df -P / "$SUPABASE_DOSSIER" "$SAUVEGARDE_DOSSIER" /var/lib/docker 2>/dev/null | awk 'NR > 1 { print $6, $5 }' | sort -u)

# --- Sauvegarde du jour ----------------------------------------------------
if systemctl is-enabled --quiet makisha-sauvegarde.timer 2>/dev/null; then
  if [ ! -f "$ETAT_DIR/derniere-sauvegarde" ]; then
    probleme "Aucune sauvegarde réussie pour l'instant"
  elif [ -n "$(find "$ETAT_DIR/derniere-sauvegarde" -mmin +$((26 * 60)))" ]; then
    probleme "Dernière sauvegarde réussie trop ancienne : $(cat "$ETAT_DIR/derniere-sauvegarde")"
  fi
fi

# --- Certificats HTTPS (Caddy les renouvelle 30 jours avant la fin) -----------
for d in "$DOMAINE_APP" "$DOMAINE_API"; do
  if ! echo | timeout 20 openssl s_client -connect "$d:443" -servername "$d" 2>/dev/null \
       | openssl x509 -noout -checkend $((14 * 24 * 3600)) >/dev/null 2>&1; then
    probleme "Certificat HTTPS de $d absent ou expirant dans moins de 14 jours"
  fi
done

# ---------------------------------------------------------------------
# Résultat et alertes (seulement quand l'état change, ou toutes les heures)
# ---------------------------------------------------------------------
resume=$(printf '%s\n' "${PROBLEMES[@]:-}" | sed '/^$/d')
precedent=$(cat "$ETAT" 2>/dev/null || true)
install -d -m 755 "$ETAT_DIR"

if [ -z "$resume" ]; then
  if [ -n "$precedent" ]; then
    journaliser surveillance "Retour à la normale"
    alerter "Makisha : tout est revenu à la normale."
  fi
  rm -f "$ETAT"
  pinger "$URL_PING_SURVEILLANCE"
  [ "$MODE" = "--cron" ] || ok "Tout va bien"
  exit 0
fi

if [ "$resume" != "$precedent" ] || [ -n "$(find "$ETAT" -mmin +$RAPPEL_MINUTES 2>/dev/null)" ]; then
  while IFS= read -r ligne; do
    journaliser surveillance "PROBLÈME : $ligne"
    logger -p user.err -t makisha-surveillance -- "$ligne" 2>/dev/null || true
  done <<< "$resume"
  alerter "Makisha : problème(s) sur le serveur
$resume"
  printf '%s\n' "$resume" > "$ETAT"
fi
pinger "$URL_PING_SURVEILLANCE" "/fail" "$resume"
if [ "$MODE" != "--cron" ]; then
  attention "Problème(s) :"
  printf '   - %s\n' "${PROBLEMES[@]}" >&2
fi
exit 1
