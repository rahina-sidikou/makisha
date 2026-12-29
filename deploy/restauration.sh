#!/usr/bin/env bash
# =====================================================================
# Makisha — restauration d'une sauvegarde faite par sauvegarde.sh.
#
# Deux façons de faire :
#   --essai    : restaure dans une base NEUVE à part (« makisha_essai »),
#                compare le nombre de lignes de chaque table avec celui noté
#                au moment de la sauvegarde, vérifie les fichiers, puis efface
#                la base d'essai. La production n'est pas touchée : à faire
#                chaque mois pour s'assurer que les sauvegardes sont bonnes.
#   --complete : REMPLACE la base et les fichiers de production par ceux de
#                la sauvegarde (base « postgres » supprimée puis recréée neuve).
#                Une sauvegarde de précaution est faite d'abord. Le site est
#                indisponible quelques minutes.
#                Ajouter --avec-configuration sur un NOUVEAU serveur : reprend
#                aussi les secrets (.env) de l'ancien, pour que le site et les
#                téléphones déjà installés continuent de fonctionner.
#
# L'archive est un fichier local ou un nom présent sur le stockage distant ;
# « distant:<nom> » force le téléchargement depuis le stockage distant (pour
# prouver que la copie hors du serveur est bonne).
#
# Usage :
#   sudo bash restauration.sh --lister
#   sudo bash restauration.sh --essai    makisha-AAAAMMJJ-HHMMSS.tar.gpg
#   sudo bash restauration.sh --essai    distant:makisha-AAAAMMJJ-HHMMSS.tar.gpg
#   sudo bash restauration.sh --complete makisha-AAAAMMJJ-HHMMSS.tar.gpg [--avec-configuration]
# =====================================================================
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/commun.sh"

exiger_root
charger_config
MODE="${1:-}"
ARCHIVE="${2:-}"
AVEC_CONFIG="non"
[ "${3:-}" = "--avec-configuration" ] && AVEC_CONFIG="oui"
BASE_ESSAI="makisha_essai"
DUMP_CONTENEUR="/tmp/makisha-restauration.dump"

# ---------------------------------------------------------------------
lister() {
  titre "Sauvegardes sur ce serveur ($SAUVEGARDE_DOSSIER)"
  find "$SAUVEGARDE_DOSSIER" -maxdepth 1 -name 'makisha-*.tar.gpg' -printf '%f  %s octets\n' 2>/dev/null | sort -r || true
  if rclone listremotes 2>/dev/null | grep -qx "${RCLONE_DESTINATION%%:*}:"; then
    titre "Sauvegardes hors du serveur ($RCLONE_DESTINATION)"
    rclone lsf --files-only --format "ps" --separator "  " "$RCLONE_DESTINATION" | grep '^makisha-' | sort -r || true
  fi
}

