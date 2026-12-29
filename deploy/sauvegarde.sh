#!/usr/bin/env bash
# =====================================================================
# Makisha — sauvegarde quotidienne.
#
#   1. base complète : pg_dump (format custom) ;
#   2. fichiers du stockage (photos de visite, preuves, reçus) ;
#   3. configuration du serveur (.env de Supabase compris : sans lui, les
#      applications installées ne pourraient plus se connecter après une
#      restauration sur un nouveau serveur) ;
#   4. le tout chiffré (gpg, AES-256, phrase secrète gardée hors du dépôt),
#      vérifié, puis copié hors du serveur avec rclone ;
#   5. copies de plus de GARDER_JOURS_* jours supprimées ici et là-bas
#      (les GARDER_MINIMUM plus récentes sont toujours gardées) ;
#   6. chaque exécution est notée dans /var/log/makisha/sauvegarde.log.
#
# Usage :
#   sudo bash sauvegarde.sh                        # sauvegarde maintenant
#   sudo bash sauvegarde.sh --sans-envoi           # sans copie distante
#   sudo bash sauvegarde.sh --initialiser          # crée la phrase secrète (une fois)
#   sudo bash sauvegarde.sh --configurer-stockage  # accès au stockage distant (saisi au clavier)
#   sudo bash sauvegarde.sh --installer            # programme la sauvegarde chaque jour
# =====================================================================
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/commun.sh"

exiger_root
charger_config
MODE="${1:-sauvegarder}"
NOM_REMOTE="${RCLONE_DESTINATION%%:*}"

# ---------------------------------------------------------------------
# --initialiser : phrase secrète de chiffrement
# ---------------------------------------------------------------------
initialiser() {
  if [ -s "$PHRASE_SAUVEGARDE_FICHIER" ]; then
    ok "La phrase secrète existe déjà ($PHRASE_SAUVEGARDE_FICHIER) : elle n'est pas changée."
    info "Pour la relire : sudo cat $PHRASE_SAUVEGARDE_FICHIER"
    return 0
  fi
  install -d -m 700 "$(dirname "$PHRASE_SAUVEGARDE_FICHIER")"
  (umask 077; openssl rand -base64 33 | tr -d '\n' > "$PHRASE_SAUVEGARDE_FICHIER")
  chmod 600 "$PHRASE_SAUVEGARDE_FICHIER"
  titre "Phrase secrète des sauvegardes"
  info "Recopiez-la MAINTENANT dans votre gestionnaire de mots de passe (et sur papier, dans un lieu sûr)."
  info "Sans elle, aucune sauvegarde ne peut être relue, même par nous."
  echo
  printf '      %s\n' "$(cat "$PHRASE_SAUVEGARDE_FICHIER")"
  echo
  info "Elle est gardée sur le serveur dans $PHRASE_SAUVEGARDE_FICHIER (lisible par root seulement)."
}

# ---------------------------------------------------------------------
# --configurer-stockage : remote rclone de type S3 (Contabo Object Storage…)
# ---------------------------------------------------------------------
configurer_stockage() {
  [ -t 0 ] || erreur "À lancer dans un terminal : les clés sont saisies au clavier."
  local conf="/root/.config/rclone/rclone.conf" point cle secret region chemin
  titre "Stockage des sauvegardes hors du serveur (S3)"
  info "Remote rclone : « $NOM_REMOTE » ; destination : $RCLONE_DESTINATION"
  read -r -p "   Adresse du service (ex. https://eu2.contabostorage.com) : " point
  read -r -p "   Région (laisser vide si le fournisseur n'en donne pas) : " region
  read -r -p "   Clé d'accès (access key) : " cle
  read -r -s -p "   Clé secrète (secret key, non affichée) : " secret; echo
  [ -n "$point" ] && [ -n "$cle" ] && [ -n "$secret" ] || erreur "Adresse, clé d'accès et clé secrète sont obligatoires."
  install -d -m 700 /root/.config/rclone
  touch "$conf"; chmod 600 "$conf"
  # Retire une ancienne section du même nom, puis écrit la nouvelle.
  awk -v s="[$NOM_REMOTE]" '$0 == s { saute = 1; next } /^\[/ { saute = 0 } !saute' "$conf" > "$conf.tmp"
  cat "$conf.tmp" > "$conf"; rm -f "$conf.tmp"
  {
    printf '\n[%s]\n' "$NOM_REMOTE"
    printf 'type = s3\nprovider = Other\nenv_auth = false\n'
    printf 'access_key_id = %s\nsecret_access_key = %s\n' "$cle" "$secret"
    printf 'endpoint = %s\n' "$point"
    [ -n "$region" ] && printf 'region = %s\n' "$region"
    printf 'acl = private\nno_check_bucket = true\n'
  } >> "$conf"
  unset secret
  # Essai : écrire, lire puis effacer un petit fichier.
  chemin="$RCLONE_DESTINATION/essai-makisha-$(date +%s).txt"
  echo "essai" | rclone rcat "$chemin" || erreur "Écriture impossible sur $RCLONE_DESTINATION (le seau existe-t-il ? les clés sont-elles bonnes ?)."
  rclone cat "$chemin" >/dev/null
  rclone deletefile "$chemin"
  ok "Le stockage distant fonctionne (écriture, lecture, suppression)."
}

