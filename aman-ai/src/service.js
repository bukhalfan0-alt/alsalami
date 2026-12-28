'use strict';
const config = require('./config');
const db = require('./db');
const C = require('./crypto');
const engine = require('./detector/engine');
const ollama = require('./detector/ollama');
const notify = require('./notify');
const { CATEGORY_LABELS } = require('./blocklist');

const DAY = 86400000;
const UAE_OFFSET = 4 * 3600000; // Asia/Dubai, no DST
const dayKey = (ts = Date.now()) => new Date(ts + UAE_OFFSET).toISOString().slice(0, 10);
const dayStart = (key) => Date.parse(key + 'T00:00:00Z') - UAE_OFFSET;
const SEV_RANK = { none: 0, low: 1, medium: 2, high: 3, critical: 4 };

// ─── Families & keys ─────────────────────────────────────────────
const keyCache = new Map();
function familyKey(familyId) {
  if (keyCache.has(familyId)) return keyCache.get(familyId);
  const f = db.get('SELECT dek_wrapped FROM families WHERE id = ?', familyId);
  if (!f) throw new Error('family not found');
  const k = C.unwrapDek(f.dek_wrapped);
  keyCache.set(familyId, k);
  return k;
}
const enc = (familyId, v, aad) => (v === null || v === undefined ? null : C.seal(familyKey(familyId), typeof v === 'string' ? v : JSON.stringify(v), aad));
function dec(familyId, v, aad, json = false) {
  if (!v) return null;
  try { const s = C.open(familyKey(familyId), v, aad); return json ? JSON.parse(s) : s; }
  catch (e) {
    // A GCM auth-tag failure means the ciphertext was tampered with or corrupted — surface it
    // instead of silently returning a blank field (evidence integrity matters for this product).
    console.error(`[aman] decrypt/auth FAILED family=${familyId} field=${aad}: ${e.message}`);
    return null;
  }
}

function newFamilyCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += alphabet[require('node:crypto').randomInt(0, alphabet.length)];
  return s;
}

function createFamily(name) {
  let code;
  do { code = newFamilyCode(); } while (db.get('SELECT 1 FROM families WHERE family_code = ?', code));
  const r = db.run('INSERT INTO families (name, family_code, dek_wrapped, created_at) VALUES (?,?,?,?)', name, code, C.newWrappedDek(), Date.now());
  return { id: Number(r.lastInsertRowid), family_code: code };
}

function deleteFamily(familyId) {
  db.tx(() => {
    for (const t of ['alerts', 'dns_events', 'stats', 'reports', 'audit']) db.run(`DELETE FROM ${t} WHERE family_id = ?`, familyId);
    db.run('DELETE FROM signals WHERE child_id IN (SELECT id FROM users WHERE family_id = ?)', familyId);
    db.run('DELETE FROM families WHERE id = ?', familyId); // cascades users, devices, sessions, rules
  });
  keyCache.delete(familyId);
}

