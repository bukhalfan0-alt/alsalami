'use strict';
// Local speech-to-text: ffmpeg -> 16 kHz mono WAV -> local Whisper command (whisper.cpp or faster-whisper CLI).
// Audio is processed in a private temp dir and deleted immediately afterwards.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const config = require('./config');

const run = (cmd, args, timeout) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) return reject(new Error(`${path.basename(cmd)} failed: ${String(stderr || err.message).slice(0, 300)}`));
    resolve(String(stdout));
  });
});

function available() { return Boolean(config.whisper.cmd); }

// Split a configured command line into argv, honouring simple quotes. No shell is involved.
function splitArgs(s) {
  const out = []; let cur = ''; let q = null;
  for (const ch of s) {
    if (q) { if (ch === q) q = null; else cur += ch; } else if (ch === '"' || ch === "'") q = ch;
    else if (/\s/.test(ch)) { if (cur) { out.push(cur); cur = ''; } } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

async function transcribe(buffer) {
  if (!available()) {
    const e = new Error('Speech-to-text is not configured. Install whisper.cpp and set AMAN_WHISPER_CMD.');
    e.status = 503; throw e;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aman-audio-'));
  try {
    const input = path.join(dir, 'in.bin');
    const wav = path.join(dir, 'audio.wav');
    fs.writeFileSync(input, buffer, { mode: 0o600 });
    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-ar', '16000', '-ac', '1', '-t', '600', wav], 120000);
    const argv = splitArgs(config.whisper.cmd).map((a) => a.replace('{wav}', wav));
    const out = await run(argv[0], argv.slice(1), config.whisper.timeoutMs);
    return out.replace(/\[[\d:.\s>-]+\]/g, ' ').replace(/\s+/g, ' ').trim();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { transcribe, available, splitArgs };