# ---------------------------------------------------------------------
# Récupère, déchiffre et vérifie l'archive dans $TRAVAIL
# ---------------------------------------------------------------------
preparer_archive() {
  [ -n "$ARCHIVE" ] || erreur "Indiquez la sauvegarde à restaurer (voir --lister)."
  TRAVAIL=$(mktemp -d "${SAUVEGARDE_DOSSIER}/.restauration-XXXXXX")
  chmod 700 "$TRAVAIL"
  trap 'rm -rf "$TRAVAIL"; dc exec -T db rm -f "$DUMP_CONTENEUR" /tmp/makisha-liste.txt >/dev/null 2>&1 || true' EXIT

  local fichier phrase_fd
  if [[ "$ARCHIVE" == distant:* ]]; then
    ARCHIVE="${ARCHIVE#distant:}"
    info "Téléchargement depuis $RCLONE_DESTINATION…"
    rclone copyto "$RCLONE_DESTINATION/$(basename "$ARCHIVE")" "$TRAVAIL/archive.tar.gpg" \
      || erreur "Sauvegarde introuvable sur le stockage distant : $ARCHIVE"
    fichier="$TRAVAIL/archive.tar.gpg"
  elif [ -f "$ARCHIVE" ]; then
    fichier="$ARCHIVE"
  elif [ -f "$SAUVEGARDE_DOSSIER/$ARCHIVE" ]; then
    fichier="$SAUVEGARDE_DOSSIER/$ARCHIVE"
  else
    info "Téléchargement depuis $RCLONE_DESTINATION…"
    rclone copyto "$RCLONE_DESTINATION/$(basename "$ARCHIVE")" "$TRAVAIL/archive.tar.gpg" \
      || erreur "Sauvegarde introuvable : $ARCHIVE"
    fichier="$TRAVAIL/archive.tar.gpg"
  fi

  info "Déchiffrement…"
  if [ -s "$PHRASE_SAUVEGARDE_FICHIER" ]; then
    gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$PHRASE_SAUVEGARDE_FICHIER" \
      --decrypt "$fichier" | tar -xf - -C "$TRAVAIL" || erreur "Déchiffrement impossible (mauvaise phrase secrète ?)."
  else
    # Nouveau serveur : la phrase est tapée au clavier (gardée dans le gestionnaire de mots de passe).
    [ -t 0 ] || erreur "Phrase secrète absente ($PHRASE_SAUVEGARDE_FICHIER) et pas de terminal pour la saisir."
    local phrase=""
    read -r -s -p "   Phrase secrète des sauvegardes (non affichée) : " phrase; echo
    exec {phrase_fd}<<< "$phrase"
    unset phrase
    gpg --batch --quiet --pinentry-mode loopback --passphrase-fd "$phrase_fd" \
      --decrypt "$fichier" | tar -xf - -C "$TRAVAIL" || erreur "Déchiffrement impossible (mauvaise phrase secrète ?)."
    exec {phrase_fd}<&-
  fi
  (cd "$TRAVAIL" && sha256sum --quiet -c SHA256SUMS) || erreur "Archive abîmée : empreintes différentes."
  ok "Archive déchiffrée et intacte"
  sed 's/^/     /' "$TRAVAIL/infos.txt"
}

# Copie le fichier de la base dans le conteneur (pg_restore a besoin d'un vrai fichier).
copier_dump() {
  dc cp "$TRAVAIL/base.dump" "db:$DUMP_CONTENEUR"
}

# pg_restore en supabase_admin ; les erreurs sont gardées dans $TRAVAIL/erreurs.txt
restaurer_dump() { # $1 = base de connexion, puis options de pg_restore
  local base=$1
  shift
  set +e
  dc exec -T db sh -c 'b=$1; shift; PGPASSWORD="$POSTGRES_PASSWORD" exec pg_restore -h 127.0.0.1 -U supabase_admin -d "$b" "$@"' \
    sh "$base" "$@" "$DUMP_CONTENEUR" > "$TRAVAIL/erreurs.txt" 2>&1
  set -e
  local n
  n=$(grep -c 'error:' "$TRAVAIL/erreurs.txt" || true)
  if [ "$n" -gt 0 ]; then
    attention "$n erreur(s) signalée(s) par pg_restore :"
    grep -A2 'error:' "$TRAVAIL/erreurs.txt" | head -n 30 | sed 's/^/     /' >&2
  else
    ok "Base restaurée sans erreur"
  fi
}

