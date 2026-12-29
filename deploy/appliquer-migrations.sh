#!/usr/bin/env bash
# =====================================================================
# Makisha — étape 3 : appliquer les migrations de supabase/migrations/
# à la base de production.
#
#   * dans l'ordre des noms de fichiers, une transaction par fichier ;
#   * chaque migration appliquée est notée dans
#     supabase_migrations.schema_migrations (la table du CLI Supabase) :
#     elle n'est jamais rejouée ;
#   * arrêt à la première erreur (le fichier fautif est annulé en entier) ;
#   * supabase/seed.sql (données de démonstration) n'est JAMAIS chargé.
#
# Usage :
#   sudo bash appliquer-migrations.sh            # applique ce qui manque
#   sudo bash appliquer-migrations.sh --etat     # montre seulement l'état
# =====================================================================
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/commun.sh"

exiger_root
charger_config
exiger_supabase
MODE="${1:-appliquer}"
MIGRATIONS="$DEPOT/supabase/migrations"
UTILISATEUR_MIGRATIONS="postgres"   # comme le CLI Supabase et l'éditeur SQL

[ -d "$MIGRATIONS" ] || erreur "Dossier introuvable : $MIGRATIONS"
attendre_base

# ---------------------------------------------------------------------
titre "Vérifications avant migration"
# ---------------------------------------------------------------------
# Les migrations créent le dossier « preuves » du stockage et branchent le
# temps réel seulement si ces services sont prêts : sinon elles sauteraient
# ces étapes sans rien dire. On vérifie donc avant.
[ "$(sql_valeur "select to_regclass('auth.users') is not null")" = "t" ] \
  || erreur "Le service d'authentification n'a pas encore créé ses tables (attendez puis relancez)."
[ "$(sql_valeur "select to_regclass('storage.buckets') is not null")" = "t" ] \
  || erreur "Le service de stockage n'a pas encore créé ses tables (attendez puis relancez)."
[ "$(sql_valeur "select exists (select 1 from pg_publication where pubname = 'supabase_realtime')")" = "t" ] \
  || erreur "La publication « supabase_realtime » (temps réel) est absente."
[ "$(sql_valeur "select exists (select 1 from pg_available_extensions where name = 'pg_cron')")" = "t" ] \
  || erreur "L'extension pg_cron (tâches planifiées) n'est pas disponible."
ok "Authentification, stockage, temps réel et pg_cron prêts"

# Table de suivi (même structure que le CLI Supabase, plus une empreinte).
psql_db supabase_admin postgres <<'SQL'
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key);
alter table supabase_migrations.schema_migrations add column if not exists statements text[];
alter table supabase_migrations.schema_migrations add column if not exists name text;
alter table supabase_migrations.schema_migrations add column if not exists empreinte_sha256 text;
alter table supabase_migrations.schema_migrations add column if not exists appliquee_le timestamptz default now();
grant usage on schema supabase_migrations to postgres;
grant select, insert, update on supabase_migrations.schema_migrations to postgres;
SQL

declare -A DEJA=()
while IFS=$'\t' read -r version empreinte; do
  [ -n "$version" ] && DEJA["$version"]="$empreinte"
done < <(sql_valeur "select version, coalesce(empreinte_sha256, '') from supabase_migrations.schema_migrations")

# ---------------------------------------------------------------------
titre "Migrations"
# ---------------------------------------------------------------------
appliquees=0; presentes=0; en_attente=0
while IFS= read -r fichier; do
  nom_fichier=$(basename "$fichier")
  case "$nom_fichier" in
    seed*|*seed.sql) erreur "Fichier de démonstration dans les migrations : $nom_fichier (refusé)." ;;
  esac
  [[ "$nom_fichier" =~ ^([0-9]+)_(.+)\.sql$ ]] || erreur "Nom de migration inattendu : $nom_fichier (attendu : AAAAMMJJhhmmss_nom.sql)"
  version="${BASH_REMATCH[1]}"
  nom="${BASH_REMATCH[2]}"
  empreinte=$(sha256sum "$fichier" | cut -d' ' -f1)

  if [ -n "${DEJA[$version]+x}" ]; then
    if [ -n "${DEJA[$version]}" ] && [ "${DEJA[$version]}" != "$empreinte" ]; then
      erreur "$nom_fichier a été MODIFIÉ après avoir été appliqué : on ne le rejoue pas.
   Écrivez une nouvelle migration pour la correction."
    fi
    if [ -z "${DEJA[$version]}" ] && [ "$MODE" = "appliquer" ]; then
      sql_valeur "update supabase_migrations.schema_migrations set empreinte_sha256 = '$empreinte' where version = '$version'" >/dev/null
    fi
    presentes=$((presentes + 1))
    continue
  fi

  if [ "$MODE" = "--etat" ]; then
    info "à appliquer : $nom_fichier"
    en_attente=$((en_attente + 1))
    continue
  fi

  info "application : $nom_fichier"
  # Une seule transaction : le fichier, puis la ligne de suivi. En cas d'erreur, rien n'est gardé.
  sortie=$(mktemp)
  set +e
  {
    cat "$fichier"
    printf '\n;\ninsert into supabase_migrations.schema_migrations (version, name, empreinte_sha256)\n'
    printf "values ('%s', '%s', '%s');\n" "$version" "${nom//\'/\'\'}" "$empreinte"
  } | psql_db "$UTILISATEUR_MIGRATIONS" postgres --single-transaction > "$sortie" 2>&1
  statut=$?
  set -e
  grep -vE '^(psql:[^ ]+: )?(NOTICE|DETAIL|HINT|WARNING):|^$' "$sortie" | sed 's/^/     /' || true
  rm -f "$sortie"
  if [ "$statut" -ne 0 ]; then
    erreur "Échec de $nom_fichier : rien de ce fichier n'a été gardé. Corrigez puis relancez."
  fi
  ok "$nom_fichier"
  appliquees=$((appliquees + 1))
done < <(find "$MIGRATIONS" -maxdepth 1 -type f -name '*.sql' | LC_ALL=C sort)

if [ "$MODE" = "--etat" ]; then
  ok "$presentes déjà appliquée(s), $en_attente à appliquer"
  exit 0
fi

# L'API relit le schéma tout de suite.
sql_valeur "notify pgrst, 'reload schema'" >/dev/null
ok "$appliquees migration(s) appliquée(s), $presentes déjà présente(s)"

# Contrôles : le dossier des preuves et les tâches planifiées existent.
[ "$(sql_valeur "select count(*) from storage.buckets where id = 'preuves'")" = "1" ] \
  && ok "Dossier de stockage « preuves » présent" || attention "Dossier de stockage « preuves » absent."
info "Tâches planifiées : $(sql_valeur "select string_agg(jobname, ', ' order by jobname) from cron.job" || echo '?')"
info "Étape suivante : sudo bash $DEPLOY_DIR/creer-administrateur.sh"
