#!/bin/bash
# Vérifie les migrations dans une base PostgreSQL jetable (Docker), sans toucher à Supabase.
# Usage : bash supabase/tests/lancer.sh
set -u
T=$(cd "$(dirname "$0")" && pwd)
M=$T/../migrations
C=makisha-test-$$

docker run -d --rm --name $C -e POSTGRES_PASSWORD=test postgres:16-alpine >/dev/null || exit 1
trap 'docker rm -f $C >/dev/null 2>&1' EXIT
until docker exec $C psql -U postgres -h 127.0.0.1 -qc "select 1" >/dev/null 2>&1; do sleep 1; done

for f in "$T/00_imitation_supabase.sql" $(ls "$M"/*.sql | sort); do
  echo "== $(basename "$f")"
  docker exec -i $C psql -U postgres -q -v ON_ERROR_STOP=1 < "$f" 2>&1 | grep -v "^NOTICE\|^WARNING\|^HINT\|^$" | head -20
  [ ${PIPESTATUS[0]} -eq 0 ] || { echo "ECHEC"; exit 1; }
done

# Les scénarios se suivent dans la même base : chacun reprend là où le précédent s'arrête.
for s in scenario.sql scenario_integrations.sql; do
  echo "== $s"
  docker exec -i $C psql -U postgres -q -v ON_ERROR_STOP=1 < "$T/$s" 2>&1 | grep -E "^ECHEC|^ERROR|réussis"
done