// Tamper-evident audit log: each entry is HMAC-chained (keyed by a secret derived from the master
// key, which never touches the DB) to the one before it IN THE SAME FAMILY, so any later edit or
// deletion of a row breaks that family's chain and is detectable, and deleting one family never
// breaks another's. Local only; proves integrity of evidence against anyone without the key file.
function auditRowHash(prev, row) {
  return C.auditHmac([prev || '', row.family_id ?? '', row.user_id ?? '', row.action, row.detail ?? '', row.ip ?? '', row.created_at].join('|'));
}
function audit(familyId, userId, action, detail, ip) {
  const det = detail ? String(detail).slice(0, 300) : null;
  const now = Date.now();
  const fid = familyId ?? null;
  // Atomic read-then-append so two writes can never fork the chain on the same prev.
  db.tx(() => {
    const last = db.get('SELECT hash FROM audit WHERE hash IS NOT NULL AND family_id IS ? ORDER BY id DESC LIMIT 1', fid);
    const prev = last?.hash || 'GENESIS';
    const row = { family_id: fid, user_id: userId ?? null, action, detail: det, ip: ip || null, created_at: now };
    const hash = auditRowHash(prev, row);
    const res = db.run('INSERT INTO audit (family_id, user_id, action, detail, ip, created_at, prev, hash) VALUES (?,?,?,?,?,?,?,?)', fid, row.user_id, action, det, ip || null, now, prev, hash);
    setAuditHead(fid, Number(res.lastInsertRowid), hash); // signed anchor: lets us detect deletion of the newest rows
  });
}
// A signed "head" per family records the id and hash of the latest row, so that deleting the most
// recent rows (which a plain chain walk can't see — it just ends early) is still detectable.
function headKey(fid) { return 'audit_head|' + (fid ?? 'null'); }
function setAuditHead(fid, lastId, lastHash) {
  const sig = C.auditHmac(['head', fid ?? '', lastId, lastHash].join('|'));
  db.run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", headKey(fid), [lastId, lastHash, sig].join('|'));
}
function readAuditHead(fid) {
  const row = db.get('SELECT value FROM settings WHERE key = ?', headKey(fid));
  if (!row) return null;
  const i = String(row.value).lastIndexOf('|');
  const body = String(row.value).slice(0, i), sig = String(row.value).slice(i + 1);
  const j = body.indexOf('|');
  const lastId = Number(body.slice(0, j)), lastHash = body.slice(j + 1);
  if (C.auditHmac(['head', fid ?? '', lastId, lastHash].join('|')) !== sig) return { forged: true };
  return { lastId, lastHash };
}
function verifyChainRows(rows) {
  // anchor to the earliest remaining row's stored prev, so legitimate retention-purge of old rows
  // does not read as tampering; any edit/deletion WITHIN the kept range still breaks the chain.
  let prev = rows[0]?.prev || 'GENESIS', checked = 0;
  for (const r of rows) {
    const expect = auditRowHash(prev, r);
    if (r.prev !== prev || r.hash !== expect) return { ok: false, checked, total: rows.length, broken_at: r.id, broken_time: r.created_at };
    prev = r.hash; checked++;
  }
  return { ok: true, checked, total: rows.length, since: rows[0]?.created_at || null };
}
// Compare a family's actual newest row against its signed head: catches deletion of trailing rows
// (and a forged/removed head) that a forward chain walk alone cannot see.
function verifyHead(fid, rows) {
  const head = readAuditHead(fid);
  if (!head) return { ok: true }; // no anchor yet (e.g. legacy rows before this version) — chain still checked
  if (head.forged) return { ok: false, reason: 'head_forged' };
  const last = rows[rows.length - 1];
  if (!last) return { ok: false, reason: 'all_rows_deleted' };
  if (Number(last.id) !== head.lastId || last.hash !== head.lastHash) return { ok: false, reason: 'tail_deleted', broken_at: head.lastId };
  return { ok: true };
}
// Verify one family's chain, or (familyId omitted) every family's chain independently.
function verifyAudit(familyId) {
  if (familyId !== undefined) {
    const rows = db.all('SELECT * FROM audit WHERE hash IS NOT NULL AND family_id IS ? ORDER BY id ASC', familyId ?? null);
    const c = verifyChainRows(rows); if (!c.ok) return c;
    const h = verifyHead(familyId ?? null, rows); if (!h.ok) return { ok: false, checked: c.checked, total: c.total, broken_at: h.broken_at, reason: h.reason };
    return c;
  }
  let total = 0, checked = 0, since = null;
  for (const { family_id } of db.all('SELECT DISTINCT family_id FROM audit WHERE hash IS NOT NULL')) {
    const rows = db.all('SELECT * FROM audit WHERE hash IS NOT NULL AND family_id IS ? ORDER BY id ASC', family_id);
    const r = verifyChainRows(rows);
    total += r.total; checked += r.checked;
    if (!r.ok) return { ok: false, checked, total, broken_at: r.broken_at, broken_time: r.broken_time };
    const h = verifyHead(family_id, rows);
    if (!h.ok) return { ok: false, checked, total, broken_at: h.broken_at, reason: h.reason };
    if (since === null || (r.since && r.since < since)) since = r.since;
  }
  return { ok: true, checked, total, since };
}
// One-time migration: re-link every existing audit row under the keyed per-family scheme, so the
// switch from the old unkeyed global hash does not read as "tampered". Idempotent via a flag.
function restampAuditChain() {
  if (db.get("SELECT 1 FROM settings WHERE key = 'audit_chain_v2'")) return;
  db.tx(() => {
    for (const { family_id } of db.all('SELECT DISTINCT family_id FROM audit')) {
      let prev = 'GENESIS', lastId = null, lastHash = null;
      for (const r of db.all('SELECT * FROM audit WHERE family_id IS ? ORDER BY id ASC', family_id)) {
        const hash = auditRowHash(prev, r);
        db.run('UPDATE audit SET prev = ?, hash = ? WHERE id = ?', prev, hash, r.id);
        prev = hash; lastId = Number(r.id); lastHash = hash;
      }
      if (lastId !== null) setAuditHead(family_id, lastId, lastHash); // anchor matches the re-stamped tail
    }
    db.run("INSERT INTO settings (key, value) VALUES ('audit_chain_v2', '1') ON CONFLICT(key) DO UPDATE SET value = '1'");
  });
}

function bumpStats(familyId, childId, field, n = 1, ts = Date.now()) {
  if (!['analyzed', 'flagged', 'dns_queries', 'dns_blocked'].includes(field)) throw new Error('bad field');
  db.run(`INSERT INTO stats (day, family_id, child_id, ${field}) VALUES (?,?,?,?)
          ON CONFLICT(day, family_id, child_id) DO UPDATE SET ${field} = ${field} + excluded.${field}`, dayKey(ts), familyId, childId || 0, n);
}

// ─── Alerts ──────────────────────────────────────────────────────
function childById(id) { return db.get("SELECT * FROM users WHERE id = ? AND role = 'child'", id); }

