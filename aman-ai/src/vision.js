'use strict';
// Optional on-device models, same pattern as Whisper: a configured local command, no cloud.
//  - image classifier (NSFW/violence) for "check before you send" and the browser image shield
//  - deepfake / synthetic-voice detector for audio clips
// When no command is configured the feature is simply OFF and says so; nothing is faked.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const config = require('./config');

const run = (cmd, args, timeout) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) return reject(new Error(`${path.basename(cmd)} failed: ${String(stderr || err.message).slice(0, 200)}`));
    resolve(String(stdout));
  });
});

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

function parseScore(out, keys) {
  try {
    const j = JSON.parse(String(out).trim().split(/\r?\n/).pop());
    for (const k of keys) if (Number.isFinite(+j[k])) return { score: Math.max(0, Math.min(1, +j[k])), label: j.label || null, raw: j };
  } catch { /* fall through */ }
  const m = String(out).match(/0?\.\d+|\d+(?:\.\d+)?/);
  return { score: m ? Math.max(0, Math.min(1, +m[0])) : null, label: null, raw: null };
}

const imageAvailable = () => Boolean(config.nsfw.cmd);
const deepfakeAvailable = () => Boolean(config.deepfake.cmd);

// Classify an image buffer. Returns { score 0..1, label, unsafe } or throws 503 when not configured.
async function classifyImage(buffer, ext = 'jpg') {
  if (!imageAvailable()) { const e = new Error('Image analysis is not configured. Set AMAN_NSFW_CMD to a local classifier.'); e.status = 503; throw e; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aman-img-'));
  try {
    const img = path.join(dir, 'in.' + (/^[a-z0-9]{1,5}$/i.test(ext) ? ext : 'jpg'));
    fs.writeFileSync(img, buffer, { mode: 0o600 });
    const argv = splitArgs(config.nsfw.cmd).map((a) => a.replace('{img}', img));
    const out = await run(argv[0], argv.slice(1), config.nsfw.timeoutMs);
    const r = parseScore(out, ['nsfw', 'porn', 'unsafe', 'score']);
    return { score: r.score, label: r.label, unsafe: r.score != null && r.score >= 0.7 };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Detect synthetic / cloned voice in a 16 kHz mono WAV. Returns { score 0..1, synthetic } or null when off.
async function detectDeepfake(wavPath) {
  if (!deepfakeAvailable()) return null;
  try {
    const argv = splitArgs(config.deepfake.cmd).map((a) => a.replace('{wav}', wavPath));
    const out = await run(argv[0], argv.slice(1), config.deepfake.timeoutMs);
    const r = parseScore(out, ['synthetic', 'fake', 'deepfake', 'score']);
    return r.score == null ? null : { score: r.score, synthetic: r.score >= 0.6 };
  } catch { return null; } // a detector failure must never block the main audio pipeline
}

module.exports = { imageAvailable, deepfakeAvailable, classifyImage, detectDeepfake, _splitArgs: splitArgs, _parseScore: parseScore };
