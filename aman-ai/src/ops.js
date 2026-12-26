'use strict';
// Reliability & operations (Batch 4.1):
//  - backupNow / lastBackup / listBackups: consistent local DB snapshots, pruned to a rolling window
//  - selftest: one-tap end-to-end check of the core paths (db, encryption, detector, blocklist, DNS)
//  - health: a live status snapshot of every moving part, for the self-health watchdog
// Everything here stays on the machine; nothing leaves the home.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const db = require('./db');
const C = require('./crypto');

const BACKUP_DIR = process.env.AMAN_BACKUP_DIR || path.join(config.dataDir, 'backups');
const KEEP = Math.max(1, Number(process.env.AMAN_BACKUP_KEEP) || 14); // rolling days

function pad(n) { return String(n).padStart(2, '0'); }
function stamp(d = new Date()) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

// A consistent snapshot via SQLite's VACUUM INTO (safe while the DB is in use).
// Sensitive fields are already AES-256-GCM encrypted inside the DB; the snapshot inherits that.
function backupNow(reason = 'manual') {
  fs.mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const file = path.join(BACKUP_DIR, `aman-${stamp()}.db`);
  db.getDb().exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  try { fs.chmodSync(file, 0o600); } catch { /* best effort */ }
  const bytes = fs.statSync(file).size;
  prune();
  return { file, name: path.basename(file), bytes, at: Date.now(), reason };
}

function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs.readdirSync(BACKUP_DIR)
    .filter((f) => /^aman-\d{8}-\d{6}\.db$/.test(f))
    .map((f) => { const s = fs.statSync(path.join(BACKUP_DIR, f)); return { name: f, bytes: s.size, at: s.mtimeMs }; })
    .sort((a, b) => b.at - a.at);
}

function prune() {
  const old = listBackups().slice(KEEP);
  for (const b of old) { try { fs.unlinkSync(path.join(BACKUP_DIR, b.name)); } catch { /* ignore */ } }
  return old.length;
}

function lastBackup() { return listBackups()[0] || null; }

// A day old or more (or none) → stale. The watchdog and readiness surface this.
function backupStale() {
  const b = lastBackup();
  return !b || (Date.now() - b.at) > 25 * 3600000;
}

// ─── One-tap self-test: exercise each core path on live code, report pass/fail ───
// deps: { blocklist, dnsState, ollamaOk, whisper } injected by the server to avoid cycles.
function selftest(deps = {}) {
  const engine = require('./detector/engine');
  const checks = [];
  const add = (id, fn) => { try { const d = fn(); checks.push({ id, ok: true, detail: d || '' }); } catch (e) { checks.push({ id, ok: false, detail: String(e.message || e) }); } };

  add('db_rw', () => {
    db.run('CREATE TABLE IF NOT EXISTS _selftest (k TEXT PRIMARY KEY, v TEXT)');
    const token = C.randomToken(8);
    db.run('INSERT INTO _selftest (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', 'probe', token);
    const got = db.get('SELECT v FROM _selftest WHERE k = ?', 'probe')?.v;
    db.run('DROP TABLE _selftest');
    if (got !== token) throw new Error('read-back mismatch');
    return 'read/write ok';
  });
  add('encryption', () => {
    const key = C.loadMasterKey();
    const msg = 'أمان-' + C.randomToken(6);
    const sealed = C.seal(key, msg, 'selftest');
    const back = C.open(key, sealed, 'selftest');
    if (back !== msg) throw new Error('round-trip mismatch');
    try { C.open(key, sealed, 'wrong-aad'); throw new Error('tamper not detected'); } catch (e) { if (/mismatch|not detected/.test(e.message)) throw e; }
    return 'AES-256-GCM round-trip + tamper check ok';
  });
  add('detector', () => {
    const r = engine.analyzeText('لا تقول لأهلك، هذا سر بيني وبينك وطرش لي صورة', { age: 11, direction: 'in' });
    if (!['high', 'critical', 'medium'].includes(r.severity)) throw new Error('known grooming phrase not flagged');
    return `flags ${r.category} (${r.severity})`;
  });
  add('detector_benign', () => {
    const r = engine.analyzeText('خلصت واجب الرياضيات، نلعب بعدين؟', { age: 11, direction: 'in' });
    if (['high', 'critical', 'medium'].includes(r.severity)) throw new Error('benign phrase false-alerted');
    return 'benign stays quiet';
  });
  if (deps.blocklist) add('blocklist', () => {
    if (deps.blocklist.size < 1) throw new Error('blocklist empty');
    return `${deps.blocklist.size.toLocaleString()} domains loaded`;
  });
  add('dns', () => {
    if (deps.dnsState && !deps.dnsState.running) throw new Error('DNS filter not running');
    return deps.dnsState ? 'DNS filter running' : 'not checked';
  });
  add('backup', () => {
    if (backupStale()) throw new Error('no recent backup');
    return 'recent backup present';
  });

  const failed = checks.filter((c) => !c.ok).length;
  return { ok: failed === 0, passed: checks.length - failed, failed, checks, at: Date.now() };
}

// ─── Live health snapshot for the watchdog ───
function health(deps = {}) {
  const comp = [
    { id: 'dns', ok: !deps.dnsState || Boolean(deps.dnsState.running), core: true },
    { id: 'ai', ok: deps.ollamaOk !== false, core: false },
    { id: 'whisper', ok: deps.whisper !== false, core: false },
    { id: 'backup', ok: !backupStale(), core: false },
  ];
  const down = comp.filter((c) => c.core && !c.ok).map((c) => c.id);
  return { ok: down.length === 0, down, components: comp, at: Date.now() };
}

module.exports = { backupNow, listBackups, lastBackup, backupStale, prune, selftest, health, BACKUP_DIR, KEEP };
