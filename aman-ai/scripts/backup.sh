#!/usr/bin/env bash
# AMAN AI backup: consistent SQLite snapshot + master key + config, as a tar archive.
# The archive contains the MASTER KEY: store it offline/encrypted (e.g. a USB drive in a safe).
# Optionally encrypt with a passphrase: AMAN_BACKUP_PASSPHRASE=... ./scripts/backup.sh
# Usage: ./scripts/backup.sh [data_dir] [backup_dir]
set -euo pipefail
DATA_DIR="${1:-${AMAN_DATA_DIR:-$(cd "$(dirname "$0")/.." && pwd)/data}}"
OUT_DIR="${2:-${AMAN_BACKUP_DIR:-$(cd "$(dirname "$0")/.." && pwd)/backups}}"
STAMP="$(date +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT_DIR"; chmod 700 "$OUT_DIR"

# Online, consistent copy using SQLite's VACUUM INTO (works while the server runs, WAL-safe)
node --disable-warning=ExperimentalWarning -e '
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(process.argv[1]);
db.exec("VACUUM INTO " + JSON.stringify(process.argv[2]).replace(/"/g, "\x27"));
' "$DATA_DIR/aman.db" "$WORK/aman.db"
cp "$DATA_DIR/master.key" "$WORK/master.key" 2>/dev/null || echo "note: master.key not in data dir (AMAN_MASTER_KEY env in use?)"
cp "$(dirname "$0")/../config/blocklist.txt" "$WORK/blocklist.txt"
ARCHIVE="$OUT_DIR/aman-backup-$STAMP.tar.gz"
tar -C "$WORK" -czf "$ARCHIVE" .
if [ -n "${AMAN_BACKUP_PASSPHRASE:-}" ]; then
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in "$ARCHIVE" -out "$ARCHIVE.enc" -pass env:AMAN_BACKUP_PASSPHRASE
  rm -f "$ARCHIVE"; ARCHIVE="$ARCHIVE.enc"
fi
chmod 600 "$ARCHIVE"
# keep the 14 most recent backups
ls -1t "$OUT_DIR"/aman-backup-* 2>/dev/null | tail -n +15 | xargs -r rm -f
echo "backup written: $ARCHIVE"