# ---------------------------------------------------------------------
# --installer : sauvegarde automatique chaque jour (systemd)
# ---------------------------------------------------------------------
installer() {
  [ -s "$PHRASE_SAUVEGARDE_FICHIER" ] || erreur "Créez d'abord la phrase secrète : sudo bash $0 --initialiser"
  local script
  script="$(readlink -f "$0")"
  cat > /etc/systemd/system/makisha-sauvegarde.service <<EOF
[Unit]
Description=Makisha - sauvegarde quotidienne (base, fichiers, configuration)
Wants=network-online.target
After=network-online.target docker.service

[Service]
Type=oneshot
ExecStart=/usr/bin/bash $script
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=4h
EOF
  cat > /etc/systemd/system/makisha-sauvegarde.timer <<EOF
[Unit]
Description=Makisha - sauvegarde chaque jour à $SAUVEGARDE_HEURE

[Timer]
OnCalendar=*-*-* $SAUVEGARDE_HEURE:00
Persistent=true
RandomizedDelaySec=5min

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now makisha-sauvegarde.timer >/dev/null
  ok "Sauvegarde programmée chaque jour à $SAUVEGARDE_HEURE (heure du serveur)"
  info "Prochaine : $(systemctl list-timers makisha-sauvegarde.timer --no-pager | awk 'NR == 2 {print $1, $2, $3}')"
  info "Journal : $JOURNAL_DIR/sauvegarde.log ; état : systemctl status makisha-sauvegarde"
}

# ---------------------------------------------------------------------
# Liste des sauvegardes à supprimer (lit des noms, écrit ceux à effacer)
#   $1 = jours de conservation, $2 = nombre minimum gardé
# ---------------------------------------------------------------------
a_supprimer() {
  local limite
  limite=$(date -d "-$1 days" +%Y%m%d)
  grep -E '^makisha-[0-9]{8}-[0-9]{6}\.tar\.gpg$' | sort -r \
    | awk -v l="$limite" -v m="$2" 'NR > m && substr($0, 9, 8) < l'
}

