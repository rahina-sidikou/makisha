#!/usr/bin/env bash
# =====================================================================
# Makisha — étape 1 : préparer un serveur Ubuntu 24.04 LTS neuf.
#   * mises à jour + mises à jour de sécurité automatiques
#   * pare-feu (22, 80, 443 seulement) et fail2ban
#   * Docker Engine + compose (dépôt officiel Docker), Caddy (dépôt officiel)
#   * fichier d'échange (swap), fuseau horaire, compte de travail non-root
#
# Usage :
#   sudo bash preparer-serveur.sh                  # relançable sans risque
#   sudo bash preparer-serveur.sh --verrouiller-ssh
#        (après avoir vérifié que la connexion par clé SSH du compte de
#         travail fonctionne : interdit root et les mots de passe en SSH)
# =====================================================================
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/commun.sh"

exiger_root
charger_config

export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a   # Ubuntu 24.04 : redémarre les services sans poser de question
APT_OPTIONS=(-y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

# ---------------------------------------------------------------------
# Option : verrouiller SSH (clé obligatoire, root interdit)
# ---------------------------------------------------------------------
if [ "${1:-}" = "--verrouiller-ssh" ]; then
  cles="/home/$UTILISATEUR_ADMIN/.ssh/authorized_keys"
  [ -s "$cles" ] || erreur "Aucune clé SSH dans $cles : vous seriez enfermée dehors. Ajoutez d'abord votre clé (voir LISEZMOI.md)."
  cat > /etc/ssh/sshd_config.d/10-makisha.conf <<'EOF'
# Makisha : connexion SSH par clé seulement, jamais en root.
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
EOF
  sshd -t || erreur "Configuration SSH invalide : rien n'a été rechargé."
  systemctl reload ssh 2>/dev/null || systemctl restart ssh
  ok "SSH verrouillé. Gardez la session actuelle ouverte et testez dans un autre terminal :"
  info "ssh $UTILISATEUR_ADMIN@<adresse-du-serveur>"
  exit 0
fi

# ---------------------------------------------------------------------
titre "Vérifications"
# ---------------------------------------------------------------------
. /etc/os-release
if [ "${ID:-}" != "ubuntu" ] || [ "${VERSION_ID:-}" != "24.04" ]; then
  attention "Ce script est prévu pour Ubuntu 24.04 LTS (trouvé : ${PRETTY_NAME:-inconnu})."
  confirmer "Continuer quand même ?" || exit 1
fi
ok "${PRETTY_NAME}"

# ---------------------------------------------------------------------
titre "Mises à jour du système"
# ---------------------------------------------------------------------
apt-get update -q
apt-get "${APT_OPTIONS[@]}" dist-upgrade
apt-get "${APT_OPTIONS[@]}" install \
  ca-certificates curl gnupg git jq rsync openssl cron logrotate \
  ufw fail2ban python3-systemd unattended-upgrades rclone
ok "Système à jour"

# ---------------------------------------------------------------------
titre "Mises à jour de sécurité automatiques"
# ---------------------------------------------------------------------
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
cat > /etc/apt/apt.conf.d/52makisha-unattended-upgrades <<'EOF'
// Makisha : en plus des correctifs de sécurité d'Ubuntu (réglage par défaut),
// Docker et Caddy sont mis à jour automatiquement.
Unattended-Upgrade::Origins-Pattern {
        "site=download.docker.com";
        "site=dl.cloudsmith.io";
};
Unattended-Upgrade::Remove-Unused-Dependencies "true";
// Redémarrage automatique si une mise à jour l'exige (noyau), la nuit.
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
EOF
systemctl enable --now unattended-upgrades >/dev/null
ok "unattended-upgrades actif (redémarrage éventuel à 04:00)"

# ---------------------------------------------------------------------
titre "Fuseau horaire, journal système"
# ---------------------------------------------------------------------
timedatectl set-timezone "$FUSEAU_HORAIRE"
install -d /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/makisha.conf <<'EOF'
[Journal]
SystemMaxUse=500M
EOF
systemctl restart systemd-journald
ok "Fuseau : $FUSEAU_HORAIRE ; journal système limité à 500 Mo"

# ---------------------------------------------------------------------
titre "Fichier d'échange (swap)"
# ---------------------------------------------------------------------
if [ -z "$(swapon --show --noheadings)" ]; then
  fallocate -l "$TAILLE_SWAP" /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  ok "Swap de $TAILLE_SWAP créé"
else
  ok "Swap déjà présent : $(swapon --show --noheadings | awk '{print $1" "$3}' | head -n 1)"
fi
echo 'vm.swappiness=10' > /etc/sysctl.d/90-makisha.conf
sysctl -q --system

# ---------------------------------------------------------------------
titre "Pare-feu (ufw) : 22, 80, 443 seulement"
# ---------------------------------------------------------------------
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw limit 22/tcp comment 'SSH' >/dev/null
ufw allow 80/tcp comment 'HTTP (certificats, redirection)' >/dev/null
ufw allow 443/tcp comment 'HTTPS' >/dev/null
ufw allow 443/udp comment 'HTTPS (HTTP/3)' >/dev/null
ufw --force enable >/dev/null
ok "Pare-feu actif"
info "Attention : les ports publiés par Docker contournent ufw ; ils sont donc"
info "limités à 127.0.0.1 par /etc/docker/daemon.json (ci-dessous)."

# ---------------------------------------------------------------------
titre "fail2ban (blocage des essais de connexion SSH)"
# ---------------------------------------------------------------------
cat > /etc/fail2ban/jail.d/makisha.conf <<'EOF'
[DEFAULT]
bantime  = 1h
findtime = 10m
maxretry = 5
backend  = systemd

[sshd]
enabled = true
EOF
systemctl enable fail2ban >/dev/null
systemctl restart fail2ban
ok "fail2ban actif"

# ---------------------------------------------------------------------
titre "Docker Engine + compose (dépôt officiel Docker)"
# ---------------------------------------------------------------------
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  for paquet in docker.io docker-doc docker-compose docker-compose-v2 podman-docker containerd runc; do
    apt-get -y remove "$paquet" >/dev/null 2>&1 || true
  done
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME:-$VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get "${APT_OPTIONS[@]}" install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
# Ports publiés par les conteneurs : sur 127.0.0.1 par défaut (jamais exposés
# sur Internet) ; journaux des conteneurs limités en taille.
install -d /etc/docker
daemon_voulu='{
  "ip": "127.0.0.1",
  "log-driver": "json-file",
  "log-opts": { "max-size": "20m", "max-file": "5" }
}'
if [ ! -f /etc/docker/daemon.json ] || ! jq -e '.ip == "127.0.0.1"' /etc/docker/daemon.json >/dev/null 2>&1; then
  [ -f /etc/docker/daemon.json ] && cp /etc/docker/daemon.json "/etc/docker/daemon.json.avant-makisha.$(date +%s)"
  printf '%s\n' "$daemon_voulu" > /etc/docker/daemon.json
  systemctl restart docker
