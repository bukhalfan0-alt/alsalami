#!/usr/bin/env bash
# AMAN AI – أمان : one-command updater.
# Pulls the latest code from the working branch, backs up the current install,
# copies code only (never touches aman.env, discord.env, config/, aman-data),
# restarts the service and prints the running version.
#
# First time:
#   gh api "repos/bukhalfan0-alt/alsalami/contents/aman-ai/deploy/update.sh?ref=claude/aman-ai-child-protection-vfqmj0" -H "Accept: application/vnd.github.raw" > ~/aman-ai/deploy/update.sh && bash ~/aman-ai/deploy/update.sh
# After that, any time:
#   bash ~/aman-ai/deploy/update.sh
set -euo pipefail

REPO="bukhalfan0-alt/alsalami"
BRANCH="claude/aman-ai-child-protection-vfqmj0"
DEST="$HOME/aman-ai"

echo "== AMAN update =="
mkdir -p "$HOME/aman-backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
echo "1/4 backup -> ~/aman-backups/pre-$STAMP"
cp -a "$DEST" "$HOME/aman-backups/pre-$STAMP"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
echo "2/4 download latest ($BRANCH)"
gh api "repos/$REPO/tarball/$BRANCH" > "$TMP/src.tgz"
tar -xzf "$TMP/src.tgz" -C "$TMP"
SRC="$(echo "$TMP"/*/aman-ai)"

echo "3/4 install code (keeps your settings & data)"
cp -a "$SRC/server.js" "$SRC/package.json" "$SRC/src" "$SRC/public" \
      "$SRC/extension" "$SRC/scripts" "$SRC/tests" "$SRC/docs" "$SRC/deploy" "$DEST"/

echo "4/4 restart"
systemctl --user restart aman-ai
sleep 3
printf '\n== done — running version: '
curl -s http://127.0.0.1:4710/api/health || echo "(could not reach server)"
printf '\n\nNow clear the app cache:\n'
printf '  • Computer: Ctrl+Shift+R\n'
printf '  • Phone: delete the AMAN icon, reopen the link in Safari, add to Home Screen again.\n'
