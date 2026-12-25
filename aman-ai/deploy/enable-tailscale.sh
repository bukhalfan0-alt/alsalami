#!/usr/bin/env bash
# AMAN AI — open the parent dashboard from anywhere, privately, through Tailscale.
#
#   bash ~/aman-ai/deploy/enable-tailscale.sh        # publish at https://<this computer>.<tailnet>.ts.net/aman/
#   bash ~/aman-ai/deploy/enable-tailscale.sh --off  # stop
#
# Only devices signed in to YOUR Tailscale account can reach it (nothing is opened on the internet,
# no router port is forwarded). Tailscale provides the HTTPS certificate. AMAN keeps its own login.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$APP_DIR/aman.env"
PORT="$( (grep -E '^AMAN_PORT=' "$ENV_FILE" 2>/dev/null || true) | tail -1 | cut -d= -f2-)"; PORT="${PORT:-4710}"
MOUNT=/aman

die() { printf '\n\033[1;31m!! %s\033[0m\n' "$*" >&2; exit 1; }
ok()  { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }

command -v tailscale >/dev/null || die "Tailscale is not installed on this computer."
tailscale status >/dev/null 2>&1 || die "Tailscale is not signed in. Run: sudo tailscale up"

if [ "${1:-}" = "--off" ]; then
  tailscale serve --https=443 --set-path "$MOUNT" off && ok "Stopped: AMAN is no longer published on Tailscale."
  exit 0
fi

curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null || die "AMAN is not answering on port $PORT. Start it first: systemctl --user start aman-ai"

if ! OUT="$(tailscale serve --bg --https=443 --set-path "$MOUNT" "http://127.0.0.1:$PORT" 2>&1)"; then
  echo "$OUT"
  if echo "$OUT" | grep -qiE 'access denied|permission|operator'; then
    die "Tailscale needs permission once. Run:  sudo tailscale set --operator=$USER   then run this script again."
  fi
  if echo "$OUT" | grep -qiE 'https|certificate|cert'; then
    die "Turn on HTTPS for your tailnet once: https://login.tailscale.com/admin/dns  →  HTTPS Certificates → Enable. Then run this script again."
  fi
  die "tailscale serve failed (see above)."
fi

NAME="$(tailscale status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')"
ok "AMAN is ready (Tailscale devices only):"
echo "   https://$NAME$MOUNT/"
echo
echo "Open it on your phone with the Tailscale app connected. To stop: bash $0 --off"
tailscale serve status 2>/dev/null || true
