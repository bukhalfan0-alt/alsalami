#!/usr/bin/env bash
# AMAN AI — let every device on the home network use the AMAN DNS filter.
#
#   sudo bash enable-home-dns.sh        # turn on
#   sudo bash enable-home-dns.sh --off  # undo everything this script did
#
# What it does (visible and reversible):
#   1. Redirects DNS (port 53) arriving at this server's home address to the AMAN filter port
#      (AMAN keeps running as a normal user; no extra privileges for Node).
#   2. Opens that port in the firewall for the home network only (not the internet).
#   3. Tells AMAN that the network can reach it on port 53, then restarts it.
# Then set the router's DHCP "DNS Server 1" to this server's address.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$APP_DIR/aman.env"
APP_USER="$(stat -c %U "$APP_DIR")"
UNIT=/etc/systemd/system/aman-dns-redirect.service
RULES=/etc/aman-dns-redirect.nft

[ "$(id -u)" = 0 ] || { echo "Run with sudo: sudo bash $0 $*"; exit 1; }
[ -f "$ENV_FILE" ] || { echo "Cannot find $ENV_FILE"; exit 1; }
get() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2-; }
IP="$(get AMAN_SERVER_IP)"; PORT="$(get AMAN_DNS_PORT)"; PORT="${PORT:-5354}"
[[ "$IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "AMAN_SERVER_IP is not set in $ENV_FILE"; exit 1; }
NET="${IP%.*}.0/24"
restart_aman() {
  local uid; uid="$(id -u "$APP_USER")"
  sudo -u "$APP_USER" XDG_RUNTIME_DIR="/run/user/$uid" systemctl --user restart aman-ai && echo "AMAN restarted."
}
set_env() { # set_env NAME VALUE (keeps the file private to its owner)
  if grep -qE "^$1=" "$ENV_FILE"; then sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"; else echo "$1=$2" >> "$ENV_FILE"; fi
  chown "$APP_USER": "$ENV_FILE"; chmod 600 "$ENV_FILE"
}

if [ "${1:-}" = "--off" ]; then
  systemctl disable --now aman-dns-redirect.service 2>/dev/null || true
  nft delete table ip aman_dns 2>/dev/null || true
  rm -f "$UNIT" "$RULES"; systemctl daemon-reload
  command -v ufw >/dev/null && { ufw delete allow from "$NET" to any port "$PORT" proto udp >/dev/null 2>&1 || true; ufw delete allow from "$NET" to any port 53 proto udp >/dev/null 2>&1 || true; }
  sed -i '/^AMAN_DNS_PUBLIC_PORT=/d' "$ENV_FILE"
  restart_aman
  echo "Done: home DNS redirect removed. Remember to set the router's DNS back to automatic."
  exit 0
fi

echo "AMAN home DNS: $IP:53 -> local port $PORT, allowed from $NET only."
cat > "$RULES" <<EOF
# Created by AMAN AI (enable-home-dns.sh). Remove with: sudo bash $APP_DIR/deploy/enable-home-dns.sh --off
table ip aman_dns {
  chain pre {
    type nat hook prerouting priority dstnat; policy accept;
    ip daddr $IP udp dport 53 redirect to :$PORT
  }
  chain out {
    type nat hook output priority -100; policy accept;
    ip daddr $IP udp dport 53 redirect to :$PORT
  }
}
EOF
cat > "$UNIT" <<EOF
[Unit]
Description=AMAN AI - send home-network DNS (port 53) to the AMAN filter
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStartPre=-/usr/sbin/nft delete table ip aman_dns
ExecStart=/usr/sbin/nft -f $RULES
ExecStop=/usr/sbin/nft delete table ip aman_dns

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now aman-dns-redirect.service
systemctl restart aman-dns-redirect.service
if command -v ufw >/dev/null; then
  ufw allow from "$NET" to any port "$PORT" proto udp comment 'AMAN DNS filter' >/dev/null
  ufw allow from "$NET" to any port 53 proto udp comment 'AMAN DNS filter' >/dev/null
  echo "Firewall: DNS allowed from $NET only."
fi
set_env AMAN_DNS_PUBLIC_PORT 53
restart_aman
sleep 2
if command -v dig >/dev/null; then
  echo -n "Self-test (google.com via $IP:53): "; dig +short +time=3 @"$IP" google.com A | head -1 || true
fi
echo
echo "Done. Now on the router (ASUS): LAN -> DHCP Server -> DNS Server 1 = $IP, DNS Server 2 = 1.1.1.3,"
echo "'Advertise router's IP in addition to user-specified DNS' = No -> Apply."
echo "Undo any time: sudo bash $APP_DIR/deploy/enable-home-dns.sh --off"
