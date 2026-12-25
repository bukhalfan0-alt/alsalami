#!/usr/bin/env bash
# AMAN AI — protect the children's phones outside the home (4G/5G, school, friends' Wi-Fi) through Tailscale.
#
#   sudo bash ~/aman-ai/deploy/enable-away.sh        # turn on
#   sudo bash ~/aman-ai/deploy/enable-away.sh --off  # undo
#
# What it does (visible and reversible):
#   Sends DNS (port 53) arriving at this computer's Tailscale address to the AMAN filter port.
# Then, once, in the Tailscale admin page (DNS): add this computer's Tailscale address as a nameserver
# and turn on "Override DNS servers". Every phone signed in to your Tailscale account then looks up
# sites through AMAN wherever it is. The children know: the Tailscale icon is shown on their phone.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$APP_DIR/aman.env"
UNIT=/etc/systemd/system/aman-away-dns.service
RULES=/etc/aman-away-dns.nft

[ "$(id -u)" = 0 ] || { echo "Run with sudo: sudo bash $0 $*"; exit 1; }
command -v tailscale >/dev/null || { echo "Tailscale is not installed."; exit 1; }
PORT="$( (grep -E '^AMAN_DNS_PORT=' "$ENV_FILE" 2>/dev/null || true) | tail -1 | cut -d= -f2-)"; PORT="${PORT:-5354}"

if [ "${1:-}" = "--off" ]; then
  systemctl disable --now aman-away-dns.service 2>/dev/null || true
  nft delete table ip aman_away 2>/dev/null || true
  rm -f "$UNIT" "$RULES"; systemctl daemon-reload
  echo "Done. In the Tailscale admin page (DNS) remove this computer's nameserver too."
  exit 0
fi

TSIP="$(tailscale ip -4 | head -1)"
[[ "$TSIP" =~ ^100\. ]] || { echo "No Tailscale address found. Is Tailscale signed in?"; exit 1; }
cat > "$RULES" <<EOR
# Created by AMAN AI (enable-away.sh). Remove with: sudo bash $APP_DIR/deploy/enable-away.sh --off
table ip aman_away {
  chain pre {
    type nat hook prerouting priority dstnat; policy accept;
    iifname "tailscale0" ip daddr $TSIP udp dport 53 redirect to :$PORT
  }
}
EOR
cat > "$UNIT" <<EOU
[Unit]
Description=AMAN AI - send Tailscale DNS (port 53) to the AMAN filter
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStartPre=-/usr/sbin/nft delete table ip aman_away
ExecStart=/usr/sbin/nft -f $RULES
ExecStop=-/usr/sbin/nft delete table ip aman_away

[Install]
WantedBy=multi-user.target
EOU
systemctl daemon-reload
systemctl enable --now aman-away-dns.service
command -v ufw >/dev/null && ufw allow in on tailscale0 to any port "$PORT" proto udp >/dev/null 2>&1 || true
echo
echo "== Done: $TSIP:53 -> AMAN (port $PORT), from Tailscale only."
echo "Now, once: https://login.tailscale.com/admin/dns"
echo "  1. Nameservers -> Add nameserver -> Custom -> $TSIP"
echo "  2. Turn on 'Override DNS servers'"
echo "  3. On each child's phone: install Tailscale, sign in to your account, turn on 'VPN On Demand' / 'Always-on VPN'."
