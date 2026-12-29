#!/usr/bin/env bash
# =====================================================================
# Makisha — étape 4 : créer le premier compte administrateur.
#
# À lancer VOUS-MÊME dans un terminal : l'e-mail, le nom, le téléphone et
# le mot de passe sont demandés au clavier (le mot de passe ne s'affiche
# pas, n'est jamais passé en argument ni enregistré).
#
# Le compte est créé par l'API d'administration de l'authentification
# (clé service_role lue dans le .env du serveur, appel local uniquement),
# puis sa fiche reçoit le rôle « administrateur » et est activée.
#
# Comme pour tout le siège dans Makisha, l'administrateur se connecte au
# tableau de bord avec son E-MAIL ; le téléphone est gardé sur sa fiche.
#
# Usage : sudo bash creer-administrateur.sh
# =====================================================================
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/commun.sh"

exiger_root
charger_config
exiger_supabase
[ -t 0 ] || erreur "À lancer dans un terminal : les informations sont saisies au clavier."
attendre_base

[ "$(sql_valeur "select to_regclass('public.profiles') is not null")" = "t" ] \
  || erreur "Les migrations ne sont pas appliquées : lancez d'abord appliquer-migrations.sh."

CLE_SERVICE=$(lire_env SERVICE_ROLE_KEY)
CLE_ANON=$(lire_env ANON_KEY)
PORT=$(lire_env KONG_HTTP_PORT); PORT=${PORT:-8000}
API="http://127.0.0.1:$PORT"
[ "$(role_jwt "$CLE_SERVICE")" = "service_role" ] || erreur "Clé service_role invalide dans $SUPABASE_ENV."

TEMP=$(mktemp -d)
chmod 700 "$TEMP"
nettoyer() { rm -rf "$TEMP"; unset MDP MDP2 2>/dev/null || true; }
trap nettoyer EXIT

# Les clés vont dans des fichiers d'en-têtes (jamais sur la ligne de commande).
printf 'apikey: %s\nAuthorization: Bearer %s\nContent-Type: application/json\n' "$CLE_SERVICE" "$CLE_SERVICE" > "$TEMP/entetes-admin"
printf 'apikey: %s\nContent-Type: application/json\n' "$CLE_ANON" > "$TEMP/entetes-anon"