# Compare les lignes par table : $1 = base restaurée. Renvoie 1 s'il y a un écart.
comparer_comptages() {
  local base=$1 ecarts=0 table attendu obtenu
  titre "Contrôle : nombre de lignes par table"
  declare -A OBTENU=()
  while IFS=$'\t' read -r table obtenu; do
    OBTENU["$table"]="$obtenu"
  done < <(sql_valeur "select table_schema || '.' || table_name,
                     (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
              from information_schema.tables
              where table_type = 'BASE TABLE' and table_schema in ('public', 'auth', 'storage')" "$base")
  while IFS=$'\t' read -r table attendu; do
    [ -n "$table" ] || continue
    obtenu="${OBTENU[$table]:-absente}"
    if [ "$obtenu" != "$attendu" ]; then
      attention "$table : $obtenu ligne(s) au lieu de $attendu"
      ecarts=$((ecarts + 1))
    fi
  done < "$TRAVAIL/comptages.tsv"
  local total
  total=$(awk -F'\t' '{ s += $2 } END { print s + 0 }' "$TRAVAIL/comptages.tsv")
  if [ "$ecarts" -eq 0 ]; then
    ok "$(grep -c . "$TRAVAIL/comptages.tsv") tables, $total lignes : tout correspond"
    info "Comptes : $(sql_valeur "select count(*) from auth.users" "$base") ; revendeurs : $(sql_valeur "select count(*) from public.revendeurs" "$base") ; fichiers : $(sql_valeur "select count(*) from storage.objects" "$base")"
    return 0
  fi
  attention "$ecarts table(s) ne correspondent pas."
  return 1
}

# Les fichiers de l'archive correspondent-ils aux fichiers connus de la base ?
verifier_fichiers() {
  local base=$1 dans_archive dans_base
  dans_archive=$(tar -tzf "$TRAVAIL/stockage.tar.gz" | grep -vc '/$' || true)
  dans_base=$(sql_valeur "select count(*) from storage.objects" "$base")
  if [ "$dans_archive" -ge "$dans_base" ]; then
    ok "Fichiers : $dans_archive dans l'archive pour $dans_base référencés par la base"
  else
    attention "Fichiers : $dans_archive dans l'archive mais $dans_base référencés par la base."
  fi
}

# ---------------------------------------------------------------------
# --essai : base neuve à part, production intacte
# ---------------------------------------------------------------------
essai() {
  exiger_supabase
  attendre_base
  preparer_archive
  titre "Restauration d'essai dans la base neuve « $BASE_ESSAI »"
  sql_valeur "drop database if exists $BASE_ESSAI with (force)" >/dev/null
  sql_valeur "create database $BASE_ESSAI" >/dev/null
  copier_dump
  # pg_cron ne vit que dans la base « postgres » : ses éléments sont sautés ici.
  dc exec -T db pg_restore -l "$DUMP_CONTENEUR" | grep -vi 'cron' > "$TRAVAIL/liste.txt"
  dc cp "$TRAVAIL/liste.txt" "db:/tmp/makisha-liste.txt"
  restaurer_dump "$BASE_ESSAI" -L /tmp/makisha-liste.txt
  local resultat=0
  comparer_comptages "$BASE_ESSAI" || resultat=1
  verifier_fichiers "$BASE_ESSAI"
  if [ "${GARDER_ESSAI:-non}" = "oui" ]; then
    info "Base d'essai gardée (GARDER_ESSAI=oui) ; à effacer ensuite : drop database $BASE_ESSAI"
  else
    sql_valeur "drop database $BASE_ESSAI with (force)" >/dev/null
    info "Base d'essai effacée."
  fi
  journaliser restauration "Essai de $(basename "$ARCHIVE") : $([ $resultat -eq 0 ] && echo réussi || echo ÉCARTS)"
  [ "$resultat" -eq 0 ] && ok "RESTAURATION D'ESSAI RÉUSSIE" || erreur "Restauration d'essai avec écarts : voir ci-dessus."
}

# ---------------------------------------------------------------------
# --complete : remplace la production
# ---------------------------------------------------------------------
complete() {
  exiger_supabase
  [ -t 0 ] || erreur "À lancer dans un terminal (confirmation demandée)."
  titre "RESTAURATION COMPLÈTE"
  attention "La base et les fichiers ACTUELS vont être remplacés par la sauvegarde $(basename "$ARCHIVE")."
  local reponse=""
  read -r -p "   Tapez RESTAURER pour confirmer : " reponse
  [ "$reponse" = "RESTAURER" ] || erreur "Annulé."

  preparer_archive
  local horodatage
  horodatage=$(date +%Y%m%d-%H%M%S)

  titre "Sauvegarde de précaution de l'état actuel"
  if bash "$DEPLOY_DIR/sauvegarde.sh" --sans-envoi; then
    ok "Faite (dans $SAUVEGARDE_DOSSIER)"
  else
    attention "Sauvegarde de précaution impossible (base abîmée ?)."
    confirmer "Continuer quand même ?" || exit 1
  fi

  local donnees stockage
  donnees=$(cat "$ETAT_DIR/chemin-donnees-base" 2>/dev/null || echo "$SUPABASE_DOCKER/volumes/db/data")
  stockage=$(cat "$ETAT_DIR/chemin-stockage" 2>/dev/null || echo "$SUPABASE_DOCKER/volumes/storage")

  # Nouveau serveur : reprendre les secrets de l'ancien, puis repartir d'une base
  # vide initialisée avec ces secrets (l'ancienne est mise de côté, pas effacée).
  if [ "$AVEC_CONFIG" = "oui" ]; then
    titre "Reprise de la configuration de la sauvegarde"
    tar -xzf "$TRAVAIL/configuration.tar.gz" -C "$TRAVAIL"
    local ancien_env="$TRAVAIL/${SUPABASE_ENV#/}"
    [ -f "$ancien_env" ] || erreur "La sauvegarde ne contient pas de .env."
    cp -p "$SUPABASE_ENV" "$SUPABASE_ENV.avant-restauration-$horodatage"
    install -m 600 "$ancien_env" "$SUPABASE_ENV"
    # Adresses : celles du serveur actuel (le domaine a pu changer).
    regler_env SITE_URL "https://$DOMAINE_APP"
    regler_env ADDITIONAL_REDIRECT_URLS "https://$DOMAINE_APP/**"
    regler_env API_EXTERNAL_URL "https://$DOMAINE_API"
    regler_env SUPABASE_PUBLIC_URL "https://$DOMAINE_API"
    dc down
    mv "$donnees" "$donnees.avant-restauration-$horodatage"
    dc up -d
    attendre_services 900 || erreur "Supabase ne redémarre pas avec la configuration reprise."
    ecrire_env_applis
    ok "Secrets repris ; ancienne base gardée dans $donnees.avant-restauration-$horodatage"
  fi

  titre "Remplacement de la base"
  dc stop
  dc up -d db
  attendre_base
  copier_dump
  printf '%s\n' "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'postgres' and pid <> pg_backend_pid();" \
                "drop database if exists postgres with (force);" \
    | psql_db supabase_admin template1 >/dev/null
  # --create recrée la base « postgres » neuve, avec ses réglages d'origine.
  restaurer_dump template1 --create
  # Réglages JWT de la base alignés sur le .env actuel (lus dans le conteneur).
  dc exec -T db sh -s <<'EOF'
[ -n "${JWT_SECRET:-}" ] || exit 0
export PGPASSWORD="$POSTGRES_PASSWORD"
psql -X -q -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<SQL
alter database postgres set "app.settings.jwt_secret" to '$JWT_SECRET';
alter database postgres set "app.settings.jwt_exp" to '${JWT_EXP:-3600}';
SQL
EOF

  titre "Remplacement des fichiers"
  if [ -d "$stockage" ]; then
    mv "$stockage" "$stockage.avant-restauration-$horodatage"
  fi
  tar -xzf "$TRAVAIL/stockage.tar.gz" -C "$(dirname "$stockage")"
  ok "Fichiers remis ; anciens gardés dans $stockage.avant-restauration-$horodatage"

  titre "Redémarrage"
  dc up -d
  attendre_services 900 || attention "Certains services ne sont pas encore prêts."
  sql_valeur "notify pgrst, 'reload schema'" >/dev/null || true
  local resultat=0
  comparer_comptages postgres || resultat=1
  verifier_fichiers postgres
  journaliser restauration "Restauration complète de $(basename "$ARCHIVE") (configuration : $AVEC_CONFIG) : $([ $resultat -eq 0 ] && echo réussie || echo ÉCARTS)"

  titre "Terminé"
  [ "$resultat" -eq 0 ] && ok "RESTAURATION COMPLÈTE RÉUSSIE" || attention "Restauration faite, avec des écarts (voir ci-dessus)."
  info "À vérifier maintenant : connexion au tableau de bord, connexion d'un commercial, une photo de visite."
  [ "$AVEC_CONFIG" = "oui" ] && info "Reconstruisez le site : sudo bash $DEPLOY_DIR/deployer-web.sh"
  info "Après quelques jours sans problème, les dossiers *.avant-restauration-$horodatage peuvent être effacés."
}

case "$MODE" in
  --lister) lister ;;
  --essai) essai ;;
  --complete) complete ;;
  *) erreur "Usage : $0 --lister | --essai <sauvegarde> | --complete <sauvegarde> [--avec-configuration]" ;;
esac