async function createAlert({ familyId, childId, source, platform, category, severity, score, reasons = [], excerpt = null, ai = null, location = null }) {
  const now = Date.now();
  const r = db.run(`INSERT INTO alerts (family_id, child_id, source, platform, category, severity, score, reasons, excerpt_enc, ai_enc, location_enc, created_at)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  familyId, childId ?? null, source, platform || null, category, severity, score, JSON.stringify(reasons),
  enc(familyId, excerpt, 'excerpt'), enc(familyId, ai, 'ai'), enc(familyId, location, 'location'), now);
  const id = Number(r.lastInsertRowid);
  const child = childId ? childById(childId) : null;
  const evt = { type: 'alert', id, child_id: childId, child_name: child?.name || null, category, severity, source, platform, score, created_at: now };
  notify.publish(familyId, evt);
  const cat = { ...CATEGORY_LABELS, ...engine.CATEGORIES }[category] || { ar: category, en: category };
  notify.pushExternal({
    title: `AMAN ${severity.toUpperCase()}: ${child?.name || ''} - ${cat.en}`,
    message: `${cat.ar} | ${cat.en} — ${child?.name || ''} (${platform || source}). افتح لوحة أمان للتفاصيل / Open AMAN for details.`,
    severity, tags: [severity === 'critical' ? 'rotating_light' : 'warning'],
  });
  return id;
}

function alertView(row, { forChild = false } = {}) {
  const base = {
    id: row.id, child_id: row.child_id, source: row.source, platform: row.platform, category: row.category,
    severity: row.severity, score: row.score, reasons: JSON.parse(row.reasons || '[]'), status: row.status, created_at: row.created_at,
  };
  if (forChild) return base; // children see that a warning exists, never parent notes
  return {
    ...base,
    excerpt: dec(row.family_id, row.excerpt_enc, 'excerpt', true),
    ai: dec(row.family_id, row.ai_enc, 'ai', true),
    location: dec(row.family_id, row.location_enc, 'location', true),
    note: dec(row.family_id, row.note_enc, 'note'),
    updated_at: row.updated_at,
    acked_at: row.acked_at || null,
    escalated_at: row.escalated_at || null,
    feedback: row.feedback || null,
    // Parent-facing guidance (idea 7): how to talk to the child about this kind of event.
    parent_guide: ['sos', 'talk', 'child_report'].includes(row.source) ? null : require('./coach').parentGuideFor(row.category),
    audio: (() => { const a = db.get('SELECT bytes, seconds FROM alert_audio WHERE alert_id = ?', row.id); return a ? { seconds: a.seconds } : null; })(),
  };
}

// ─── Parent feedback (true / false positive) → local learning ────
function recordFeedback(familyId, alertId, verdict) {
  const a = db.get('SELECT * FROM alerts WHERE id = ? AND family_id = ?', alertId, familyId);
  if (!a) return false;
  db.run('UPDATE alerts SET feedback = ?, feedback_at = ? WHERE id = ?', verdict, Date.now(), alertId);
  const ruleIds = (JSON.parse(a.reasons || '[]').map((r) => r.id).filter((id) => id && !['llm', 'escalation'].includes(id)));
  db.run('DELETE FROM feedback WHERE alert_id = ?', alertId);
  const ids = ruleIds.length ? ruleIds : [null];
  for (const rid of ids) db.run('INSERT INTO feedback (family_id, alert_id, category, rule_id, verdict, created_at) VALUES (?,?,?,?,?,?)', familyId, alertId, a.category, rid, verdict, Date.now());
  mutedCache.delete(familyId);
  return true;
}
// Rules a family has marked a false positive >= 3 times and never a true positive (last 120 days).
const mutedCache = new Map();
function mutedRules(familyId) {
  const c = mutedCache.get(familyId);
  if (c && Date.now() - c.t < 300000) return c.set;
  const since = Date.now() - 120 * DAY;
  const rows = db.all(`SELECT rule_id, SUM(verdict='fp') fp, SUM(verdict='tp') tp FROM feedback
                       WHERE family_id = ? AND rule_id IS NOT NULL AND created_at > ? GROUP BY rule_id`, familyId, since);
  const set = new Set(rows.filter((r) => r.fp >= 3 && r.tp === 0).map((r) => r.rule_id));
  mutedCache.set(familyId, { set, t: Date.now() });
  return set;
}

// ─── Message analysis pipeline ───────────────────────────────────
let domainChecker = () => null;
function setDomainChecker(fn) { domainChecker = fn; }

/**
 * Analyse a batch of messages for one child. Only risky messages are stored (encrypted);
 * everything else is analysed in memory and discarded — only counted.
 * messages: [{ sender, text, direction: 'in'|'out', ts }]
 */
async function processMessages({ familyId, child, platform, source = 'chat', messages, useLlm = true }) {
  const ctx = { age: child.age, sensitivity: child.sensitivity, domainCheck: domainChecker, mute: mutedRules(familyId) };
  const t = engine.thresholdsFor(ctx);
  const results = [];
  const alerts = [];
  const history = [];
  for (const m of messages.slice(0, 200)) {
    const text = String(m.text || '').slice(0, 4000);
    if (!text.trim()) continue;
    const direction = m.direction === 'out' ? 'out' : 'in';
    const rule = engine.analyzeText(text, { ...ctx, direction });
    let combined = { score: rule.score, category: rule.category, llm: null };
    const wantLlm = useLlm && (config.ollama.mode === 'all' || (config.ollama.mode === 'flagged' && rule.score >= 0.25));
    if (wantLlm) {
      const llm = await ollama.classify(text, history.slice(-3));
      combined = ollama.combine(rule, llm);
    }
    // Conversation-level grooming escalation, tracked per sender without storing text
    let escalation = null;
    if (direction === 'in' && rule.stages.length) {
      const peer = C.sha256(`${child.id}|${platform || ''}|${m.sender || ''}`).slice(0, 32);
      const now = Date.now();
      for (const st of rule.stages) db.run('INSERT INTO signals (child_id, peer_hash, rule_id, category, ts) VALUES (?,?,?,?,?)', child.id, peer, st, 'grooming', now);
      const rows = db.all('SELECT DISTINCT rule_id FROM signals WHERE child_id = ? AND peer_hash = ? AND ts > ?', child.id, peer, now - 7 * DAY);
      escalation = engine.groomingEscalation(rows.map((r) => r.rule_id));
      if (escalation && escalation.score > combined.score) combined = { ...combined, score: escalation.score, category: 'grooming' };
    }
    const severity = engine.severityOf(combined.score, t);
    bumpStats(familyId, child.id, 'analyzed');
    const res = { score: combined.score, category: combined.category, severity, matches: rule.matches, escalation, llm: combined.llm };
    results.push(res);
    if (SEV_RANK[severity] >= SEV_RANK.medium) {
      bumpStats(familyId, child.id, 'flagged');
      const reasons = rule.matches.map((x) => ({ id: x.id, ar: x.d_ar, en: x.d_en }));
      if (escalation) reasons.push({ id: 'escalation', ar: `نمط استدراج متدرّج من نفس الشخص (${escalation.stages.length} مراحل)`, en: `Progressive grooming pattern from the same sender (${escalation.stages.length} stages)`, stages: escalation.stages });
      if (combined.llm) reasons.push({ id: 'llm', ar: combined.llm.explanation_ar, en: combined.llm.explanation_en });
      const excerpt = { context: history.slice(-2), message: { sender: m.sender || null, direction, text }, platform };
      const id = await createAlert({ familyId, childId: child.id, source, platform, category: combined.category || 'harmful', severity, score: combined.score, reasons, excerpt, ai: combined.llm });
      alerts.push(id);
      // repeat-offender fingerprint: remember the sender account and any links in incoming risky messages
      if (direction === 'in') {
        if (m.sender) recordOffender(familyId, { kind: 'account', ident: `${platform || ''}|${m.sender}`.toLowerCase(), label: m.sender, platform, category: combined.category, severity, childId: child.id, alertId: id });
        for (const host of engine.extractDomains(text)) recordOffender(familyId, { kind: 'link', ident: host, label: host, platform, category: combined.category, severity, childId: child.id, alertId: id });
      }
    }
    history.push(`${m.sender || (direction === 'out' ? 'child' : 'other')}: ${text.slice(0, 300)}`);
  }
  return { analyzed: results.length, alerts, results };
}

// ─── Repeat-offender fingerprint (ideas 2 + 7) ─────────────────────
function recordOffender(familyId, { kind, ident, label, platform, category, severity, childId, alertId }) {
  if (!ident) return;
  const h = C.sha256(`${kind}|${ident}`).slice(0, 40);
  db.run('INSERT INTO offenders (family_id, kind, ident_hash, label_enc, platform, category, severity, child_id, alert_id, ts) VALUES (?,?,?,?,?,?,?,?,?,?)',
    familyId, kind, h, enc(familyId, String(label).slice(0, 80), 'offender'), platform || null, category || null, severity || null, childId || null, alertId || null, Date.now());
}
// Cluster by fingerprint: how many children, how many alerts, worst severity, platforms, time span.
// A fingerprint touching >= 2 children is a recruitment / shared-threat signal.
function offenders(familyId, { days = 90, min = 2 } = {}) {
  const since = Date.now() - days * DAY;
  const groups = db.all(`SELECT kind, ident_hash,
      COUNT(*) hits, COUNT(DISTINCT child_id) kids, MIN(ts) first_ts, MAX(ts) last_ts,
      MAX(alert_id) last_alert,
      GROUP_CONCAT(DISTINCT platform) platforms,
      GROUP_CONCAT(DISTINCT category) categories
    FROM offenders WHERE family_id = ? AND ts > ? GROUP BY kind, ident_hash
    HAVING hits >= ? ORDER BY kids DESC, hits DESC LIMIT 100`, familyId, since, min);
  const rank = { critical: 4, high: 3, medium: 2, low: 1, none: 0 };
  return groups.map((g) => {
    const rows = db.all('SELECT severity, label_enc, child_id, ts FROM offenders WHERE family_id = ? AND ident_hash = ?', familyId, g.ident_hash);
    let worst = 'low';
    for (const r of rows) if ((rank[r.severity] || 0) > (rank[worst] || 0)) worst = r.severity;
    const label = dec(familyId, rows[0]?.label_enc, 'offender') || '—';
    const kids = [...new Set(rows.map((r) => r.child_id).filter(Boolean))].map((cid) => childById(cid)?.name).filter(Boolean);
    // contact trend: hits per week over the last 8 weeks (oldest → newest) — shows whether contact is escalating
    const WEEK = 7 * DAY; const now = Date.now();
    const trend = Array(8).fill(0);
    for (const r of rows) { const wk = Math.floor((now - r.ts) / WEEK); if (wk >= 0 && wk < 8) trend[7 - wk]++; }
    const rising = trend[7] > 0 && trend[7] >= Math.max(1, ...trend.slice(0, 7));
    return {
      fingerprint: g.ident_hash.slice(0, 12), kind: g.kind, label,
      hits: g.hits, children: g.kids, child_names: kids, worst_severity: worst,
      platforms: (g.platforms || '').split(',').filter(Boolean),
      categories: (g.categories || '').split(',').filter(Boolean),
      first_ts: g.first_ts, last_ts: g.last_ts, last_alert: g.last_alert,
      cross_child: g.kids >= 2, trend, rising,
    };
  });
}

// ─── SOS ──────────────────────────────────────────────────────────
async function sos({ familyId, child, message, location }) {
  const reasons = [{ id: 'sos', ar: 'الطفل ضغط زر الاستغاثة', en: 'The child pressed the SOS button' }];
  const id = await createAlert({
    familyId, childId: child.id, source: 'sos', platform: null, category: 'sos', severity: 'critical', score: 1, reasons,
    excerpt: message ? { message: { sender: child.name, direction: 'out', text: String(message).slice(0, 1000) } } : null,
    location: location && Number.isFinite(+location.lat) ? { lat: +location.lat, lng: +location.lng, accuracy: +location.accuracy || null } : null,
  });
  return id;
}

// ─── DNS events ──────────────────────────────────────────────────
const dnsAlertDebounce = new Map();
const dnsEventDedupe = new Map();
function deviceByIp(ip) {
  const clean = String(ip || '').replace(/^::ffff:/, '');
  return db.get('SELECT d.*, u.name AS child_name FROM devices d JOIN users u ON u.id = d.child_id WHERE d.ip = ? ORDER BY d.last_seen DESC LIMIT 1', clean);
}
function defaultFamilyId() { return db.get('SELECT id FROM families ORDER BY id LIMIT 1')?.id || null; }

async function recordDnsBlock({ domain, category, clientIp, alertCategories }) {
  const dev = deviceByIp(clientIp);
  const familyId = dev?.family_id || defaultFamilyId();
  if (!familyId) return;
  const childId = dev?.child_id || null;
  bumpStats(familyId, childId, 'dns_blocked');
  // Apps retry lookups constantly: log the same client+domain at most once a minute.
  const evKey = `${clientIp}|${domain}`;
  const lastEv = dnsEventDedupe.get(evKey) || 0;
  if (Date.now() - lastEv < 60000) return;
  dnsEventDedupe.set(evKey, Date.now());
  if (dnsEventDedupe.size > 50000) dnsEventDedupe.clear();
  db.run('INSERT INTO dns_events (family_id, child_id, client_ip, domain, category, created_at) VALUES (?,?,?,?,?,?)', familyId, childId, String(clientIp).replace(/^::ffff:/, ''), domain, category, Date.now());
  notify.publish(familyId, { type: 'dns', domain, category, child_id: childId, created_at: Date.now() });
  if (alertCategories.has(category)) {
    const key = `${familyId}|${childId}|${domain}`;
    if (Date.now() - (dnsAlertDebounce.get(key) || 0) > 3600000) {
      dnsAlertDebounce.set(key, Date.now());
      const lbl = CATEGORY_LABELS[category] || { ar: category, en: category };
      const sev = ['adult', 'extremism', 'selfharm'].includes(category) ? 'high' : 'medium';
      await createAlert({ familyId, childId, source: 'dns', platform: 'network', category: 'network', severity: sev, score: sev === 'high' ? 0.75 : 0.55,
        reasons: [{ id: 'dns_' + category, ar: `محاولة فتح موقع محظور: ${lbl.ar}`, en: `Attempt to open a blocked site: ${lbl.en}` }],
        excerpt: { domain, category } });
    }
  }
}

// ─── Reports ─────────────────────────────────────────────────────
function buildReport(familyId, period, startKey) {
  const start = dayStart(startKey);
  const days = period === 'weekly' ? 7 : 1;
  const end = start + days * DAY;
  const endKey = dayKey(end - 1);
  const children = db.all("SELECT id, name, age, avatar FROM users WHERE family_id = ? AND role = 'child' ORDER BY id", familyId);
  const perChild = children.map((c) => {
    const alerts = db.all('SELECT category, severity, source, status FROM alerts WHERE family_id = ? AND child_id = ? AND created_at >= ? AND created_at < ?', familyId, c.id, start, end);
    const st = db.get('SELECT COALESCE(SUM(analyzed),0) a, COALESCE(SUM(flagged),0) f, COALESCE(SUM(dns_blocked),0) b FROM stats WHERE family_id = ? AND child_id = ? AND day >= ? AND day <= ?', familyId, c.id, startKey, endKey);
    const byCat = {}; const bySev = { low: 0, medium: 0, high: 0, critical: 0 };
    for (const a of alerts) { byCat[a.category] = (byCat[a.category] || 0) + 1; bySev[a.severity] = (bySev[a.severity] || 0) + 1; }
    const dns = db.all('SELECT category, COUNT(*) n FROM dns_events WHERE family_id = ? AND child_id = ? AND created_at >= ? AND created_at < ? GROUP BY category', familyId, c.id, start, end);
    const level = bySev.critical ? 'critical' : bySev.high ? 'high' : bySev.medium ? 'medium' : alerts.length ? 'low' : 'none';
    return {
      child: c, analyzed: st.a, flagged: st.f, dns_blocked: st.b, alerts: alerts.length, open: alerts.filter((a) => a.status !== 'resolved').length,
      by_category: byCat, by_severity: bySev, sos: byCat.sos || 0, dns_by_category: Object.fromEntries(dns.map((d) => [d.category, d.n])), level,
      recommendations: recommendations(byCat, c.age),
    };
  });
  const unassigned = db.get('SELECT COUNT(*) n FROM dns_events WHERE family_id = ? AND child_id IS NULL AND created_at >= ? AND created_at < ?', familyId, start, end).n;
  const daily = [];
  for (let i = 0; i < days; i++) {
    const k = dayKey(start + i * DAY);
    const s = db.get('SELECT COALESCE(SUM(analyzed),0) a, COALESCE(SUM(flagged),0) f, COALESCE(SUM(dns_blocked),0) b FROM stats WHERE family_id = ? AND day = ?', familyId, k);
    const al = db.get('SELECT COUNT(*) n FROM alerts WHERE family_id = ? AND created_at >= ? AND created_at < ?', familyId, start + i * DAY, start + (i + 1) * DAY).n;
    daily.push({ day: k, analyzed: s.a, flagged: s.f, dns_blocked: s.b, alerts: al });
  }
  return { period, start: startKey, end: endKey, generated_at: Date.now(), children: perChild, unassigned_dns_blocks: unassigned, daily, narrative: reportNarrative(perChild, unassigned, period) };
}

// Plain-language summary of the week, in a parent's everyday words — built locally from the numbers,
// no external AI. Deterministic templates so the message is honest about what the data shows.
const CAT_WORD = {
  grooming: ['محاولة استدراج', 'grooming attempts'], sextortion: ['ابتزاز', 'sextortion'], bullying: ['تنمّر', 'bullying'],
  harassment: ['تحرّش', 'harassment'], scam: ['احتيال', 'scams'], threat: ['تهديد', 'threats'], selfharm: ['ضيق نفسي', 'distress'],
  adult: ['محتوى للكبار', 'adult content'], extremism: ['محتوى متطرّف', 'extremist content'], drugs: ['محتوى مخدرات', 'drug content'],
  violence: ['عنف', 'violence'], harmful: ['محتوى ضار', 'harmful content'], talk: ['طلب تحدّث', 'a request to talk'],
};
function reportNarrative(perChild, unassigned, period) {
  const span = period === 'weekly' ? ['هذا الأسبوع', 'this week'] : ['اليوم', 'today'];
  const totalAlerts = perChild.reduce((s, c) => s + c.alerts, 0);
  const totalBlocks = perChild.reduce((s, c) => s + c.dns_blocked, 0) + unassigned;
  const sos = perChild.reduce((s, c) => s + c.sos, 0);
  const worst = perChild.reduce((w, c) => (SEV_RANK[c.level] > SEV_RANK[w] ? c.level : w), 'none');
  const busiest = perChild.slice().sort((a, b) => b.alerts - a.alerts)[0];
  const ar = []; const en = [];
  if (!totalAlerts && !sos) {
    ar.push(`${span[0]} كان هادئاً ولله الحمد — ما ظهر أي تنبيه يستدعي انتباهك.`);
    en.push(`${span[1].replace(/^t/, 'T')} was calm — nothing came up that needed your attention.`);
  } else {
    ar.push(`${span[0]} راجع أمان المحادثات والمواقع، وظهر ${totalAlerts} تنبيه${totalAlerts > 2 ? 'اً' : ''}.`);
    en.push(`${span[1].replace(/^t/, 'T')} AMAN reviewed chats and sites and raised ${totalAlerts} alert${totalAlerts === 1 ? '' : 's'}.`);
    if (busiest && busiest.alerts) {
      const topCat = Object.entries(busiest.by_category).sort((a, b) => b[1] - a[1])[0];
      const w = topCat && CAT_WORD[topCat[0]];
      ar.push(`أكثرها كان عند ${busiest.child.name}${w ? `، وغالبها عن ${w[0]}` : ''}.`);
      en.push(`Most were about ${busiest.child.name}${w ? `, mainly ${w[1]}` : ''}.`);
    }
    if (worst === 'critical' || worst === 'high') {
      ar.push('بعضها مهم ويستاهل تتكلم مع ابنك عنه بهدوء — افتح التنبيه وتلقى خطوات تساعدك.');
      en.push('Some are serious and worth a calm talk with your child — open the alert for steps that help.');
    } else {
      ar.push('كلها مستواها منخفض أو متوسط، تكفي متابعة بسيطة.');
      en.push('All were low or medium — a light touch is enough.');
    }
  }
  if (sos) { ar.push(`⚠ طفلك ضغط زر الاستغاثة ${sos} مرة — تأكد أنك تابعتها.`); en.push(`⚠ Your child pressed SOS ${sos} time(s) — make sure you followed up.`); }
  if (totalBlocks) { ar.push(`وحجبت الحماية ${totalBlocks} محاولة دخول لمواقع غير مناسبة في الخلفية.`); en.push(`Protection also blocked ${totalBlocks} attempts to reach unsuitable sites in the background.`); }
  return { ar: ar.join(' '), en: en.join(' ') };
}

const ADVICE = {
  grooming: { ar: 'تحدث مع طفلك بهدوء عن الغرباء الذين يطلبون السرية أو الانتقال لتطبيق آخر، وراجع قائمة أصدقائه في اللعبة.', en: 'Calmly talk about strangers who ask for secrecy or to move apps; review their in-game friends list.' },
  sextortion: { ar: 'لا تدفع أي مبلغ، احتفظ بالأدلة، وأبلغ الجهات المختصة فوراً. طمئن طفلك أنه ليس مخطئاً.', en: "Don't pay, keep evidence and report to authorities immediately. Reassure your child it is not their fault." },
  harassment: { ar: 'احظر الحساب وأبلغ المنصة، وناقش مع طفلك حدود الخصوصية الجسدية.', en: 'Block and report the account; discuss body-privacy boundaries.' },
  bullying: { ar: 'استمع لطفلك دون لوم، وثّق الرسائل، وتواصل مع المدرسة أو مشرفي الخادم.', en: 'Listen without blame, document messages, contact the school or server moderators.' },
  scam: { ar: 'ذكّر طفلك بعدم مشاركة كلمات المرور أو الرموز، وفعّل التحقق بخطوتين.', en: 'Remind your child never to share passwords/codes; enable 2-step verification.' },
  threat: { ar: 'قيّم جدية التهديد، واحتفظ بالأدلة، وتواصل مع الشرطة عند ذكر أماكن حقيقية.', en: 'Assess seriousness, keep evidence, contact police if real places are mentioned.' },
  selfharm: { ar: 'تحدث مع طفلك اليوم بلطف واطلب دعماً متخصصاً. في الخطر الفوري اتصل بـ 999.', en: 'Talk gently with your child today and seek professional support. In immediate danger call 999.' },
  harmful: { ar: 'ناقش مخاطر المحتوى مع طفلك وراجع إعدادات المحتوى في الأجهزة.', en: 'Discuss the content risks and review device content settings.' },
  network: { ar: 'تمت محاولة فتح مواقع محظورة؛ راجع الموضوع مع طفلك بأسلوب مناسب لعمره.', en: 'Blocked sites were attempted; discuss with your child in an age-appropriate way.' },
  privacy: { ar: 'علّم طفلك عدم مشاركة رقم الهاتف أو العنوان أو المدرسة مع أشخاص عبر الإنترنت.', en: 'Teach your child not to share phone, address or school online.' },
  sos: { ar: 'استخدم طفلك زر الاستغاثة؛ تابع معه مباشرة.', en: 'Your child used SOS; follow up directly.' },
};
function recommendations(byCat) {
  return Object.keys(byCat).filter((k) => ADVICE[k]).map((k) => ({ category: k, ...ADVICE[k] }));
}

function storeReport(familyId, period, startKey) {
  const data = buildReport(familyId, period, startKey);
  db.run(`INSERT INTO reports (family_id, period, period_start, data_enc, created_at) VALUES (?,?,?,?,?)
          ON CONFLICT(family_id, period, period_start) DO UPDATE SET data_enc = excluded.data_enc, created_at = excluded.created_at`,
  familyId, period, startKey, enc(familyId, data, 'report'), Date.now());
  return data;
}

/** Called hourly: daily report for yesterday, weekly report (Mon–Sun) every Monday; data retention purge. */
async function scheduledJobs(now = Date.now()) {
  try { require('./controls').prune(90); } catch (e) { console.error('[aman] usage prune', e); }
  const yesterday = dayKey(now - DAY);
  const families = db.all('SELECT id FROM families');
  for (const { id } of families) {
    if (!db.get("SELECT 1 FROM reports WHERE family_id = ? AND period = 'daily' AND period_start = ?", id, yesterday)) {
      const r = storeReport(id, 'daily', yesterday);
      notify.publish(id, { type: 'report', period: 'daily', start: yesterday });
      const total = r.children.reduce((a, c) => a + c.alerts, 0);
      notify.pushExternal({ title: 'AMAN - التقرير اليومي / Daily report', message: `${yesterday}: ${total} تنبيه / alerts`, severity: 'low', tags: ['memo'] });
    }
    const d = new Date(now + UAE_OFFSET);
    if (d.getUTCDay() === 1) {
      const weekStart = dayKey(now - 7 * DAY);
      if (!db.get("SELECT 1 FROM reports WHERE family_id = ? AND period = 'weekly' AND period_start = ?", id, weekStart)) {
        storeReport(id, 'weekly', weekStart);
        notify.publish(id, { type: 'report', period: 'weekly', start: weekStart });
      }
    }
  }
  // Behaviour-change watch (idea 6): once a day, flag a child whose own pattern shifted sharply.
  // One alert per child per day; deduped by a stable excerpt kind + day key.
  try {
    const family = require('./family');
    for (const { id: fid } of db.all('SELECT id FROM families')) {
      for (const k of db.all("SELECT id FROM users WHERE family_id = ? AND role = 'child'", fid)) {
        const sh = family.behaviorShift(fid, k.id, now);
        if (!sh.strong) continue;
        const dk = dayKey(now);
        if (db.get("SELECT 1 FROM alerts WHERE child_id = ? AND source = 'pattern' AND created_at > ?", k.id, now - 20 * 3600000)) continue;
        await createAlert({ familyId: fid, childId: k.id, source: 'pattern', platform: 'family', category: 'harmful', severity: 'low', score: 0.4,
          reasons: sh.changes.map((c) => ({ id: c.id, ar: c.ar, en: c.en })),
          excerpt: { kind: 'behavior_shift', day: dk, changes: sh.changes } });
      }
    }
  } catch (e) { console.error('[aman] behavior watch', e.message); }
  // Daily local DB snapshot (Batch 4.1), pruned to a rolling window. Best-effort: a backup
  // failure must never stop reports or retention from running.
  try { if (require('./ops').backupStale()) require('./ops').backupNow('daily'); } catch (e) { console.error('[aman] backup', e.message); }
  purgeOld(now);
}

function purgeOld(now = Date.now()) {
  const cutoff = now - config.retentionDays * DAY;
  db.run('DELETE FROM alert_audio WHERE created_at < ?', cutoff);
  // Keep metadata for statistics; destroy the encrypted content.
  const r1 = db.run('UPDATE alerts SET excerpt_enc = NULL, ai_enc = NULL, location_enc = NULL WHERE created_at < ? AND excerpt_enc IS NOT NULL', cutoff);
  const r2 = db.run('DELETE FROM dns_events WHERE created_at < ?', cutoff);
  const r3 = db.run('DELETE FROM signals WHERE ts < ?', now - 14 * DAY);
  db.run('DELETE FROM offenders WHERE ts < ?', cutoff);
  db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now()); // always real clock
  db.run('DELETE FROM consents WHERE expires_at IS NOT NULL AND expires_at < ?', Date.now() - DAY); // expired portal consents
  db.run('DELETE FROM audit WHERE created_at < ?', now - 365 * DAY);
  return { alerts: Number(r1.changes), dns: Number(r2.changes), signals: Number(r3.changes) };
}

/**
 * Tamper / offline watch: a device paired by a parent that stops using the home network for
 * longer than the configured period raises one alert (protection removed, bypassed, device off or away).
 */
function touchDevice(dev, now = Date.now()) {
  if (!dev || now - (dev.last_seen || 0) < 60000) return;
  db.run('UPDATE devices SET last_seen = ?, offline_alerted = 0 WHERE id = ?', now, dev.id);
  if (dev.watch && dev.offline_alerted) notify.publish(dev.family_id, { type: 'device_online', device: dev.name, child_name: dev.child_name, created_at: now });
}
async function checkOfflineDevices(now = Date.now(), hours = 24) {
  const cutoff = now - hours * 3600000;
  const rows = db.all('SELECT d.*, u.name AS child_name FROM devices d JOIN users u ON u.id = d.child_id WHERE d.watch = 1 AND d.offline_alerted = 0 AND COALESCE(d.last_seen, d.created_at) < ?', cutoff);
  for (const d of rows) {
    db.run('UPDATE devices SET offline_alerted = 1 WHERE id = ?', d.id);
    await createAlert({
      familyId: d.family_id, childId: d.child_id, source: 'device', platform: d.kind, category: 'tamper', severity: 'high', score: 0.75,
      reasons: [{ id: 'offline', ar: `الجهاز "${d.name}" لم يستخدم شبكة البيت منذ أكثر من ${hours} ساعة: ربما حُذفت الحماية أو تم تجاوزها (VPN/بيانات الجوال)، أو الجهاز مطفأ أو خارج البيت.`, en: `Device "${d.name}" has not used the home network for over ${hours} h: protection may have been removed or bypassed (VPN/mobile data), or the device is off or away.` }],
      excerpt: { device: d.name, kind: d.kind, ip: d.ip, last_seen: d.last_seen || d.created_at },
    });
  }
  return rows.length;
}

/**
 * Escalation: a serious alert (high/critical) still unacknowledged after `minutes`
 * is re-notified (every parent, incl. a second parent) once. Human review stays in control.
 */
async function checkEscalations(now = Date.now(), minutes = 30) {
  const cutoff = now - minutes * 60000;
  const rows = db.all("SELECT * FROM alerts WHERE status = 'new' AND escalated_at IS NULL AND severity IN ('high','critical') AND created_at < ?", cutoff);
  for (const a of rows) {
    db.run('UPDATE alerts SET escalated_at = ? WHERE id = ?', now, a.id);
    const child = a.child_id ? childById(a.child_id) : null;
    const cat = { ...CATEGORY_LABELS, ...engine.CATEGORIES }[a.category] || { ar: a.category, en: a.category };
    notify.publish(a.family_id, { type: 'escalation', id: a.id, child_id: a.child_id, child_name: child?.name || null, category: a.category, severity: a.severity, created_at: a.created_at, minutes });
    await notify.pushExternal({
      title: `AMAN ⏫ ${a.severity.toUpperCase()}: ${child?.name || ''} - ${cat.en}`,
      message: `تنبيه لم تتم مراجعته منذ ${minutes} دقيقة — ${cat.ar} (${child?.name || ''}). / Alert unacknowledged for ${minutes} min. افتح أمان / Open AMAN.`,
      severity: a.severity, tags: ['bangbang'],
    });
  }
  return rows.length;
}

module.exports = {
  touchDevice, checkOfflineDevices, checkEscalations, recordFeedback, mutedRules, _bustMuted: (fid) => mutedCache.delete(fid),
  verifyAudit, restampAuditChain, offenders,
  dayKey, dayStart, familyKey, enc, dec, createFamily, deleteFamily, audit, bumpStats, createAlert, alertView,
  processMessages, setDomainChecker, sos, recordDnsBlock, buildReport, storeReport, scheduledJobs, purgeOld, childById, deviceByIp, SEV_RANK,
};