# Retire les espaces au début et à la fin (les apostrophes des noms sont gardées).
sans_espaces() {
  local v=$1
  v="${v#"${v%%[![:space:]]*}"}"
  printf '%s' "${v%"${v##*[![:space:]]}"}"
}

titre "Premier compte administrateur"

# --- E-mail (identifiant de connexion du tableau de bord) ---------------
while :; do
  read -r -p "   E-mail de connexion : " EMAIL
  EMAIL=$(sans_espaces "$(tr '[:upper:]' '[:lower:]' <<< "$EMAIL")")
  [[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] && break
  attention "Cet e-mail n'est pas valide."
done

existant=$(printf '%s\n' "select p.id, p.role, p.actif from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = :'email';" \
  | psql_db supabase_admin postgres -t -A -F "$(printf '\t')" -v email="$EMAIL")
if [ -n "$existant" ]; then
  IFS=$'\t' read -r ID ROLE ACTIF <<< "$existant"
  if [ "$ROLE" = "administrateur" ] && [ "$ACTIF" = "t" ]; then
    ok "Ce compte existe déjà et il est administrateur. Rien à faire."
    exit 0
  fi
  confirmer "Un compte existe déjà avec cet e-mail (rôle : $ROLE). En faire un administrateur actif ?" || exit 1
fi

# --- Nom et téléphone ----------------------------------------------------
while :; do
  read -r -p "   Nom complet : " NOM
  NOM=$(sans_espaces "$NOM")
  [ "${#NOM}" -ge 2 ] && break
  attention "Le nom est obligatoire."
done
while :; do
  read -r -p "   Téléphone (8 chiffres, facultatif) : " TEL
  TEL=$(sans_espaces "$TEL")
  [ -z "$TEL" ] && break
  if TEL=$(printf '%s\n' "select public.fn_normaliser_telephone(:'tel');" | psql_db supabase_admin postgres -t -A -v tel="$TEL" 2>/dev/null); then
    break
  fi
  attention "Ce numéro n'est pas valide (exemple : 90 12 34 56)."
done

# --- Création du compte de connexion (si besoin) ----------------------
if [ -z "$existant" ]; then
  while :; do
    read -r -s -p "   Mot de passe (8 caractères minimum, non affiché) : " MDP; echo
    read -r -s -p "   Le même, encore une fois : " MDP2; echo
    if [ "$MDP" != "$MDP2" ]; then attention "Les deux saisies sont différentes."; continue; fi
    if [ "${#MDP}" -lt 8 ]; then attention "8 caractères au minimum."; continue; fi
    if [ "$(LC_ALL=C; printf '%s' "$MDP" | wc -c)" -gt 72 ]; then attention "72 caractères au maximum."; continue; fi
    break
  done
  unset MDP2

  # Corps de la requête construit par jq ; le mot de passe passe par l'environnement de jq.
  reponse=$(MDP="$MDP" jq -n --arg email "$EMAIL" --arg nom "$NOM" \
      '{email: $email, password: env.MDP, email_confirm: true, user_metadata: {nom_complet: $nom}}' \
    | curl -sS -m 30 -X POST -H @"$TEMP/entetes-admin" --data-binary @- -w '\n%{http_code}' "$API/auth/v1/admin/users")
  code=$(tail -n 1 <<< "$reponse")
  corps=$(sed '$d' <<< "$reponse")
  if [ "$code" != "200" ] && [ "$code" != "201" ]; then
    erreur "Création refusée (code $code) : $(jq -r '.msg // .message // .error_description // .' <<< "$corps" 2>/dev/null)"
  fi
  ID=$(jq -r '.id' <<< "$corps")
  [[ "$ID" =~ ^[0-9a-f-]{36}$ ]] || erreur "Réponse inattendue de l'authentification."
  ok "Compte de connexion créé"
fi

# --- Fiche : rôle administrateur, compte actif ---------------------------
# Le déclencheur trg_creer_profil a créé la fiche (rôle « revendeur », inactive).
# Hors session utilisateur, fn_proteger_profil autorise ce changement.
psql_db supabase_admin postgres -v id="$ID" -v email="$EMAIL" -v nom="$NOM" -v tel="$TEL" >/dev/null <<'SQL'
begin;
insert into public.profiles (id, nom_complet, telephone, email, role, actif, mot_de_passe_provisoire, langue)
values (:'id', :'nom', nullif(:'tel', ''), :'email', 'administrateur', true, false, 'fr')
on conflict (id) do update set
  nom_complet = excluded.nom_complet,
  telephone = excluded.telephone,
  role = 'administrateur',
  actif = true,
  deleted_at = null,
  mot_de_passe_provisoire = false;
-- Identifiant de connexion du siège : e-mail confirmé, comme les comptes créés depuis le tableau de bord.
select public.fn_appliquer_identifiants(:'id'::uuid, 'administrateur', :'email', nullif(:'tel', ''));
commit;
SQL

verif=$(printf '%s\n' "select role || ' ' || actif from public.profiles where id = :'id';" | psql_db supabase_admin postgres -t -A -v id="$ID")
[ "$verif" = "administrateur t" ] || erreur "La fiche n'a pas été mise à jour (trouvé : $verif)."
ok "Fiche : administrateur, actif"

# --- Essai de connexion -------------------------------------------------
if [ -n "${MDP:-}" ]; then
  code=$(MDP="$MDP" jq -n --arg email "$EMAIL" '{email: $email, password: env.MDP}' \
    | curl -s -o /dev/null -w '%{http_code}' -m 30 -X POST -H @"$TEMP/entetes-anon" --data-binary @- \
        "$API/auth/v1/token?grant_type=password")
  unset MDP
  [ "$code" = "200" ] && ok "Connexion vérifiée" || attention "L'essai de connexion a répondu $code."
fi

titre "Terminé"
info "Connectez-vous sur https://$DOMAINE_APP avec $EMAIL."
info "Créez ensuite les superviseurs et les commerciaux depuis le tableau de bord (Utilisateurs)."
