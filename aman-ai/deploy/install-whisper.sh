#!/usr/bin/env bash
# AMAN AI — install local speech-to-text (whisper.cpp) for voice analysis and Live listen.
#
#   bash ~/aman-ai/deploy/install-whisper.sh          # install (no sudo needed)
#   bash ~/aman-ai/deploy/install-whisper.sh --small  # smaller/faster model (weaker Arabic)
#
# Everything stays on this computer: audio is never sent anywhere.
# What it does:
#   1. Builds whisper.cpp in ~/whisper.cpp (uses system cmake, or a private copy in ~/.venvs/buildtools).
#   2. Downloads a Whisper model once (large-v3-turbo-q5_0, about 550 MB; --small: about 190 MB).
#   3. Tests it on a sample clip.
#   4. Sets AMAN_WHISPER_CMD in AMAN's env file (backup kept next to it) and restarts AMAN.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WDIR="${WHISPER_DIR:-$HOME/whisper.cpp}"
MODEL="large-v3-turbo-q5_0"
[ "${1:-}" = "--small" ] && MODEL="small-q5_1"
LANG_OPT="${AMAN_WHISPER_LANG:-ar}"
THREADS="$(( $(nproc) > 2 ? $(nproc) / 2 : 1 ))"; [ "$THREADS" -gt 12 ] && THREADS=12

say() { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m!! %s\033[0m\n' "$*" >&2; exit 1; }

for t in git gcc g++ make curl; do command -v "$t" >/dev/null || die "Missing '$t'. Install it first (e.g. sudo apt install build-essential git curl)."; done

say "1/4 whisper.cpp source"
if [ -d "$WDIR/.git" ]; then git -C "$WDIR" pull --ff-only -q || true
else git clone --depth 1 https://github.com/ggml-org/whisper.cpp "$WDIR"; fi

say "2/4 build (a few minutes)"
CMAKE="$(command -v cmake || true)"
if [ -z "$CMAKE" ]; then
  python3 -m venv "$HOME/.venvs/buildtools"
  "$HOME/.venvs/buildtools/bin/pip" install -q --upgrade cmake
  CMAKE="$HOME/.venvs/buildtools/bin/cmake"
fi
"$CMAKE" -S "$WDIR" -B "$WDIR/build" -DCMAKE_BUILD_TYPE=Release >/dev/null
"$CMAKE" --build "$WDIR/build" -j "$(nproc)" --config Release --target whisper-cli >/dev/null
CLI="$WDIR/build/bin/whisper-cli"
[ -x "$CLI" ] || die "Build finished but $CLI is missing."

say "3/4 model $MODEL"
MFILE="$WDIR/models/ggml-$MODEL.bin"
[ -s "$MFILE" ] || bash "$WDIR/models/download-ggml-model.sh" "$MODEL"
[ -s "$MFILE" ] || die "Model download failed."
if [ -f "$WDIR/samples/jfk.wav" ]; then
  OUT="$("$CLI" -m "$MFILE" -l en -nt -np -t "$THREADS" -f "$WDIR/samples/jfk.wav" 2>/dev/null || true)"
  echo "test: $OUT"
  echo "$OUT" | grep -qi "country" || die "Test transcription did not work."
fi

say "4/4 connect to AMAN"
ENV_FILE="$(systemctl --user cat aman-ai 2>/dev/null | sed -n 's/^EnvironmentFile=-\{0,1\}//p' | tail -1 | sed "s|%h|$HOME|")"
[ -n "$ENV_FILE" ] && [ -f "$ENV_FILE" ] || ENV_FILE="$APP_DIR/aman.env"
[ -f "$ENV_FILE" ] || die "Cannot find AMAN env file ($ENV_FILE)."
cp -a "$ENV_FILE" "$ENV_FILE.bak-$(date +%Y%m%d-%H%M%S)"
LINE="AMAN_WHISPER_CMD=$CLI -m $MFILE -l $LANG_OPT -nt -np -t $THREADS -f {wav}"
grep -v '^AMAN_WHISPER_CMD=' "$ENV_FILE" > "$ENV_FILE.tmp" || true
echo "$LINE" >> "$ENV_FILE.tmp"
chmod --reference="$ENV_FILE" "$ENV_FILE.tmp" 2>/dev/null || chmod 600 "$ENV_FILE.tmp"
mv "$ENV_FILE.tmp" "$ENV_FILE"
echo "set in $ENV_FILE:"; echo "  $LINE"

if systemctl --user is-enabled aman-ai >/dev/null 2>&1; then
  systemctl --user restart aman-ai && sleep 3
  systemctl --user is-active aman-ai >/dev/null && say "Done. AMAN restarted — open Analyse → Live listen." || die "AMAN did not restart; check: journalctl --user -u aman-ai -n 30"
else
  say "Done. Restart AMAN to use it."
fi
command -v ffmpeg >/dev/null || echo "Note: uploading audio FILES (mp3/m4a/ogg) also needs: sudo apt install ffmpeg   (Live listen works without it)"