# ---------------------------------------------------------------------
# Sauvegarde
# ---------------------------------------------------------------------
sauvegarder() {
  local envoyer=$1
  exiger_supabase
  [ -s "$PHRASE_SAUVEGARDE_FICHIER" ] || erreur "Phrase secrète absente : sudo bash $0 --initialiser"
  if [ "$envoyer" = "oui" ]; then
    command -v rclone >/dev/null || erreur "rclone n'est pas installé."
    rclone listremotes | grep -qx "$NOM_REMOTE:" || erreur "Remote rclone « $NOM_REMOTE » absent : sudo bash $0 --configurer-stockage"
  fi

  # Une seule sauvegarde à la fois.
  exec 9> /run/lock/makisha-sauvegarde.lock
  flock -n 9 || erreur "Une sauvegarde est déjà en cours."

  install -d -m 700 "$SAUVEGARDE_DOSSIER"
  install -d -m 755 "$ETAT_DIR"
  local stockage nom travail debut taille_stockage libre
  stockage=$(cat "$ETAT_DIR/chemin-stockage" 2>/dev/null || echo "$SUPABASE_DOCKER/volumes/storage")
  [ -d "$stockage" ] || erreur "Dossier des fichiers introuvable : $stockage"
  nom="makisha-$(date +%Y%m%d-%H%M%S)"
  debut=$SECONDS

  # Place libre : au moins deux fois les fichiers + 2 Go.
  taille_stockage=$(du -sk "$stockage" | cut -f1)
  libre=$(df -Pk "$SAUVEGARDE_DOSSIER" | awk 'NR == 2 {print $4}')
  if [ "$libre" -lt $((taille_stockage * 2 + 2 * 1024 * 1024)) ]; then
    erreur "Place insuffisante dans $SAUVEGARDE_DOSSIER ($((libre / 1024)) Mo libres). Réduisez GARDER_JOURS_LOCAL."
  fi

  travail=$(mktemp -d "$SAUVEGARDE_DOSSIER/.travail-XXXXXX")
  chmod 700 "$travail"
  A_NETTOYER=("$travail" "$SAUVEGARDE_DOSSIER/$nom.tar.gpg.partiel")
  journaliser sauvegarde "Début de $nom"

  # 1. Base complète (rôle supabase_admin : tous les schémas, auth et stockage compris)
  info "Base de données…"
  dc exec -T db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" exec pg_dump -h 127.0.0.1 -U supabase_admin -d postgres -Fc -Z 6' \
    > "$travail/base.dump"
  dc exec -T db pg_restore -l < "$travail/base.dump" > "$travail/sommaire.txt" \
    || erreur "Le fichier de la base est illisible."
  # Nombre de lignes par table, pour contrôler une restauration.
  sql_valeur "select table_schema || '.' || table_name,
                     (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
              from information_schema.tables
              where table_type = 'BASE TABLE' and table_schema in ('public', 'auth', 'storage')
              order by 1" > "$travail/comptages.tsv"

  # 2. Fichiers du stockage (un fichier modifié pendant la copie n'est pas une erreur)
  info "Fichiers du stockage…"
  local code=0
  tar -C "$(dirname "$stockage")" --warning=no-file-changed -czf "$travail/stockage.tar.gz" "$(basename "$stockage")" || code=$?
  [ "$code" -le 1 ] || erreur "Archive des fichiers impossible (tar : $code)."

  # 3. Configuration du serveur
  info "Configuration…"
  local elements=()
  for f in "$SUPABASE_ENV" "$SUPABASE_DOCKER/docker-compose.override.yml" "$SUPABASE_DOSSIER/VERSION" \
           "$MAKISHA_CONFIG" /etc/makisha/web.env /etc/makisha/mobile.env /etc/caddy/Caddyfile; do
    [ -f "$f" ] && elements+=("${f#/}")
  done
  tar -C / -czf "$travail/configuration.tar.gz" "${elements[@]}"

  # 4. Fiche d'information
  {
    echo "sauvegarde : $nom"
    echo "serveur : $(hostname)"
    echo "supabase : $(head -n 1 "$SUPABASE_DOSSIER/VERSION" 2>/dev/null || echo inconnu)"
    echo "postgres : $(sql_valeur 'show server_version')"
    echo "makisha : $(git -C "$DEPOT" rev-parse --short HEAD 2>/dev/null || echo inconnu)"
    echo "migrations : $(sql_valeur "select string_agg(version, ' ' order by version) from supabase_migrations.schema_migrations" 2>/dev/null || echo aucune)"
  } > "$travail/infos.txt"
  (cd "$travail" && sha256sum base.dump stockage.tar.gz configuration.tar.gz comptages.tsv infos.txt sommaire.txt > SHA256SUMS)

  # 5. Chiffrement puis vérification de l'archive chiffrée
  info "Chiffrement…"
  tar -C "$travail" -cf - base.dump stockage.tar.gz configuration.tar.gz comptages.tsv infos.txt sommaire.txt SHA256SUMS \
    | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PHRASE_SAUVEGARDE_FICHIER" \
        --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --compress-algo none \
        -o "$SAUVEGARDE_DOSSIER/$nom.tar.gpg.partiel"
  gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$PHRASE_SAUVEGARDE_FICHIER" \
      --decrypt "$SAUVEGARDE_DOSSIER/$nom.tar.gpg.partiel" | tar -tf - > /dev/null \
    || erreur "L'archive chiffrée ne se relit pas."
  mv "$SAUVEGARDE_DOSSIER/$nom.tar.gpg.partiel" "$SAUVEGARDE_DOSSIER/$nom.tar.gpg"
  chmod 600 "$SAUVEGARDE_DOSSIER/$nom.tar.gpg"
  local taille
  taille=$(stat -c %s "$SAUVEGARDE_DOSSIER/$nom.tar.gpg")
  ok "Archive : $SAUVEGARDE_DOSSIER/$nom.tar.gpg ($((taille / 1024 / 1024)) Mo)"

  # 6. Copie hors du serveur, vérifiée par la taille
  if [ "$envoyer" = "oui" ]; then
    info "Copie hors du serveur ($RCLONE_DESTINATION)…"
    rclone copyto --retries 5 --low-level-retries 10 "$SAUVEGARDE_DOSSIER/$nom.tar.gpg" "$RCLONE_DESTINATION/$nom.tar.gpg"
    local distante
    distante=$(rclone lsf --format s --files-only --include "$nom.tar.gpg" "$RCLONE_DESTINATION" | head -n 1)
    [ "$distante" = "$taille" ] || erreur "Copie distante incomplète ($distante octets au lieu de $taille)."
    ok "Copie distante vérifiée"
  fi

  # 7. Ménage (jamais avant qu'une nouvelle copie soit en place)
  local f
  while IFS= read -r f; do
    rm -f -- "${SAUVEGARDE_DOSSIER:?}/$f"
    journaliser sauvegarde "Supprimée ici : $f"
  done < <(find "$SAUVEGARDE_DOSSIER" -maxdepth 1 -type f -printf '%f\n' | a_supprimer "$GARDER_JOURS_LOCAL" "$GARDER_MINIMUM")
  if [ "$envoyer" = "oui" ]; then
    while IFS= read -r f; do
      rclone deletefile "$RCLONE_DESTINATION/$f"
      journaliser sauvegarde "Supprimée sur le stockage distant : $f"
    done < <(rclone lsf --files-only "$RCLONE_DESTINATION" | a_supprimer "$GARDER_JOURS_DISTANT" "$GARDER_MINIMUM")
  fi

  echo "$nom" > "$ETAT_DIR/derniere-sauvegarde"
  journaliser sauvegarde "Réussie : $nom ($((taille / 1024 / 1024)) Mo, $((SECONDS - debut)) s, envoi : $envoyer)"
  [ "$envoyer" = "oui" ] && pinger "$URL_PING_SAUVEGARDE" "" "$nom"
  ok "Sauvegarde terminée en $((SECONDS - debut)) s"
}

# Fin de la sauvegarde : ménage des fichiers temporaires et, en cas d'échec
# (quelle qu'en soit la cause), journal + alerte + signal « fail » à Healthchecks.
A_NETTOYER=()
fin_sauvegarde() {
  local statut=$?
  [ "${#A_NETTOYER[@]}" -gt 0 ] && rm -rf -- "${A_NETTOYER[@]}"
  if [ "$statut" -ne 0 ]; then
    local message="Échec de la sauvegarde sur $(hostname) (code $statut)"
    journaliser sauvegarde "$message"
    alerter "$message. Détails : journalctl -u makisha-sauvegarde ou $JOURNAL_DIR/sauvegarde.log"
    pinger "$URL_PING_SAUVEGARDE" "/fail" "$message"
  fi
}

case "$MODE" in
  --initialiser) initialiser ;;
  --configurer-stockage) configurer_stockage ;;
  --installer) installer ;;
  --sans-envoi) trap fin_sauvegarde EXIT; sauvegarder non ;;
  sauvegarder) trap fin_sauvegarde EXIT; sauvegarder oui ;;
  *) erreur "Option inconnue : $MODE (voir l'en-tête du script)." ;;
esac
