'use strict';
// SQLite storage (Node's built-in node:sqlite - no native modules to compile).
// Sensitive text columns end in _enc and are AES-256-GCM sealed with the family key.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS families (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  family_code TEXT NOT NULL UNIQUE,
  dek_wrapped TEXT NOT NULL,
  settings TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('parent','child')),
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  username TEXT,
  secret_hash TEXT NOT NULL,
  age INTEGER,
  avatar TEXT DEFAULT '🙂',
  lang TEXT DEFAULT 'ar',
  sensitivity TEXT DEFAULT 'balanced',
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (family_id, username)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  ip TEXT
);
CREATE TABLE IF NOT EXISTS passkeys (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id INTEGER NOT NULL,
  cred_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  rp_id TEXT NOT NULL,
  label TEXT,
  created_at INTEGER NOT NULL,
  last_used INTEGER
);
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  ip TEXT,
  created_at INTEGER NOT NULL,
  last_seen INTEGER
);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  platform TEXT,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  score REAL NOT NULL,
  reasons TEXT NOT NULL DEFAULT '[]',
  excerpt_enc TEXT,
  ai_enc TEXT,
  location_enc TEXT,
  note_enc TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_alerts_family ON alerts(family_id, created_at);
CREATE INDEX IF NOT EXISTS idx_alerts_child ON alerts(child_id, created_at);
CREATE TABLE IF NOT EXISTS signals (
  child_id INTEGER NOT NULL,
  peer_hash TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  category TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_signals ON signals(child_id, peer_hash, ts);
CREATE TABLE IF NOT EXISTS stats (
  day TEXT NOT NULL,
  family_id INTEGER NOT NULL,
  child_id INTEGER NOT NULL DEFAULT 0,
  analyzed INTEGER NOT NULL DEFAULT 0,
  flagged INTEGER NOT NULL DEFAULT 0,
  dns_queries INTEGER NOT NULL DEFAULT 0,
  dns_blocked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, family_id, child_id)
);
CREATE TABLE IF NOT EXISTS bonus (
  id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, minutes INTEGER NOT NULL,
  reason TEXT, by_user INTEGER, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bonus_child ON bonus(child_id, day);
CREATE TABLE IF NOT EXISTS time_requests (
  id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, minutes INTEGER NOT NULL,
  note TEXT, status TEXT NOT NULL, created_at INTEGER NOT NULL, decided_at INTEGER
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id INTEGER, ip TEXT, kind TEXT NOT NULL, detail TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_family ON activity(family_id, created_at);
CREATE TABLE IF NOT EXISTS infra_domains (ip TEXT NOT NULL, domain TEXT NOT NULL, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, PRIMARY KEY (ip, domain));
CREATE TABLE IF NOT EXISTS outages (id INTEGER PRIMARY KEY, started_at INTEGER NOT NULL, ended_at INTEGER);
CREATE TABLE IF NOT EXISTS child_apps (who TEXT NOT NULL, app TEXT NOT NULL, first_seen INTEGER NOT NULL, PRIMARY KEY (who, app));
-- parent feedback on alerts (true/false positive) — local learning to cut false alarms; no chat text
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  alert_id INTEGER, category TEXT, rule_id TEXT, verdict TEXT NOT NULL CHECK (verdict IN ('tp','fp')), created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback ON feedback(family_id, rule_id, verdict);
-- audio evidence: the clip around speech that raised an alert (guard mode), sealed with the family key
CREATE TABLE IF NOT EXISTS alert_audio (
  alert_id INTEGER PRIMARY KEY REFERENCES alerts(id) ON DELETE CASCADE,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  audio_enc TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  seconds REAL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dns_events (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL,
  child_id INTEGER,
  client_ip TEXT,
  domain TEXT NOT NULL,
  category TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dns_family ON dns_events(family_id, created_at);
CREATE TABLE IF NOT EXISTS dns_rules (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('block','allow')),
  created_at INTEGER NOT NULL,
  UNIQUE (family_id, domain)
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  period_start TEXT NOT NULL,
  data_enc TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (family_id, period, period_start)
);
CREATE TABLE IF NOT EXISTS consents (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  ip TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'consent' CHECK (kind IN ('consent','exempt','parent')),
  name TEXT,
  role TEXT,
  child_id INTEGER,
  user_agent TEXT,
  policy_version TEXT,
  accepted_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_consents_ip ON consents(ip, revoked_at, expires_at);
-- Devices seen on the home network by the DNS filter (address only; no browsing history)
CREATE TABLE IF NOT EXISTS lan_clients (
  ip TEXT PRIMARY KEY,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  queries INTEGER NOT NULL DEFAULT 0,
  name TEXT,
  child_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);
-- Approximate minutes online per device and app per day (from DNS activity; no site history)
CREATE TABLE IF NOT EXISTS usage (
  ip TEXT NOT NULL,
  day TEXT NOT NULL,
  app TEXT NOT NULL DEFAULT '',
  minutes INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip, day, app)
);
-- One-time device pairing codes issued by a parent (consent on behalf of a minor)
CREATE TABLE IF NOT EXISTS pairing_codes (
  id INTEGER PRIMARY KEY,
  family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  removal_pw_enc TEXT,
  created_by INTEGER,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  used_ip TEXT
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY,
  family_id INTEGER,
  user_id INTEGER,
  action TEXT NOT NULL,
  detail TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
`;

let db = null;
function getDb() {
  if (db) return db;
  fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  const file = process.env.AMAN_DB_FILE || path.join(config.dataDir, 'aman.db');
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  db.exec(SCHEMA);
  // additive migrations for databases created by older versions
  const cols = new Set(db.prepare('PRAGMA table_info(devices)').all().map((c) => c.name));
  if (!cols.has('watch')) db.exec('ALTER TABLE devices ADD COLUMN watch INTEGER NOT NULL DEFAULT 0');
  const lcols = new Set(db.prepare('PRAGMA table_info(lan_clients)').all().map((c) => c.name));
  if (!lcols.has('name')) db.exec('ALTER TABLE lan_clients ADD COLUMN name TEXT');
  if (!lcols.has('child_id')) db.exec('ALTER TABLE lan_clients ADD COLUMN child_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
  if (!lcols.has('hostname')) db.exec('ALTER TABLE lan_clients ADD COLUMN hostname TEXT');
  if (!lcols.has('mac')) db.exec('ALTER TABLE lan_clients ADD COLUMN mac TEXT');
  if (!lcols.has('room')) db.exec('ALTER TABLE lan_clients ADD COLUMN room TEXT');
  if (!lcols.has('vendor')) db.exec('ALTER TABLE lan_clients ADD COLUMN vendor TEXT');
  if (!lcols.has('fw_checked')) db.exec('ALTER TABLE lan_clients ADD COLUMN fw_checked INTEGER');
  for (const [col, ty] of [['grp', 'TEXT'], ['infra_kind', 'TEXT'], ['ports', 'TEXT'], ['probed_at', 'INTEGER'], ['arp_seen', 'INTEGER'], ['offline_alerted', 'INTEGER']]) {
    if (!lcols.has(col)) db.exec(`ALTER TABLE lan_clients ADD COLUMN ${col} ${ty}`);
  }
  if (!cols.has('offline_alerted')) db.exec('ALTER TABLE devices ADD COLUMN offline_alerted INTEGER NOT NULL DEFAULT 0');
  const acols = new Set(db.prepare('PRAGMA table_info(alerts)').all().map((c) => c.name));
  for (const [col, ty] of [['acked_at', 'INTEGER'], ['escalated_at', 'INTEGER'], ['feedback', 'TEXT'], ['feedback_at', 'INTEGER']]) {
    if (!acols.has(col)) db.exec(`ALTER TABLE alerts ADD COLUMN ${col} ${ty}`);
  }
  // 3.1: tamper-evident audit chain — each row carries its own hash and the previous row's hash
  const aucols = new Set(db.prepare('PRAGMA table_info(audit)').all().map((c) => c.name));
  if (!aucols.has('hash')) db.exec('ALTER TABLE audit ADD COLUMN hash TEXT');
  if (!aucols.has('prev')) db.exec('ALTER TABLE audit ADD COLUMN prev TEXT');
  // 3.1: repeat-offender fingerprint — the same account/link seen across children or over time
  db.exec(`CREATE TABLE IF NOT EXISTS offenders (
    id INTEGER PRIMARY KEY,
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,                 -- 'account' | 'link'
    ident_hash TEXT NOT NULL,           -- sha256(platform|sender) or sha256(domain)
    label_enc TEXT,                     -- encrypted display (sender handle / domain)
    platform TEXT, category TEXT, severity TEXT,
    child_id INTEGER, alert_id INTEGER,
    ts INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_offenders ON offenders(family_id, ident_hash, ts);`);
  // 3.5: demo-mode flag so a seeded presentation dataset can be removed cleanly, touching nothing real
  for (const [tbl, col] of [['users', 'demo'], ['alerts', 'demo'], ['lan_clients', 'demo'], ['offenders', 'demo']]) {
    const cols = new Set(db.prepare(`PRAGMA table_info(${tbl})`).all().map((c) => c.name));
    if (!cols.has(col)) db.exec(`ALTER TABLE ${tbl} ADD COLUMN ${col} INTEGER DEFAULT 0`);
  }
  // v1.2: consents.kind gained 'parent' — SQLite cannot alter a CHECK, so rebuild the table once
  const csql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'consents'").get()?.sql || '';
  // A prior run may have crashed after the RENAME, leaving consents_old behind (and, because the
  // SCHEMA block at the top recreated an empty consents, the 'parent' check above would now pass).
  // Recover that stranded data before deciding whether to rebuild.
  const hasOld = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='consents_old'").get();
  if (!csql.includes("'parent'") || hasOld) {
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      db.exec('BEGIN');
      if (!hasOld) db.exec('ALTER TABLE consents RENAME TO consents_old');
      db.exec('DROP TABLE IF EXISTS consents');
      db.exec(SCHEMA.match(/CREATE TABLE IF NOT EXISTS consents \([\s\S]*?\n\);/)[0]);
      const cols = db.prepare('PRAGMA table_info(consents)').all().map((c) => c.name)
        .filter((c) => db.prepare('PRAGMA table_info(consents_old)').all().some((o) => o.name === c));
      db.exec(`INSERT INTO consents (${cols.join(',')}) SELECT ${cols.join(',')} FROM consents_old`);
      db.exec('DROP TABLE consents_old');
      db.exec('CREATE INDEX IF NOT EXISTS idx_consents_ip ON consents(ip, revoked_at, expires_at)');
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* no tx open */ }
      db.exec('PRAGMA foreign_keys = ON');
      throw e;
    }
    db.exec('PRAGMA foreign_keys = ON');
  }
  try { fs.chmodSync(file, 0o600); } catch { /* ignore */ }
  return db;
}

const q = (sql) => getDb().prepare(sql);
const all = (sql, ...p) => q(sql).all(...p);
const get = (sql, ...p) => q(sql).get(...p);
const run = (sql, ...p) => q(sql).run(...p);
function tx(fn) {
  const d = getDb();
  d.exec('BEGIN');
  try { const r = fn(); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; }
}

module.exports = { getDb, all, get, run, tx };
