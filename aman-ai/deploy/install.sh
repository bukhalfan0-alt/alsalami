#!/usr/bin/env bash
# Install AMAN AI on Ubuntu Server as an isolated systemd service.
# - Runs as its own unprivileged user "aman"
# - Own directory (/opt/aman-ai), own data dir (/var/lib/aman-ai), own port (4710)
# - Does NOT touch Docker, Nginx/Caddy, or any existing site (e.g. Glucose AI on port 3000)
# Usage (from the repository): sudo bash aman-ai/deploy/install.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${AMAN_PORT:-4710}"

if [ "$(id -u)" != 0 ]; then echo "run with sudo"; exit 1; fi

# 1) Node.js >= 22.5 (node:sqlite)
NODE_MAJOR=$(node -v 2>/dev/null | sed 's/v\([0-9]*\).*/\1/' || echo 0)
if [ "${NODE_MAJOR:-0}" -lt 22 ]; then
  echo "Installing Node.js 22 from NodeSource..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
command -v ffmpeg >/dev/null || apt-get install -y ffmpeg

# 2) Port must be free
if ss -ltn "( sport = :$PORT )" | grep -q ":$PORT"; then
  echo "Port $PORT is already in use. Set AMAN_PORT to a free port and re-run."; exit 1
fi

# 3) Backup an existing install before upgrading
if [ -d /var/lib/aman-ai ] && [ -f /var/lib/aman-ai/aman.db ]; then
  AMAN_DATA_DIR=/var/lib/aman-ai AMAN_BACKUP_DIR=/var/backups/aman-ai bash "$SRC/scripts/backup.sh" || true
fi

id aman >/dev/null 2>&1 || useradd --system --home /var/lib/aman-ai --shell /usr/sbin/nologin aman
mkdir -p /opt/aman-ai /var/lib/aman-ai /var/backups/aman-ai
rsync -a --delete --exclude data --exclude backups --exclude 'config/blocklist.txt' "$SRC/" /opt/aman-ai/
[ -f /opt/aman-ai/config/blocklist.txt ] || cp "$SRC/config/blocklist.txt" /opt/aman-ai/config/blocklist.txt
chown -R aman:aman /var/lib/aman-ai /opt/aman-ai/config /var/backups/aman-ai
chmod 700 /var/lib/aman-ai /var/backups/aman-ai

if [ ! -f /etc/aman-ai.env ]; then
  sed "s/^AMAN_PORT=.*/AMAN_PORT=$PORT/; s#^AMAN_DATA_DIR=.*#AMAN_DATA_DIR=/var/lib/aman-ai#" "$SRC/.env.example" > /etc/aman-ai.env
  chmod 600 /etc/aman-ai.env
fi
install -m 644 "$SRC/deploy/aman-ai.service" /etc/systemd/system/aman-ai.service

# Daily backup at 03:15
cat > /etc/cron.d/aman-ai-backup <<CRON
15 3 * * * aman AMAN_DATA_DIR=/var/lib/aman-ai AMAN_BACKUP_DIR=/var/backups/aman-ai /bin/bash /opt/aman-ai/scripts/backup.sh >/dev/null 2>&1
CRON

systemctl daemon-reload
systemctl enable --now aman-ai
sleep 2
systemctl --no-pager status aman-ai | head -n 8
IP=$(hostname -I | awk '{print $1}')
echo
echo "AMAN AI is running:  http://$IP:$PORT"
echo "Open it, create the parent account, then add children."
echo "Optional: ufw allow from 192.168.0.0/16 to any port $PORT proto tcp"
