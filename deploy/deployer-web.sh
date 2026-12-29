#!/usr/bin/env bash
# =====================================================================
# Makisha — étape 5 : construire le tableau de bord (web/) et le mettre
# en ligne sur https://app.<domaine>.
#
#   * construction dans un conteneur Node.js 22 (rien à installer sur le serveur) ;
#   * adresse de l'API et clé PUBLIQUE (anon) lues dans un fichier
#     d'environnement (par défaut /etc/makisha/web.env, écrit par
#     installer-supabase.sh) ; la clé service_role est refusée ;
#   * chaque déploiement va dans un nouveau dossier, puis le lien
#     « actuel » bascule d'un coup (pas de site à moitié copié) ;
#   * les 3 dernières versions sont gardées : retour arrière possible.
#
# Usage :
#   sudo bash deployer-web.sh                    # construit et met en ligne
#   sudo bash deployer-web.sh --env FICHIER      # autre fichier d'environnement
#   sudo bash deployer-web.sh --revenir          # remet la version précédente
# =====================================================================
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/commun.sh"

exiger_root
charger_config
FICHIER_ENV="/etc/makisha/web.env"
MODE="deployer"
while [ $# -gt 0 ]; do
  case "$1" in
    --env) FICHIER_ENV="$2"; shift 2 ;;
    --revenir) MODE="revenir"; shift ;;
    *) erreur "Option inconnue : $1" ;;
  esac
done
VERSIONS="$WEB_RACINE/versions"

# ---------------------------------------------------------------------
# Retour à la version précédente
# ---------------------------------------------------------------------
if [ "$MODE" = "revenir" ]; then
  actuelle=$(basename "$(readlink "$WEB_RACINE/actuel")")
  precedente=$(find "$VERSIONS" -mindepth 1 -maxdepth 1 -type d -name '20*' -printf '%f\n' | sort -r | grep -v -x "$actuelle" | head -n 1 || true)
  [ -n "$precedente" ] || erreur "Aucune version précédente."
  ln -sfn "versions/$precedente" "$WEB_RACINE/actuel.nouveau" && mv -T "$WEB_RACINE/actuel.nouveau" "$WEB_RACINE/actuel"
  ok "Version en ligne : $precedente (au lieu de $actuelle)"
  exit 0
fi

# ---------------------------------------------------------------------
titre "Réglages de construction"
# ---------------------------------------------------------------------
[ -f "$FICHIER_ENV" ] || erreur "Fichier introuvable : $FICHIER_ENV (créé par installer-supabase.sh)."
VITE_SUPABASE_URL=$(lire_env VITE_SUPABASE_URL "$FICHIER_ENV")
VITE_SUPABASE_ANON_KEY=$(lire_env VITE_SUPABASE_ANON_KEY "$FICHIER_ENV")
[[ "$VITE_SUPABASE_URL" =~ ^https://[a-z0-9.-]+$ ]] || erreur "VITE_SUPABASE_URL doit être une adresse https:// sans chemin (trouvé : $VITE_SUPABASE_URL)."
role=$(role_jwt "$VITE_SUPABASE_ANON_KEY")
[ "$role" = "anon" ] || erreur "VITE_SUPABASE_ANON_KEY n'est pas la clé publique « anon » (rôle : ${role:-illisible}). Jamais de clé secrète dans le site."
export VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY
ok "API : $VITE_SUPABASE_URL ; clé publique anon"

# ---------------------------------------------------------------------
titre "Construction (Node.js dans Docker : $NODE_IMAGE)"
# ---------------------------------------------------------------------
[ -f "$DEPOT/web/package-lock.json" ] || erreur "web/package-lock.json introuvable dans $DEPOT."
# Les variables passées au conteneur l'emportent sur un éventuel web/.env.local.
rm -rf "$DEPOT/web/dist"
docker run --rm \
  -e VITE_SUPABASE_URL -e VITE_SUPABASE_ANON_KEY \
  -e HOME=/tmp -e npm_config_update_notifier=false -e npm_config_fund=false -e npm_config_audit=false \
  -v "$DEPOT/web:/app" -w /app \
  "$NODE_IMAGE" sh -c 'npm ci && npm run build'
DIST="$DEPOT/web/dist"
[ -f "$DIST/index.html" ] || erreur "La construction n'a pas produit web/dist/index.html."
ok "Construit"

# ---------------------------------------------------------------------
titre "Contrôles du résultat"
# ---------------------------------------------------------------------
grep -rqF "$VITE_SUPABASE_URL" "$DIST" || erreur "L'adresse de l'API n'apparaît pas dans le site construit."
if grep -rqE '(127\.0\.0\.1|localhost):54321' "$DIST"; then
  erreur "Le site construit pointe encore vers la base locale (54321)."
fi
# Aucun jeton autre que la clé anon ne doit se trouver dans le site.
while IFS= read -r jeton; do
  r=$(role_jwt "$jeton")
  if [ -n "$r" ] && [ "$r" != "anon" ]; then
    erreur "Un jeton de rôle « $r » a été trouvé dans le site construit : mise en ligne annulée."
  fi
done < <(grep -rhoE 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}' "$DIST" | sort -u)
SERVICE=$(lire_env SERVICE_ROLE_KEY)
if [ -n "$SERVICE" ] && grep -rqF "$SERVICE" "$DIST"; then
  erreur "La clé service_role a été trouvée dans le site construit : mise en ligne annulée."
fi
ok "Adresse de production, aucune clé secrète"

# ---------------------------------------------------------------------
titre "Mise en ligne"
# ---------------------------------------------------------------------
nouvelle=$(date +%Y%m%d-%H%M%S)
install -d -m 755 "$VERSIONS"
rsync -a --delete "$DIST/" "$VERSIONS/$nouvelle/"
# Modèles d'e-mail en français (lus par l'authentification, voir installer-supabase.sh)
install -d -m 755 "$VERSIONS/$nouvelle/courriels"
install -m 644 "$DEPOT"/supabase/templates/*.html "$VERSIONS/$nouvelle/courriels/"
chmod -R u=rwX,go=rX "$VERSIONS/$nouvelle"
ln -sfn "versions/$nouvelle" "$WEB_RACINE/actuel.nouveau"
mv -T "$WEB_RACINE/actuel.nouveau" "$WEB_RACINE/actuel"
ok "En ligne : $nouvelle"

# Ménage : on garde les 3 dernières versions (et la page d'attente).
find "$VERSIONS" -mindepth 1 -maxdepth 1 -type d -name '20*' -printf '%f\n' | sort -r | tail -n +4 \
  | while IFS= read -r ancienne; do rm -rf -- "${VERSIONS:?}/$ancienne"; done

code=$(curl -s -o /dev/null -w '%{http_code}' -m 15 "https://$DOMAINE_APP/connexion" || true)
[ "$code" = "200" ] && ok "https://$DOMAINE_APP répond" || attention "https://$DOMAINE_APP/connexion répond $code."
info "En cas de problème : sudo bash $0 --revenir"