fi
systemctl enable --now docker containerd >/dev/null
ok "$(docker --version) ; compose $(docker compose version --short)"

# ---------------------------------------------------------------------
titre "Caddy (proxy HTTPS, dépôt officiel)"
# ---------------------------------------------------------------------
if ! command -v caddy >/dev/null; then
  apt-get "${APT_OPTIONS[@]}" install debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    > /etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get "${APT_OPTIONS[@]}" install caddy
fi
systemctl enable --now caddy >/dev/null
ok "$(caddy version | cut -d' ' -f1) (configuré plus tard par installer-supabase.sh)"

# ---------------------------------------------------------------------
titre "Compte de travail non-root : $UTILISATEUR_ADMIN"
# ---------------------------------------------------------------------
if ! id "$UTILISATEUR_ADMIN" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "$UTILISATEUR_ADMIN" >/dev/null
  ok "Compte créé"
fi
usermod -aG sudo "$UTILISATEUR_ADMIN"
maison=$(getent passwd "$UTILISATEUR_ADMIN" | cut -d: -f6)
# Reprend les clés SSH de root (déposées à la commande du VPS) si le compte n'en a pas.
if [ -s /root/.ssh/authorized_keys ] && [ ! -s "$maison/.ssh/authorized_keys" ]; then
  install -d -m 700 -o "$UTILISATEUR_ADMIN" -g "$UTILISATEUR_ADMIN" "$maison/.ssh"
  install -m 600 -o "$UTILISATEUR_ADMIN" -g "$UTILISATEUR_ADMIN" /root/.ssh/authorized_keys "$maison/.ssh/authorized_keys"
  ok "Clés SSH de root copiées pour $UTILISATEUR_ADMIN"
fi
[ -s "$maison/.ssh/authorized_keys" ] || attention "Aucune clé SSH pour $UTILISATEUR_ADMIN (voir LISEZMOI.md, « clé SSH »)."
# Mot de passe du compte (demandé par sudo), choisi au clavier par l'utilisatrice.
if passwd -S "$UTILISATEUR_ADMIN" | awk '{exit ($2 == "P") ? 0 : 1}'; then
  ok "Le compte a déjà un mot de passe"
elif [ -t 0 ]; then
  info "Choisissez le mot de passe de $UTILISATEUR_ADMIN (il sera demandé par « sudo ») :"
  passwd "$UTILISATEUR_ADMIN"
else
  attention "Pas de mot de passe pour $UTILISATEUR_ADMIN : lancez « sudo passwd $UTILISATEUR_ADMIN »."
fi

# ---------------------------------------------------------------------
titre "Dossiers de Makisha"
# ---------------------------------------------------------------------
install -d -m 700 /etc/makisha "$SAUVEGARDE_DOSSIER"
install -d -m 755 "$ETAT_DIR" "$JOURNAL_DIR" "$WEB_RACINE"
chmod 640 "$MAKISHA_CONFIG"
cat > /etc/logrotate.d/makisha <<EOF
$JOURNAL_DIR/*.log {
    monthly
    rotate 12
    compress
    missingok
    notifempty
}
EOF
if [ "$(stat -c %u "$DEPOT")" != "0" ]; then
  attention "Le dépôt $DEPOT n'appartient pas à root : les tâches automatiques (lancées par root) ne doivent"
  attention "exécuter que des fichiers que seul root peut modifier. Conseillé : sudo chown -R root:root $DEPOT"
fi
ok "Prêt"

titre "Terminé"
if [ -f /var/run/reboot-required ]; then
  attention "Un redémarrage est nécessaire : sudo reboot (puis reconnectez-vous)."
fi
info "Étape suivante : vérifiez la connexion « ssh $UTILISATEUR_ADMIN@<adresse> » dans un autre terminal,"
info "puis : sudo bash $DEPLOY_DIR/preparer-serveur.sh --verrouiller-ssh"
info "Ensuite : sudo bash $DEPLOY_DIR/installer-supabase.sh --choisir-version"
