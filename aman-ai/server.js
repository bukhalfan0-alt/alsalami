'use strict';
// AMAN AI – أمان : home pilot server. Zero external dependencies (Node.js >= 22).
// © 2025 محمد خلفان السلامي (Mohamed Khalfan Al Salami). جميع الحقوق محفوظة / All rights reserved.
// Proprietary & confidential. See LICENSE.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./src/config');
const db = require('./src/db');
const C = require('./src/crypto');
const S = require('./src/service');
const engine = require('./src/detector/engine');
const ollama = require('./src/detector/ollama');
const notify = require('./src/notify');
const audio = require('./src/audio');
const vision = require('./src/vision');
const demo = require('./src/demo');
const ops = require('./src/ops');
let lastOllamaOk = null; // cached by the health watchdog / selftest route
const integrations = require('./src/integrations');
const { Blocklist, decide, CATEGORY_LABELS, ALERT_CATEGORIES } = require('./src/blocklist');
const { startDnsServer } = require('./src/dns');
const portal = require('./src/portal');
const coach = require('./src/coach');
const crypto = require('node:crypto');

const VERSION = '4.17.0';
const MAX_JSON = 1024 * 1024;
const MAX_AUDIO = 25 * 1024 * 1024;

// ─── helpers ──────────────────────────────────────────────────────
class HttpError extends Error { constructor(status, code, msg) { super(msg || code); this.status = status; this.code = code; } }
const bad = (code, msg) => new HttpError(400, code, msg);

function clientIp(req) {
  // When behind a trusted reverse proxy (nginx / Tailscale Serve), that proxy APPENDS the real
  // client address to X-Forwarded-For, so the real client is the LAST value. Taking [0] would let
  // an attacker spoof the IP (and so bypass per-IP rate limits and forge audit/alert source IPs).
  if (config.trustProxy && req.headers['x-forwarded-for']) {
    const parts = String(req.headers['x-forwarded-for']).split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1].replace(/^::ffff:/, '');
  }
  return String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}
// Is this request already on HTTPS? (direct TLS, or a trusted proxy reporting https). Used to set
// the Secure cookie flag automatically so a forgotten AMAN_SECURE_COOKIES can't leak the session.
function reqIsHttps(req) {
  if (config.trustProxy && req.headers['x-forwarded-proto']) return String(req.headers['x-forwarded-proto']).split(',')[0].trim().toLowerCase() === 'https';
  return !!req.socket.encrypted;
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(self), microphone=(self), camera=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const payload = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Cache-Control': 'no-store',
    'Content-Type': isBuf || typeof body === 'string' ? (headers['Content-Type'] || 'text/plain; charset=utf-8') : 'application/json; charset=utf-8',
    ...headers,
  });
  res.end(payload);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  if (!String(req.headers['content-type'] || '').includes('application/json')) throw new HttpError(415, 'json_required');
  const buf = await readBody(req, MAX_JSON);
  try { return buf.length ? JSON.parse(buf.toString('utf8')) : {}; } catch { throw bad('invalid_json'); }
}

// ─── rate limiting (fixed window, in memory) ──────────────────────
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.reset) { b = { n: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.n++;
  if (b.n > max) throw new HttpError(429, 'rate_limited', 'Too many requests');
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k); }, 60000).unref();

// ─── sessions ─────────────────────────────────────────────────────
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function createSession(res, user, ip, req) {
  const token = C.randomToken(32);
  const hours = config.sessionHours[user.role];
  db.run('INSERT INTO sessions (token_hash, user_id, expires_at, created_at, ip) VALUES (?,?,?,?,?)', C.sha256(token), user.id, Date.now() + hours * 3600000, Date.now(), ip);
  const secure = config.secureCookies || (req && reqIsHttps(req));
  res.setHeader('Set-Cookie', `aman_sid=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${hours * 3600}${secure ? '; Secure' : ''}`);
}
function sessionUser(req) {
  const tok = parseCookies(req).aman_sid;
  if (!tok || tok.length > 100) return null;
  const row = db.get(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`, C.sha256(tok));
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}
function deviceFromBearer(req) {
  const h = String(req.headers.authorization || '');
  const m = h.match(/^Bearer ([A-Za-z0-9_-]{20,100})$/);
  if (!m) return null;
  return db.get('SELECT d.*, u.age, u.sensitivity, u.name AS child_name FROM devices d JOIN users u ON u.id = d.child_id WHERE d.token_hash = ?', C.sha256(m[1]));
}

const publicUser = (u) => ({ id: u.id, role: u.role, name: u.name, email: u.email || undefined, username: u.username || undefined, age: u.age ?? undefined, avatar: u.avatar, lang: u.lang, sensitivity: u.role === 'child' ? u.sensitivity : undefined, family_id: u.family_id });

// ─── validation ───────────────────────────────────────────────────
const str = (v, field, { min = 1, max = 200 } = {}) => {
  if (typeof v !== 'string') throw bad('invalid_' + field);
  const s = v.trim();
  if (s.length < min || s.length > max) throw bad('invalid_' + field);
  return s;
};
const intIn = (v, field, min, max) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad('invalid_' + field);
  return n;
};
const oneOf = (v, field, list) => { if (!list.includes(v)) throw bad('invalid_' + field); return v; };
const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);
const lan = require('./src/lan');
const apps = require('./src/apps');
const games = require('./src/games');
const webauthn = require('./src/webauthn');
const controls = require('./src/controls');
const ages = require('./src/agegroups');
const fam = require('./src/family');
const ng = require('./src/netguard');
const PLATFORMS = ['roblox', 'minecraft', 'fortnite', 'discord', 'pubg', 'browser', 'other', 'manual', 'audio', 'child_report'];

function childOfFamily(familyId, childId) {
  const c = db.get("SELECT * FROM users WHERE id = ? AND family_id = ? AND role = 'child'", Number(childId), familyId);
  if (!c) throw new HttpError(404, 'child_not_found');
  return c;
}

// ─── DNS state ────────────────────────────────────────────────────
const blocklist = new Blocklist();
const dnsState = { running: false, error: null, port: config.dns.port, started_at: null, queries: 0, blocked: 0, portal: 0 };
const familyRulesCache = new Map();
function familyRules(familyId) {
  if (!familyId) return null;
  if (!familyRulesCache.has(familyId)) {
    familyRulesCache.set(familyId, new Map(db.all('SELECT domain, action FROM dns_rules WHERE family_id = ?', familyId).map((r) => [r.domain, r.action])));
  }
  return familyRulesCache.get(familyId);
}
S.setDomainChecker((host) => blocklist.lookup(host));

// ─── route table ──────────────────────────────────────────────────
const routes = [];
const route = (method, pattern, opts, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, auth: opts.auth, handler });
};

// Public
route('GET', '/api/health', {}, () => ({ ok: true, name: 'AMAN AI', version: VERSION }));
route('GET', '/api/setup/status', {}, () => ({ needsSetup: !db.get('SELECT 1 FROM users LIMIT 1') }));
route('GET', '/api/meta', {}, () => ({
  version: VERSION, categories: engine.CATEGORIES, stages: engine.STAGES, dns_categories: CATEGORY_LABELS, helplines: config.helplines, platforms: PLATFORMS,
}));

route('POST', '/api/setup', {}, async (req, res, ctx) => {
  rateLimit('setup:' + ctx.ip, 5, 600000);
  const b = await readJson(req);
  if (db.get('SELECT 1 FROM users LIMIT 1')) throw new HttpError(409, 'already_setup');
  const familyName = str(b.family_name, 'family_name', { max: 80 });
  const name = str(b.name, 'name', { max: 80 });
  const email = str(b.email, 'email', { max: 254 }).toLowerCase();
  if (!validEmail(email)) throw bad('invalid_email');
  const password = str(b.password, 'password', { min: 10, max: 200 });
  const fam = S.createFamily(familyName);
  const r = db.run("INSERT INTO users (family_id, role, name, email, secret_hash, lang, created_at) VALUES (?,?,?,?,?,?,?)", fam.id, 'parent', name, email, C.hashSecret(password), b.lang === 'en' ? 'en' : 'ar', Date.now());
  const user = db.get('SELECT * FROM users WHERE id = ?', r.lastInsertRowid);
  S.audit(fam.id, user.id, 'setup', familyName, ctx.ip);
  createSession(res, user, ctx.ip, req);
  return { user: publicUser(user), family_code: fam.family_code };
});

function checkLock(user) {
  if (user && user.locked_until > Date.now()) throw new HttpError(423, 'locked', 'Account temporarily locked');
}
// Security alerts: repeated wrong passwords / pairing codes from one address (possible break-in attempt)
const failWindow = new Map();
function noteFailure(kind, ctx, familyId) {
  const now = Date.now(); const key = kind + '|' + ctx.ip;
  const w = (failWindow.get(key) || []).filter((t) => now - t < 15 * 60000); w.push(now); failWindow.set(key, w);
  if (failWindow.size > 10000) failWindow.clear();
  if (w.length % 5 !== 0) return;
  const fid = familyId || db.get('SELECT id FROM families ORDER BY id LIMIT 1')?.id;
  if (!fid) return;
  const outside = !lan.isPrivate(ctx.ip);
  S.createAlert({
    familyId: fid, childId: null, source: 'device', platform: 'security', category: 'security', severity: outside ? 'critical' : 'high', score: outside ? 0.9 : 0.75,
    reasons: [{ id: 'bruteforce', ar: `${w.length} محاولات ${kind === 'login' ? 'دخول بكلمة سر خاطئة' : 'بكود ربط خاطئ'} خلال 15 دقيقة من العنوان ${ctx.ip}${outside ? ' (من خارج البيت!)' : ''}.`, en: `${w.length} failed ${kind === 'login' ? 'logins' : 'pairing codes'} in 15 minutes from ${ctx.ip}${outside ? ' (from outside the home!)' : ''}.` }],
    excerpt: { device: ctx.ip, kind, ip: ctx.ip, last_seen: now },
  }).catch((e) => console.error('[aman] security alert', e));
}
function loginFailed(user, ctx, action) {
  noteFailure('login', ctx, user?.family_id);
  if (user) {
    const fails = user.failed_logins + 1;
    db.run('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', fails >= 5 ? 0 : fails, fails >= 5 ? Date.now() + 15 * 60000 : 0, user.id);
    S.audit(user.family_id, user.id, action + '_failed', null, ctx.ip);
  }
  throw new HttpError(401, 'invalid_credentials');
}

route('POST', '/api/login/parent', {}, async (req, res, ctx) => {
  rateLimit('login:' + ctx.ip, config.loginRatePerMin, 60000);
  const b = await readJson(req);
  const email = String(b.email || '').trim().toLowerCase();
  const user = db.get("SELECT * FROM users WHERE email = ? AND role = 'parent'", email);
  const ok = C.verifySecret(String(b.password || ''), user ? user.secret_hash : C.DUMMY_HASH);
  // Check credentials BEFORE revealing a lock: a wrong/unknown login always gets a generic 401,
  // so an attacker can't tell real accounts apart by probing for the 423 "locked" response.
  if (!user || !ok) loginFailed(user, ctx, 'login');
  checkLock(user);
  db.run('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?', user.id);
  S.audit(user.family_id, user.id, 'login', null, ctx.ip);
  createSession(res, user, ctx.ip, req);
  return { user: publicUser(user) };
});

route('POST', '/api/login/child', {}, async (req, res, ctx) => {
  rateLimit('login:' + ctx.ip, config.loginRatePerMin, 60000);
  const b = await readJson(req);
  const fam = db.get('SELECT id FROM families WHERE family_code = ?', String(b.family_code || '').trim().toUpperCase());
  const user = fam ? db.get("SELECT * FROM users WHERE family_id = ? AND username = ? AND role = 'child'", fam.id, String(b.username || '').trim().toLowerCase()) : null;
  const ok = C.verifySecret(String(b.pin || ''), user ? user.secret_hash : C.DUMMY_HASH);
  if (!user || !ok) loginFailed(user, ctx, 'child_login');
  checkLock(user);
  db.run('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?', user.id);
  S.audit(user.family_id, user.id, 'child_login', null, ctx.ip);
  createSession(res, user, ctx.ip, req);
  return { user: publicUser(user) };
});

route('POST', '/api/logout', { auth: 'any' }, (req, res, ctx) => {
  const tok = parseCookies(req).aman_sid;
  if (tok) db.run('DELETE FROM sessions WHERE token_hash = ?', C.sha256(tok));
  res.setHeader('Set-Cookie', 'aman_sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
  S.audit(ctx.user.family_id, ctx.user.id, 'logout', null, ctx.ip);
  return { ok: true };
});

route('GET', '/api/me', { auth: 'any' }, (req, res, ctx) => {
  const fam = db.get('SELECT name, family_code FROM families WHERE id = ?', ctx.user.family_id);
  return { user: publicUser(ctx.user), family: { name: fam.name, family_code: ctx.user.role === 'parent' ? fam.family_code : undefined } };
});
route('PATCH', '/api/me', { auth: 'any' }, async (req, res, ctx) => {
  const b = await readJson(req);
  if (b.lang) db.run('UPDATE users SET lang = ? WHERE id = ?', oneOf(b.lang, 'lang', ['ar', 'en', 'ur', 'hi']), ctx.user.id);
  if (b.new_password !== undefined) {
    if (ctx.user.role !== 'parent') throw new HttpError(403, 'forbidden');
    if (!C.verifySecret(String(b.current_password || ''), ctx.user.secret_hash)) throw new HttpError(401, 'invalid_credentials');
    db.run('UPDATE users SET secret_hash = ? WHERE id = ?', C.hashSecret(str(b.new_password, 'password', { min: 10 })), ctx.user.id);
    db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', ctx.user.id, C.sha256(parseCookies(req).aman_sid));
    S.audit(ctx.user.family_id, ctx.user.id, 'password_changed', null, ctx.ip);
  }
  return { ok: true };
});

// ─── Parent: children ─────────────────────────────────────────────
const childView = (c) => ({ id: c.id, name: c.name, username: c.username, age: c.age, avatar: c.avatar, sensitivity: c.sensitivity, created_at: c.created_at });
route('GET', '/api/children', { auth: 'parent' }, (req, res, ctx) => db.all("SELECT * FROM users WHERE family_id = ? AND role = 'child' ORDER BY id", ctx.user.family_id).map(childView));

route('POST', '/api/children', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const name = str(b.name, 'name', { max: 60 });
  const username = str(b.username, 'username', { min: 2, max: 30 }).toLowerCase();
  if (!/^[a-z0-9_.-]+$/.test(username)) throw bad('invalid_username');
  const pin = String(b.pin || '');
  if (!/^\d{6,8}$/.test(pin)) throw bad('invalid_pin'); // new PINs: 6-8 digits (existing 4-digit PINs still log in)
  const age = intIn(b.age, 'age', 3, 17);
  const sensitivity = oneOf(b.sensitivity || 'balanced', 'sensitivity', ['low', 'balanced', 'high']);
  const avatar = typeof b.avatar === 'string' && b.avatar.length <= 8 ? b.avatar : '🙂';
  if (db.get('SELECT 1 FROM users WHERE family_id = ? AND username = ?', ctx.user.family_id, username)) throw new HttpError(409, 'username_taken');
  const r = db.run("INSERT INTO users (family_id, role, name, username, secret_hash, age, avatar, sensitivity, lang, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ctx.user.family_id, 'child', name, username, C.hashSecret(pin), age, avatar, sensitivity, b.lang === 'en' ? 'en' : 'ar', Date.now());
  S.audit(ctx.user.family_id, ctx.user.id, 'child_created', name, ctx.ip);
  return childView(db.get('SELECT * FROM users WHERE id = ?', r.lastInsertRowid));
});

route('PATCH', '/api/children/:id', { auth: 'parent' }, async (req, res, ctx) => {
  const c = childOfFamily(ctx.user.family_id, ctx.params.id);
  const b = await readJson(req);
  if (b.name !== undefined) db.run('UPDATE users SET name = ? WHERE id = ?', str(b.name, 'name', { max: 60 }), c.id);
  if (b.age !== undefined) db.run('UPDATE users SET age = ? WHERE id = ?', intIn(b.age, 'age', 3, 17), c.id);
  if (b.sensitivity !== undefined) db.run('UPDATE users SET sensitivity = ? WHERE id = ?', oneOf(b.sensitivity, 'sensitivity', ['low', 'balanced', 'high']), c.id);
  if (b.avatar !== undefined && typeof b.avatar === 'string' && b.avatar.length <= 8) db.run('UPDATE users SET avatar = ? WHERE id = ?', b.avatar, c.id);
  if (b.pin !== undefined) {
    if (!/^\d{6,8}$/.test(String(b.pin))) throw bad('invalid_pin'); // 6-8 digits on change
    db.run('UPDATE users SET secret_hash = ?, failed_logins = 0, locked_until = 0 WHERE id = ?', C.hashSecret(String(b.pin)), c.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', c.id);
  }
  S.audit(ctx.user.family_id, ctx.user.id, 'child_updated', c.name, ctx.ip);
  return childView(db.get('SELECT * FROM users WHERE id = ?', c.id));
});

route('DELETE', '/api/children/:id', { auth: 'parent' }, (req, res, ctx) => {
  const c = childOfFamily(ctx.user.family_id, ctx.params.id);
  db.tx(() => {
    db.run('DELETE FROM alerts WHERE child_id = ?', c.id);
    db.run('DELETE FROM signals WHERE child_id = ?', c.id);
    db.run('DELETE FROM dns_events WHERE child_id = ?', c.id);
    db.run('DELETE FROM stats WHERE child_id = ? AND family_id = ?', c.id, ctx.user.family_id);
    db.run('DELETE FROM users WHERE id = ?', c.id);
  });
  S.audit(ctx.user.family_id, ctx.user.id, 'child_deleted', c.name, ctx.ip);
  return { ok: true };
});

route('POST', '/api/parents', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const email = str(b.email, 'email', { max: 254 }).toLowerCase();
  if (!validEmail(email)) throw bad('invalid_email');
  if (db.get('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, 'email_taken');
  const r = db.run("INSERT INTO users (family_id, role, name, email, secret_hash, created_at) VALUES (?,?,?,?,?,?)", ctx.user.family_id, 'parent', str(b.name, 'name', { max: 80 }), email, C.hashSecret(str(b.password, 'password', { min: 10 })), Date.now());
  S.audit(ctx.user.family_id, ctx.user.id, 'parent_added', email, ctx.ip);
  return { id: Number(r.lastInsertRowid) };
});
route('GET', '/api/parents', { auth: 'parent' }, (req, res, ctx) => db.all("SELECT id, name, email, created_at FROM users WHERE family_id = ? AND role = 'parent'", ctx.user.family_id));

// ─── Parent: alerts & dashboard ───────────────────────────────────
route('GET', '/api/alerts', { auth: 'parent' }, (req, res, ctx) => {
  const u = ctx.url.searchParams;
  const where = ['family_id = ?']; const params = [ctx.user.family_id];
  if (u.get('child')) { where.push('child_id = ?'); params.push(Number(u.get('child'))); }
  if (u.get('status')) { where.push('status = ?'); params.push(oneOf(u.get('status'), 'status', ['new', 'ack', 'resolved'])); }
  if (u.get('severity')) { where.push('severity = ?'); params.push(oneOf(u.get('severity'), 'severity', ['low', 'medium', 'high', 'critical'])); }
  if (u.get('category')) { where.push('category = ?'); params.push(String(u.get('category')).slice(0, 30)); }
  const limit = Math.min(500, Math.max(1, Number(u.get('limit')) || 100));
  return db.all(`SELECT * FROM alerts WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ${limit}`, ...params).map((r) => S.alertView(r));
});

route('PATCH', '/api/alerts/:id', { auth: 'parent' }, async (req, res, ctx) => {
  const a = db.get('SELECT * FROM alerts WHERE id = ? AND family_id = ?', Number(ctx.params.id), ctx.user.family_id);
  if (!a) throw new HttpError(404, 'not_found');
  const b = await readJson(req);
  if (b.status) {
    const st = oneOf(b.status, 'status', ['new', 'ack', 'resolved']);
    db.run('UPDATE alerts SET status = ?, updated_at = ? WHERE id = ?', st, Date.now(), a.id);
    if (st !== 'new' && !a.acked_at) db.run('UPDATE alerts SET acked_at = ? WHERE id = ?', Date.now(), a.id); // response-time metric
  }
  if (b.note !== undefined) db.run('UPDATE alerts SET note_enc = ?, updated_at = ? WHERE id = ?', S.enc(a.family_id, String(b.note).slice(0, 2000), 'note'), Date.now(), a.id);
  if (b.feedback !== undefined) { S.recordFeedback(a.family_id, a.id, oneOf(b.feedback, 'feedback', ['tp', 'fp'])); S.audit(ctx.user.family_id, ctx.user.id, 'alert_feedback_' + b.feedback, String(a.id), ctx.ip); }
  if (b.status && a.source === 'sos' && a.child_id) {
    notify.publish(a.family_id, { type: 'sos_ack', alert_id: a.id, status: b.status, by: ctx.user.name }, { parentsOnly: false, childId: a.child_id });
  }
  S.audit(ctx.user.family_id, ctx.user.id, 'alert_' + (b.status || b.feedback || 'note'), String(a.id), ctx.ip);
  return S.alertView(db.get('SELECT * FROM alerts WHERE id = ?', a.id));
});

// Single alert + case reference, for the official incident report (idea 1)
route('GET', '/api/alerts/:id/report', { auth: 'parent' }, (req, res, ctx) => {
  const a = db.get('SELECT * FROM alerts WHERE id = ? AND family_id = ?', Number(ctx.params.id), ctx.user.family_id);
  if (!a) throw new HttpError(404, 'not_found');
  const fam = db.get('SELECT name, family_code FROM families WHERE id = ?', ctx.user.family_id);
  const caseRef = `AMAN-${fam.family_code}-${String(a.id).padStart(5, '0')}`;
  S.audit(ctx.user.family_id, ctx.user.id, 'alert_report', String(a.id), ctx.ip);
  // official submission package: case reference, region (coarse), and a log-integrity stamp for chain of custody
  const integ = S.verifyAudit();
  return {
    alert: S.alertView(a), case_ref: caseRef, family: fam.name, region: portal.settings().region || null,
    generated_at: Date.now(), by: ctx.user.name, app: 'AMAN AI', version: VERSION,
    log_integrity: { verified: integ.ok, entries: integ.checked },
    notice_ar: 'هذا تقرير حادثة محلي معدّ للرفع للجهة المختصة. لم يُرسل تلقائياً لأي جهة خارجية.',
    notice_en: 'A locally-prepared incident report for submission to the competent authority. It was not sent to any external party automatically.',
  };
});

route('GET', '/api/dashboard', { auth: 'parent' }, async (req, res, ctx) => {
  const fid = ctx.user.family_id;
  const since = Date.now() - 7 * 86400000;
  const children = db.all("SELECT * FROM users WHERE family_id = ? AND role = 'child' ORDER BY id", fid).map((c) => {
    const open = db.get("SELECT COUNT(*) n FROM alerts WHERE child_id = ? AND status != 'resolved'", c.id).n;
    const worst = db.get("SELECT severity FROM alerts WHERE child_id = ? AND status != 'resolved' ORDER BY CASE severity WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC LIMIT 1", c.id);
    const week = db.get('SELECT COUNT(*) n FROM alerts WHERE child_id = ? AND created_at > ?', c.id, since).n;
    const devices = db.get('SELECT COUNT(*) n FROM devices WHERE child_id = ?', c.id).n;
    return { ...childView(c), open_alerts: open, worst: worst?.severity || 'none', alerts_7d: week, devices };
  });
  const byCategory = db.all('SELECT category, COUNT(*) n FROM alerts WHERE family_id = ? AND created_at > ? GROUP BY category ORDER BY n DESC', fid, since);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const key = S.dayKey(Date.now() - i * 86400000);
    const start = S.dayStart(key);
    const n = db.get('SELECT COUNT(*) n FROM alerts WHERE family_id = ? AND created_at >= ? AND created_at < ?', fid, start, start + 86400000).n;
    const st = db.get('SELECT COALESCE(SUM(analyzed),0) a, COALESCE(SUM(dns_blocked),0) b FROM stats WHERE family_id = ? AND day = ?', fid, key);
    days.push({ day: key, alerts: n, analyzed: st.a, dns_blocked: st.b });
  }
  const totals = {
    open: db.get("SELECT COUNT(*) n FROM alerts WHERE family_id = ? AND status != 'resolved'", fid).n,
    critical_open: db.get("SELECT COUNT(*) n FROM alerts WHERE family_id = ? AND status = 'new' AND severity = 'critical'", fid).n,
    analyzed_7d: days.reduce((a, d) => a + d.analyzed, 0),
    dns_blocked_7d: days.reduce((a, d) => a + d.dns_blocked, 0),
    suspicious_sites_7d: db.get("SELECT COUNT(DISTINCT domain) n FROM dns_events WHERE family_id = ? AND created_at > ? AND category NOT IN ('bedtime','app_blocked','time_limit','bypass','paused','focus','exam','study','prayer')", fid, Date.now() - 7 * 86400000).n,
  };
  const recent = db.all('SELECT * FROM alerts WHERE family_id = ? ORDER BY created_at DESC LIMIT 8', fid).map((r) => S.alertView(r));
  return { children, by_category: byCategory, days, totals, recent };
});

// Impact metrics for the proposal / pilot report (ideas 6-9). Aggregates only — no message content.
function impactMetrics(fid) {
  const fb = db.get("SELECT COALESCE(SUM(verdict='tp'),0) tp, COALESCE(SUM(verdict='fp'),0) fp FROM feedback WHERE family_id = ?", fid);
  const reviewed = fb.tp + fb.fp;
  const precision = reviewed ? fb.tp / reviewed : null;
  // response time: median(acked_at - created_at) over acknowledged alerts
  const resp = db.all('SELECT (acked_at - created_at) d FROM alerts WHERE family_id = ? AND acked_at IS NOT NULL AND acked_at >= created_at ORDER BY d', fid).map((r) => r.d);
  const median = resp.length ? resp[Math.floor((resp.length - 1) / 2)] : null;
  const sev = {};
  for (const r of db.all('SELECT severity, COUNT(*) n FROM alerts WHERE family_id = ? GROUP BY severity', fid)) sev[r.severity] = r.n;
  const st = db.get('SELECT COALESCE(SUM(analyzed),0) analyzed, COALESCE(SUM(dns_queries),0) q, COALESCE(SUM(dns_blocked),0) blocked FROM stats WHERE family_id = ?', fid);
  const devices = db.get('SELECT COUNT(*) n FROM lan_clients').n;
  const protectedN = db.get('SELECT COUNT(*) n FROM lan_clients WHERE queries > 0').n;
  const since = portal.settings().protect_since;
  return {
    reviewed, true_positive: fb.tp, false_positive: fb.fp, precision,
    median_response_ms: median,
    alerts_total: Object.values(sev).reduce((a, b) => a + b, 0), alerts_by_severity: sev,
    escalations: db.get('SELECT COUNT(*) n FROM alerts WHERE family_id = ? AND escalated_at IS NOT NULL', fid).n,
    resolved: db.get("SELECT COUNT(*) n FROM alerts WHERE family_id = ? AND status = 'resolved'", fid).n,
    analyzed: st.analyzed, dns_queries: st.q, dns_blocked: st.blocked,
    devices_seen: devices, devices_protected: protectedN, coverage: devices ? protectedN / devices : null,
    children: db.get("SELECT COUNT(*) n FROM users WHERE family_id = ? AND role = 'child'", fid).n,
    protect_since: since, days_active: since ? Math.max(1, Math.round((Date.now() - since) / 86400000)) : null,
  };
}
route('GET', '/api/impact', { auth: 'parent' }, (req, res, ctx) => impactMetrics(ctx.user.family_id));
// Printable impact/proposal page — opened in Safari so printing works inside the iOS home-screen app.
route('GET', '/api/impact/report.html', { auth: 'parent' }, (req, res, ctx) => {
  const m = impactMetrics(ctx.user.family_id);
  const pct = (x) => (x == null ? '—' : Math.round(x * 100) + '%');
  const dur = (ms) => { if (ms == null) return '—'; const s = Math.round(ms / 1000); return s < 90 ? s + ' ث' : Math.round(s / 60) + ' د'; };
  const num = (x) => (x || 0).toLocaleString('ar-EG');
  const kpi = (val, label, sub) => `<tr><th>${label}</th><td><b>${val}</b>${sub ? ` <span class="sub">${sub}</span>` : ''}</td></tr>`;
  const kpis = [
    kpi(pct(m.precision), 'دقة التنبيهات', `${m.true_positive || 0} صحيح / ${m.false_positive || 0} خاطئ`),
    kpi(dur(m.median_response_ms), 'زمن استجابة ولي الأمر', 'الوسيط'),
    kpi(pct(m.coverage), 'تغطية الأجهزة', `${m.devices_protected || 0}/${m.devices_seen || 0}`),
    kpi(num(m.alerts_total), 'إجمالي التنبيهات', `${m.resolved || 0} تمت معالجتها`),
    kpi(num(m.escalations), 'تنبيهات مُصعّدة', ''),
    kpi(num(m.analyzed), 'رسائل حُلّلت', ''),
    kpi(num(m.dns_blocked), 'مواقع محظورة', ''),
    kpi(num(m.children), 'أطفال محميّون', m.days_active ? `${m.days_active} يوم تشغيل` : ''),
  ].join('');
  const road = [
    ['١', 'المنزل (الحالي)', 'تجربة في منزل واحد: حماية الشبكة، التحليل، التنبيهات، الحراسة الصوتية.'],
    ['٢', 'الحيّ / المجمّع', 'عدة منازل بلوحة لكل أسرة، وتقارير مجمّعة بلا بيانات شخصية.'],
    ['٣', 'المدرسة', 'حماية شبكة المدرسة، تنبيه المرشد الطلابي، تكامل مع سياسات الوزارة.'],
    ['٤', 'وطني', 'منصة وطنية اختيارية للأسر، مع إشراف جهة مختصة ومعايير خصوصية موحّدة.'],
  ].map(([n, t, b]) => `<div class="step"><span class="n">${n}</span><div><b>${t}</b><p>${b}</p></div></div>`).join('');
  const law = [
    ['قانون مكافحة الجرائم الإلكترونية', 'لا تسجيل خفيّ ولا تنصّت: كل استماع ظاهر وبموافقة، وشريط أحمر دائم.'],
    ['حماية البيانات الشخصية', 'كل البيانات تبقى داخل المنزل ومشفّرة (AES-256)، ولا تُرسل لأي جهة خارجية.'],
    ["حقوق الطفل (قانون وديمة)", 'الحماية مشروحة للطفل حسب عمره، وله زر استغاثة وزر "أبغى أتكلم".'],
    ['تشفير التطبيقات', 'لا يُكسر تشفير واتساب/سناب ولا تُتجاوز صلاحيات النظام إطلاقاً.'],
  ].map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('');
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>أمان — مؤشر الأثر والمقترح</title><style>
*{box-sizing:border-box} body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;margin:0;padding:28px;color:#1e293b;background:#fff;line-height:1.6}
.wrap{max-width:860px;margin:0 auto}
.band{background:#0f2a4a;color:#fff;border-radius:14px;padding:18px 22px;margin:0 0 22px}
.card{border:1px solid #e2e8f0;border-radius:12px;padding:16px 18px;margin:0 0 16px} h2{font-size:1.1rem;color:#0f2a4a;margin:0 0 12px}
.kpis{width:100%;border-collapse:collapse}
.kpis th{width:48%;text-align:right;color:#334155;font-weight:600;padding:11px 10px;border-bottom:1px solid #eef2f7;vertical-align:top}
.kpis td{padding:11px 10px;border-bottom:1px solid #eef2f7;vertical-align:top}
.kpis b{font-size:1.25rem;color:#0f2a4a} .kpis .sub{color:#64748b;font-size:.82rem;margin-right:6px}
.step{display:flex;gap:12px;margin:0 0 12px} .step .n{flex:none;width:30px;height:30px;border-radius:50%;background:#0FA3A3;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700}
.step p{margin:2px 0 0;color:#64748b;font-size:.92rem}
table{width:100%;border-collapse:collapse} th,td{text-align:right;padding:9px 10px;border-bottom:1px solid #eef2f7;vertical-align:top} th{color:#0f2a4a;width:34%}
.foot{color:#94a3b8;font-size:.8rem;margin-top:24px;text-align:center}
.noprint{margin:0 0 18px} @media print{.noprint{display:none} body{padding:0}}
button{background:#0FA3A3;color:#fff;border:0;border-radius:8px;padding:12px 20px;font-size:1.05rem;cursor:pointer}
</style></head><body><div class="wrap">
<div class="noprint"><button onclick="window.print()">طباعة / حفظ PDF</button></div>
<div class="band"><b style="font-size:1.3rem">🛡️ أمان — مؤشر الأثر والمقترح</b><div style="opacity:.85;margin-top:4px">أرقام فعلية من التجربة المنزلية الحالية — البيانات التفصيلية تبقى داخل المنزل.</div></div>
<div class="card"><h2>مؤشرات الأثر</h2><table class="kpis"><tbody>${kpis}</tbody></table></div>
<div class="card"><h2>خارطة طريق التوسّع</h2>${road}</div>
<div class="card"><h2>التوافق القانوني (الإمارات)</h2><table><tbody>${law}</tbody></table></div>
<div class="foot">© 2025 محمد خلفان السلامي · جميع الحقوق محفوظة — AMAN AI ${VERSION}</div>
</div></body></html>`;
  send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8' });
});
// Anonymized study export: aggregate numbers only, no names, IPs, or message content.
route('GET', '/api/impact/study', { auth: 'parent' }, (req, res, ctx) => {
  const m = impactMetrics(ctx.user.family_id);
  S.audit(ctx.user.family_id, ctx.user.id, 'impact_study_export', null, ctx.ip);
  return {
    report: 'AMAN home pilot — anonymized aggregate metrics', version: VERSION,
    generated_at: new Date().toISOString(), note: 'No personal data, device identifiers, or message content is included.',
    region: portal.settings().region || null, homes: 1, sample: 'single-home pilot',
    metrics: m,
  };
});
// Concept national rollup: how a ministry dashboard would aggregate opted-in homes. Honest — it shows
// only THIS home's anonymized numbers as a single sample, clearly flagged, with no fabricated other homes.
route('GET', '/api/impact/national', { auth: 'parent' }, (req, res, ctx) => {
  const fid = ctx.user.family_id;
  const m = impactMetrics(fid);
  const cats = {};
  for (const r of db.all("SELECT category, COUNT(*) n FROM alerts WHERE family_id = ? AND source != 'dns' GROUP BY category ORDER BY n DESC", fid)) cats[r.category] = r.n;
  const sev = m.alerts_by_severity || {};
  return {
    concept: true, homes_contributing: 1, region: portal.settings().region || null,
    note_ar: 'نموذج توضيحي: الأرقام من منزلك فقط كعيّنة واحدة. عند التوسّع تُجمَّع بيانات المنازل المشارِكة (مجهّلة بالكامل) في خريطة حرارية وطنية بدون أي هوية.',
    note_en: 'Concept view: numbers are from your home only, as a single sample. At scale, opted-in homes contribute fully-anonymized counts into a national heat map with no identities.',
    threat_index: cats, total_alerts: m.alerts_total || 0, serious: (sev.critical || 0) + (sev.high || 0),
  };
});

// ─── Agency integration export (idea 2): a standardized, fully-anonymized aggregate bundle ───
// A stable schema a competent authority could ingest. Counts only — no names, IPs, devices or
// message content ever. The home stays in control: this is produced on demand, nothing is pushed.
route('GET', '/api/export/agency', { auth: 'parent' }, (req, res, ctx) => {
  const fid = ctx.user.family_id;
  const m = impactMetrics(fid);
  const cats = {};
  for (const r of db.all("SELECT category, COUNT(*) n FROM alerts WHERE family_id = ? AND source != 'dns' GROUP BY category", fid)) cats[r.category] = r.n;
  S.audit(fid, ctx.user.id, 'agency_export', null, ctx.ip);
  return {
    schema: 'aman.agency.v1', schema_version: 1, generated_at: new Date().toISOString(), app_version: VERSION,
    producer: 'AMAN home pilot', region: portal.settings().region || null,
    contains_personal_data: false,
    notice_ar: 'حزمة مجاميع مجهّلة أُنشئت محلياً وبطلب يدوي. لا تحتوي أسماء أو عناوين أو محتوى محادثات. لم تُرسل تلقائياً لأي جهة.',
    notice_en: 'A locally-produced, manually-requested anonymized aggregate bundle. Contains no names, addresses or message content. Not sent to any party automatically.',
    period: { days_active: m.days_active || 0 },
    aggregates: {
      homes: 1, children_protected: m.children || 0,
      devices: { seen: m.devices_seen || 0, protected: m.devices_protected || 0, coverage: m.coverage ?? null },
      alerts: { total: m.alerts_total || 0, resolved: m.resolved || 0, escalated: m.escalations || 0, by_severity: m.alerts_by_severity || {}, by_category: cats },
      detection: { precision: m.precision ?? null, true_positive: m.true_positive || 0, false_positive: m.false_positive || 0 },
      response: { median_ms: m.median_response_ms ?? null },
      network: { messages_analysed: m.analyzed || 0, sites_blocked: m.dns_blocked || 0 },
    },
    integrity: S.verifyAudit(),
  };
});

// ─── Analysis (parent tool) ───────────────────────────────────────
function parseConversation(text) {
  // Accepts "Name: message" lines; lines starting with "me:" / "أنا:" / "انا:" are the child's own.
  return String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 300).map((l) => {
    const m = l.match(/^([^:：]{1,30})[:：]\s*(.+)$/);
    if (!m) return { sender: 'unknown', text: l, direction: 'in' };
    const s = m[1].trim();
    return { sender: s, text: m[2], direction: /^(me|أنا|انا|child|الطفل)$/i.test(s) ? 'out' : 'in' };
  });
}

route('POST', '/api/analyze', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('analyze:' + ctx.user.id, 60, 60000);
  const b = await readJson(req);
  const text = str(b.text, 'text', { max: 20000 });
  const messages = parseConversation(text);
  if (b.save && b.child_id) {
    const child = childOfFamily(ctx.user.family_id, b.child_id);
    const platform = PLATFORMS.includes(b.platform) ? b.platform : 'manual';
    const out = await S.processMessages({ familyId: ctx.user.family_id, child, platform, source: 'manual', messages });
    S.audit(ctx.user.family_id, ctx.user.id, 'analyze_saved', `${messages.length} msgs`, ctx.ip);
    return { saved: true, alerts: out.alerts, ...engine.analyzeConversation(messages, { age: child.age, sensitivity: child.sensitivity }) };
  }
  const child = b.child_id ? childOfFamily(ctx.user.family_id, b.child_id) : null;
  const conv = engine.analyzeConversation(messages, { age: child?.age, sensitivity: child?.sensitivity, domainCheck: (h) => blocklist.lookup(h) });
  let llm = null;
  if (b.use_llm !== false && conv.score >= 0.25) {
    const worst = conv.messages.reduce((a, m) => (m.result.score > (a?.result.score || -1) ? m : a), null);
    llm = await ollama.classify(worst.text, conv.messages.slice(-4).map((m) => `${m.sender}: ${m.text}`));
    if (llm) {
      const comb = ollama.combine({ score: conv.score, category: conv.category }, llm);
      conv.score = comb.score; conv.category = comb.category;
      conv.severity = engine.severityOf(conv.score, engine.thresholdsFor({ sensitivity: child?.sensitivity }));
    }
  }
  return { saved: false, llm, ...conv };
});

route('POST', '/api/audio/analyze', { auth: 'parent' }, async (req, res, ctx) => {
  const live = ctx.url.searchParams.get('live') === '1';
  rateLimit((live ? 'audio-live:' : 'audio:') + ctx.user.id, live ? 30 : 10, 60000);
  const child = childOfFamily(ctx.user.family_id, ctx.url.searchParams.get('child_id'));
  if (ctx.url.searchParams.get('consent') !== 'yes') throw bad('consent_required', 'Confirm the child agreed to this recording being analysed');
  const ct = String(req.headers['content-type'] || '');
  if (!/^(audio|video)\//.test(ct) && ct !== 'application/octet-stream') throw new HttpError(415, 'audio_required');
  const buf = await readBody(req, MAX_AUDIO);
  if (!buf.length) throw bad('empty_audio');
  const raw = await audio.transcribe(buf);
  const transcript = live ? audio.dropHallucinations(raw) : raw;
  // Optional: on an uploaded clip (not every live chunk), flag a synthetic / cloned voice if a detector is configured
  let deepfake = null;
  if (!live && vision.deepfakeAvailable()) {
    try { const w = await audio.toWav(buf); try { deepfake = await vision.detectDeepfake(w.wav); } finally { w.cleanup(); } } catch { /* never block on detector */ }
  }
  if (!transcript) return { transcript: '', results: [], alerts: [], deepfake };
  // Only text that raises an alert is stored (encrypted); ordinary speech is shown once and forgotten.
  const out = await S.processMessages({ familyId: ctx.user.family_id, child, platform: 'audio', source: 'audio', messages: [{ sender: live ? 'mic' : 'audio', text: transcript, direction: 'in' }] });
  if (!live || ctx.url.searchParams.get('seq') === '0') S.audit(ctx.user.family_id, ctx.user.id, live ? 'audio_live_started' : 'audio_analyzed', live ? `child ${child.id}` : `${buf.length} bytes`, ctx.ip);
  return { transcript, ...out, deepfake };
});

// Optional on-device image check ("before you send"). Needs a local classifier (AMAN_NSFW_CMD).
// The image is classified on the server and NOT stored; only the score comes back.
const MAX_IMAGE = 8 * 1024 * 1024;
route('POST', '/api/analyze/image', { auth: 'any' }, async (req, res, ctx) => {
  rateLimit('img:' + ctx.user.id, 30, 60000);
  if (!vision.imageAvailable()) throw new HttpError(503, 'image_not_configured');
  const ct = String(req.headers['content-type'] || '');
  if (!/^image\//.test(ct) && ct !== 'application/octet-stream') throw new HttpError(415, 'image_required');
  const buf = await readBody(req, MAX_IMAGE);
  if (!buf.length) throw bad('empty_image');
  const ext = (ct.split('/')[1] || 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 5);
  const r = await vision.classifyImage(buf, ext);
  if (ctx.user.role === 'child' && r.unsafe) S.audit(ctx.user.family_id, ctx.user.id, 'image_warned', null, ctx.ip);
  return { score: r.score, label: r.label, unsafe: r.unsafe };
});

// Guard mode: the clip (≈30 s) around speech that raised an alert is kept as evidence, sealed, parents only.
const MAX_EVIDENCE = 2 * 1024 * 1024;
route('POST', '/api/alerts/:id/audio', { auth: 'parent' }, async (req, res, ctx) => {
  if (ctx.url.searchParams.get('consent') !== 'yes') throw bad('consent_required');
  const a = db.get('SELECT id, family_id, source, created_at FROM alerts WHERE id = ? AND family_id = ?', Number(ctx.params.id), ctx.user.family_id);
  if (!a) throw new HttpError(404, 'not_found');
  if (a.source !== 'audio' || Date.now() - a.created_at > 10 * 60000) throw bad('evidence_not_allowed');
  if (db.get('SELECT 1 FROM alert_audio WHERE alert_id = ?', a.id)) throw new HttpError(409, 'evidence_exists');
  const buf = await readBody(req, MAX_EVIDENCE);
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw bad('wav_required');
  const seconds = Math.round(((buf.length - 44) / 32000) * 10) / 10; // 16 kHz mono 16-bit
  db.run('INSERT INTO alert_audio (alert_id, family_id, audio_enc, bytes, seconds, created_at) VALUES (?,?,?,?,?,?)',
    a.id, a.family_id, S.enc(a.family_id, buf.toString('base64'), 'audio:' + a.id), buf.length, seconds, Date.now());
  S.audit(ctx.user.family_id, ctx.user.id, 'evidence_saved', `alert ${a.id} ${seconds}s`, ctx.ip);
  return { ok: true, seconds };
});
route('GET', '/api/alerts/:id/audio', { auth: 'parent' }, (req, res, ctx) => {
  const r = db.get('SELECT alert_id, family_id, audio_enc FROM alert_audio WHERE alert_id = ? AND family_id = ?', Number(ctx.params.id), ctx.user.family_id);
  if (!r) throw new HttpError(404, 'not_found');
  const b64 = S.dec(r.family_id, r.audio_enc, 'audio:' + r.alert_id);
  if (!b64) throw new HttpError(500, 'decrypt_failed');
  S.audit(ctx.user.family_id, ctx.user.id, 'evidence_played', `alert ${r.alert_id}`, ctx.ip);
  send(res, 200, Buffer.from(b64, 'base64'), { 'Content-Type': 'audio/wav' });
});

// ─── Devices ──────────────────────────────────────────────────────
const DEVICE_KINDS = ['windows', 'android', 'iphone', 'ipad', 'mac', 'console', 'connector', 'other'];
const deviceView = (d) => ({ id: d.id, child_id: d.child_id, name: d.name, kind: d.kind, ip: d.ip, created_at: d.created_at, last_seen: d.last_seen, watch: Boolean(d.watch), offline: Boolean(d.offline_alerted) });
route('GET', '/api/devices', { auth: 'parent' }, (req, res, ctx) => db.all('SELECT * FROM devices WHERE family_id = ? ORDER BY id', ctx.user.family_id).map(deviceView));
const validIp = (ip) => /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) || /^[0-9a-f:]{2,39}$/i.test(ip);
route('POST', '/api/devices', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const child = childOfFamily(ctx.user.family_id, b.child_id);
  const ip = b.ip ? String(b.ip).trim() : null;
  if (ip && !validIp(ip)) throw bad('invalid_ip');
  const token = C.randomToken(32);
  const r = db.run('INSERT INTO devices (family_id, child_id, name, kind, token_hash, ip, created_at) VALUES (?,?,?,?,?,?,?)',
    ctx.user.family_id, child.id, str(b.name, 'name', { max: 60 }), oneOf(b.kind, 'kind', DEVICE_KINDS), C.sha256(token), ip, Date.now());
  S.audit(ctx.user.family_id, ctx.user.id, 'device_added', b.name, ctx.ip);
  return { ...deviceView(db.get('SELECT * FROM devices WHERE id = ?', r.lastInsertRowid)), token };
});
route('PATCH', '/api/devices/:id', { auth: 'parent' }, async (req, res, ctx) => {
  const d = db.get('SELECT * FROM devices WHERE id = ? AND family_id = ?', Number(ctx.params.id), ctx.user.family_id);
  if (!d) throw new HttpError(404, 'not_found');
  const b = await readJson(req);
  if (b.ip !== undefined) { const ip = b.ip ? String(b.ip).trim() : null; if (ip && !validIp(ip)) throw bad('invalid_ip'); db.run('UPDATE devices SET ip = ? WHERE id = ?', ip, d.id); }
  if (b.name !== undefined) db.run('UPDATE devices SET name = ? WHERE id = ?', str(b.name, 'name', { max: 60 }), d.id);
  return deviceView(db.get('SELECT * FROM devices WHERE id = ?', d.id));
});
route('DELETE', '/api/devices/:id', { auth: 'parent' }, (req, res, ctx) => {
  const r = db.run('DELETE FROM devices WHERE id = ? AND family_id = ?', Number(ctx.params.id), ctx.user.family_id);
  if (!r.changes) throw new HttpError(404, 'not_found');
  S.audit(ctx.user.family_id, ctx.user.id, 'device_removed', ctx.params.id, ctx.ip);
  return { ok: true };
});

// Device / connector API (Bearer token)
route('POST', '/api/ingest', { auth: 'device' }, async (req, res, ctx) => {
  rateLimit('ingest:' + ctx.device.id, 120, 60000);
  const b = await readJson(req);
  if (!Array.isArray(b.messages) || !b.messages.length) throw bad('invalid_messages');
  const platform = PLATFORMS.includes(b.platform) ? b.platform : 'other';
  const messages = b.messages.slice(0, 100).map((m) => ({ sender: String(m.sender || 'unknown').slice(0, 60), text: String(m.text || '').slice(0, 4000), direction: m.direction === 'out' ? 'out' : 'in' }));
  const child = S.childById(ctx.device.child_id);
  db.run('UPDATE devices SET last_seen = ? WHERE id = ?', Date.now(), ctx.device.id);
  const out = await S.processMessages({ familyId: ctx.device.family_id, child, platform, source: 'chat', messages });
  // The connector gets only counts back — never other family data.
  // support: the browser extension shows the child a kind help page (helplines) for self-harm searches
  const support = out.results.some((r) => r.category === 'selfharm' && (r.severity === 'high' || r.severity === 'critical'));
  return { analyzed: out.analyzed, alerts: out.alerts.length, support };
});
// Browser extension: is this website blocked for the family? (same lists and rules as the DNS filter)
route('POST', '/api/device/check-domain', { auth: 'device' }, async (req, res, ctx) => {
  rateLimit('chk:' + ctx.device.id, 600, 60000);
  const b = await readJson(req);
  const domain = String(b.domain || '').toLowerCase().replace(/^www\./, '').slice(0, 253);
  if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(domain)) throw bad('invalid_domain');
  const v = decide(blocklist, familyRules(ctx.device.family_id), domain);
  if (v.blocked) S.recordDnsBlock({ domain, category: v.category, clientIp: ctx.ip, alertCategories: ALERT_CATEGORIES }).catch(() => {});
  return { blocked: Boolean(v.blocked), category: v.category || null };
});
route('POST', '/api/device/heartbeat', { auth: 'device' }, (req, res, ctx) => {
  db.run('UPDATE devices SET last_seen = ?, ip = ? WHERE id = ?', Date.now(), ctx.ip, ctx.device.id);
  return { ok: true, ip: ctx.ip };
});

// ─── Network (DNS) ────────────────────────────────────────────────
route('GET', '/api/network', { auth: 'parent' }, (req, res, ctx) => {
  const fid = ctx.user.family_id;
  const counts = {};
  for (const c of blocklist.map.values()) counts[c] = (counts[c] || 0) + 1;
  return {
    dns: { ...dnsState, upstream: config.dns.upstream, blocklist_size: blocklist.size, categories: counts },
    rules: db.all('SELECT id, domain, action, created_at FROM dns_rules WHERE family_id = ? ORDER BY id DESC', fid),
    recent: db.all('SELECT e.domain, e.category, e.client_ip, e.child_id, e.created_at, u.name AS child_name FROM dns_events e LEFT JOIN users u ON u.id = e.child_id WHERE e.family_id = ? ORDER BY e.created_at DESC LIMIT 50', fid)
      .map((r) => ({ ...r, device_name: lan.nameOf(r.client_ip).name })),
    protect: (() => {
      const st = portal.settings();
      const list = lan.clients();
      return {
        safe_search: st.safe_search, block_bypass: st.block_bypass, new_device_alerts: st.new_device_alerts, protect_since: st.protect_since, portal_enabled: st.enabled, guest_until: st.guest_until || 0,
        server_ip: portal.SERVER_IP, public_port: config.dns.publicPort, dns_on_53: config.dns.publicPort === 53 && Boolean(dnsState.running),
        active_last_hour: list.filter((c) => c.last_seen && Date.now() - c.last_seen < 3600000).length,
        unprotected: list.filter((c) => !c.protected).length,
        via_router: lan.viaRouter(),
        clients: list,
      };
    })(),
  };
});
// ─── Quick pause: stop the internet, or only games/social/video ("study time"), for a while ───
route('GET', '/api/pause', { auth: 'parent' }, () => controls.pauses());
route('POST', '/api/pause', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  let key = String(b.target ?? '');
  if (/^\d+$/.test(key)) childOfFamily(ctx.user.family_id, Number(key));
  else if (key.startsWith('ip:')) { const ip = key.slice(3); if (!validIp(ip) || !lan.isPrivate(ip)) throw bad('invalid_ip'); }
  else if (key !== 'kids') throw bad('invalid_key');
  let until = 0;
  if (b.until === 'morning') { // until 06:00 Dubai time
    const d = new Date(Date.now() + 4 * 3600000); d.setUTCHours(6, 0, 0, 0); let u = d.getTime() - 4 * 3600000; if (u <= Date.now()) u += 86400000; until = u;
  } else if (Number(b.minutes) > 0) until = Date.now() + Math.min(Number(b.minutes), 7 * 1440) * 60000;
  const p = controls.setPause(key, b.mode || 'pause', until);
  S.audit(ctx.user.family_id, ctx.user.id, 'pause', `${key} ${p ? p.mode + ' until ' + new Date(p.until).toISOString() : 'resume'}`, ctx.ip);
  notify.publish(ctx.user.family_id, { type: 'pause', target: key, pause: p });
  return { target: key, pause: p };
});

// ─── Family schedule, rewards, children's requests, activity ───
const REQ_LABEL = { more_time: ['يطلب وقت ألعاب زيادة', 'asks for more game time'], homework: ['يقول خلّص الواجب', 'says homework is done'], reading: ['يقول قرأ', 'says they read'], chores: ['يقول ساعد في البيت', 'says they helped at home'] };
const kidName = (fid, id) => db.get("SELECT name FROM users WHERE id = ? AND family_id = ?", id, fid)?.name || '';
function todayFor(fid, child) {
  const r = controls.ruleFor(child.id) || null;
  const limit = controls.effectiveLimit(r);
  const used = controls.gameMinutesToday(child.id);
  const bonus = fam.bonusToday(child.id);
  return { child_id: child.id, name: child.name, avatar: child.avatar, day_type: fam.dayType(), limit, bonus, used, left: limit ? Math.max(0, limit + bonus - used) : null, bedtime: r?.bedtime?.on ? r.bedtime : null, pause: controls.activePause(controls.ipsOfChild(child.id)[0] || '0.0.0.0') };
}
route('GET', '/api/family', { auth: 'parent' }, (req, res, ctx) => {
  const fid = ctx.user.family_id;
  const kids = db.all("SELECT id, name, avatar FROM users WHERE family_id = ? AND role = 'child' ORDER BY id", fid);
  return {
    schedule: fam.schedule(), day_type: fam.dayType(), prayer_times: fam.prayerTimes(), prayer_now: fam.prayerNow(),
    today: kids.map((k) => todayFor(fid, k)),
    requests: fam.requests(fid), bonus: fam.bonusLog(fid), activity: fam.activity(fid),
    mood: kids.map((k) => ({ child_id: k.id, ...fam.moodTrend(fid, k.id) })),
    apps: apps.view().map((a) => ({ id: a.id, ar: a.ar, en: a.en, type: a.type })),
  };
});
route('PUT', '/api/family/schedule', { auth: 'parent' }, async (req, res, ctx) => {
  const v = fam.setSchedule(await readJson(req));
  S.audit(ctx.user.family_id, ctx.user.id, 'schedule', JSON.stringify(v), ctx.ip);
  return v;
});
route('POST', '/api/family/bonus', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const child = childOfFamily(ctx.user.family_id, b.child_id);
  const r = fam.grant(ctx.user.family_id, child.id, b.minutes, str(b.reason || 'reward', 'reason', { max: 60 }), ctx.user.id);
  fam.note(ctx.user.family_id, child.id, 'bonus', `${r.minutes}|${b.reason || 'reward'}`);
  notify.publish(ctx.user.family_id, { type: 'family', what: 'bonus', child_id: child.id, minutes: r.minutes }, { parentsOnly: false, childId: child.id });
  return r;
});
route('POST', '/api/family/requests/:id', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const r = fam.decide(ctx.user.family_id, Number(ctx.params.id), Boolean(b.approve), b.minutes, ctx.user.id);
  S.audit(ctx.user.family_id, ctx.user.id, 'time_request', `${r.id} ${r.status} ${r.minutes}`, ctx.ip);
  notify.publish(ctx.user.family_id, { type: 'family', what: 'request_decided', child_id: r.child_id, status: r.status, minutes: r.minutes }, { parentsOnly: false, childId: r.child_id });
  return r;
});
route('GET', '/api/child/time', { auth: 'child' }, (req, res, ctx) => ({ ...todayFor(ctx.user.family_id, ctx.user), requests: fam.requests(ctx.user.family_id, { childId: ctx.user.id, days: 2 }), kinds: fam.REQ_KINDS, prayer_now: fam.prayerNow() }));
route('POST', '/api/child/request', { auth: 'child' }, async (req, res, ctx) => {
  rateLimit('treq:' + ctx.user.id, 6, 3600000);
  const b = await readJson(req);
  const r = fam.request(ctx.user.family_id, ctx.user.id, b.kind, b.note);
  const L = REQ_LABEL[r.kind];
  fam.note(ctx.user.family_id, ctx.user.id, 'request', r.kind);
  notify.publish(ctx.user.family_id, { type: 'family', what: 'request', id: r.id, child_id: ctx.user.id, kind: r.kind, minutes: r.minutes });
  notify.pushExternal({ title: `AMAN - ${ctx.user.name}`, message: `${ctx.user.name} ${L[0]} (${r.minutes} د) / ${L[1]}`, severity: 'low', tags: ['hourglass'] });
  return r;
});

// ─── Telegram alerts (bot token + chat id, sealed in the database) ───
const TG_RX = /^\d{5,12}:[A-Za-z0-9_-]{30,50}$/;
notify.setTelegramSource(() => {
  const r = db.get("SELECT value FROM settings WHERE key = 'telegram'");
  if (!r) return null;
  const v = JSON.parse(r.value);
  const token = S.dec(v.fid, v.token, 'telegram');
  return token ? { token, chat: v.chat } : null;
});
route('GET', '/api/telegram', { auth: 'parent' }, () => {
  const r = db.get("SELECT value FROM settings WHERE key = 'telegram'");
  const v = r ? JSON.parse(r.value) : null;
  return { on: notify.telegramOn(), chat: v?.chat || (config.notify.telegramChat ? 'env' : null), from_env: !v && Boolean(config.notify.telegramToken) };
});
route('PUT', '/api/telegram', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('telegram:' + ctx.user.family_id, 10, 600000);
  const b = await readJson(req);
  if (b.off) { db.run("DELETE FROM settings WHERE key = 'telegram'"); S.audit(ctx.user.family_id, ctx.user.id, 'telegram', 'off', ctx.ip); return { on: notify.telegramOn() }; }
  const token = str(b.token, 'token', { max: 80 }).trim();
  const chat = str(b.chat, 'chat', { max: 32 }).trim();
  if (!TG_RX.test(token)) throw bad('invalid_token');
  if (!/^-?\d{3,20}$|^@[A-Za-z0-9_]{5,32}$/.test(chat)) throw bad('invalid_chat');
  const test = await notify.sendTelegram('🛡 AMAN — أمان: تم ربط التنبيهات بتيليجرام ✓ / Telegram alerts connected', { token, chat });
  if (!test.ok) throw new HttpError(400, 'telegram_failed', test.error);
  db.run("INSERT INTO settings (key, value) VALUES ('telegram', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify({ fid: ctx.user.family_id, token: S.enc(ctx.user.family_id, token, 'telegram'), chat }));
  S.audit(ctx.user.family_id, ctx.user.id, 'telegram', 'on', ctx.ip);
  return { on: true };
});
route('POST', '/api/telegram/test', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('telegram-test:' + ctx.user.family_id, 5, 600000);
  const r = await notify.sendTelegram('🛡 AMAN — رسالة تجربة / test message');
  if (!r.ok) throw new HttpError(400, 'telegram_failed', r.error);
  return r;
});

// ── Phone push via ntfy: install the ntfy app, subscribe to the topic, get alerts when app is closed ──
const NTFY_SERVER = (config.notify.ntfyServer || 'https://ntfy.sh').replace(/\/+$/, '');
const ntfyUrlFor = (topic) => `${NTFY_SERVER}/${topic}`;
notify.setNtfySource(() => {
  const r = db.get("SELECT value FROM settings WHERE key = 'ntfy'");
  if (!r) return null;
  const v = JSON.parse(r.value);
  const topic = S.dec(v.fid, v.topic, 'ntfy');
  return topic ? { url: ntfyUrlFor(topic) } : null;
});
route('GET', '/api/ntfy', { auth: 'parent' }, (req, res, ctx) => {
  const r = db.get("SELECT value FROM settings WHERE key = 'ntfy'");
  const v = r ? JSON.parse(r.value) : null;
  const topic = v ? S.dec(v.fid, v.topic, 'ntfy') : null;
  // Suggest a hard-to-guess topic so the channel stays private on the public ntfy.sh server.
  const suggest = 'aman-' + C.randomToken(9).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14);
  return { on: notify.ntfyOn(), server: NTFY_SERVER, topic: topic || null, suggest, from_env: !v && Boolean(config.notify.ntfyUrl) };
});
route('PUT', '/api/ntfy', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('ntfy:' + ctx.user.family_id, 10, 600000);
  const b = await readJson(req);
  if (b.off) { db.run("DELETE FROM settings WHERE key = 'ntfy'"); S.audit(ctx.user.family_id, ctx.user.id, 'ntfy', 'off', ctx.ip); return { on: notify.ntfyOn() }; }
  const topic = str(b.topic, 'topic', { max: 64 }).trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(topic)) throw bad('invalid_topic', 'Topic must be 6-64 letters, digits, - or _');
  const test = await notify.sendNtfy('🛡 AMAN — أمان', 'تم ربط إشعارات الجوال ✓ / Phone alerts connected', 'low', ['white_check_mark'], { url: ntfyUrlFor(topic) });
  if (!test.ok) throw new HttpError(400, 'ntfy_failed', test.error);
  db.run("INSERT INTO settings (key, value) VALUES ('ntfy', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify({ fid: ctx.user.family_id, topic: S.enc(ctx.user.family_id, topic, 'ntfy') }));
  S.audit(ctx.user.family_id, ctx.user.id, 'ntfy', 'on', ctx.ip);
  return { on: true, topic };
});
route('POST', '/api/ntfy/test', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('ntfy-test:' + ctx.user.family_id, 5, 600000);
  const r = await notify.sendNtfy('🛡 AMAN — رسالة تجربة', 'test message / رسالة تجربة', 'low', ['bell']);
  if (!r.ok) throw new HttpError(400, 'ntfy_failed', r.error);
  return r;
});

// ── Passkeys / Face ID (WebAuthn) ──────────────────────────────────────────────
// Short-lived challenge store (in memory; a challenge is single-use and expires in 5 min).
const waFlows = new Map();
function waPutFlow(data) { const id = C.randomToken(18); waFlows.set(id, { ...data, exp: Date.now() + 300000 }); return id; }
function waTakeFlow(id) { const f = waFlows.get(id); if (!f) return null; waFlows.delete(id); if (f.exp < Date.now()) return null; return f; }
setInterval(() => { const now = Date.now(); for (const [k, v] of waFlows) if (v.exp < now) waFlows.delete(k); }, 120000).unref();
function waOrigin(req) {
  const o = req.headers.origin;
  if (o && /^https?:\/\//.test(o)) return o;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (config.secureCookies ? 'https' : 'http');
  return `${proto}://${req.headers.host}`;
}
const waRpId = (origin) => { try { return new URL(origin).hostname; } catch { return 'localhost'; } };

route('GET', '/api/passkey', { auth: 'parent' }, (req, res, ctx) => {
  const rows = db.all('SELECT id, label, created_at, last_used FROM passkeys WHERE user_id = ? ORDER BY created_at DESC', ctx.user.id);
  return { passkeys: rows, supported: true };
});
route('POST', '/api/passkey/register/begin', { auth: 'parent' }, (req, res, ctx) => {
  rateLimit('pk-reg:' + ctx.user.id, 20, 600000);
  const origin = waOrigin(req); const rpId = waRpId(origin);
  const challenge = webauthn.bufToB64url(C.randomToken(32));
  const flowId = waPutFlow({ kind: 'reg', userId: ctx.user.id, challenge, origin, rpId });
  const exclude = db.all('SELECT cred_id FROM passkeys WHERE user_id = ?', ctx.user.id).map((r) => r.cred_id);
  const options = webauthn.registrationOptions({ rpId, rpName: 'AMAN — أمان', userId: ctx.user.id, userName: ctx.user.name || ctx.user.email || ('parent-' + ctx.user.id), challenge, excludeIds: exclude });
  return { flowId, options };
});
route('POST', '/api/passkey/register/finish', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const flow = waTakeFlow(String(b.flowId || ''));
  if (!flow || flow.kind !== 'reg' || flow.userId !== ctx.user.id) throw bad('flow_expired', 'Please try again');
  let reg;
  try {
    reg = webauthn.verifyRegistration({ attestationObject: b.attestationObject, clientDataJSON: b.clientDataJSON, expectedChallenge: flow.challenge, expectedOrigin: flow.origin, rpId: flow.rpId });
  } catch (e) { throw new HttpError(400, 'passkey_failed', String(e.message).slice(0, 120)); }
  if (db.get('SELECT 1 FROM passkeys WHERE cred_id = ?', reg.credentialId)) return { ok: true, already: true };
  const label = str(b.label || '', 'label', { max: 40 }).trim() || 'Face ID / بصمة';
  db.run('INSERT INTO passkeys (user_id, family_id, cred_id, public_key, sign_count, rp_id, label, created_at) VALUES (?,?,?,?,?,?,?,?)',
    ctx.user.id, ctx.user.family_id, reg.credentialId, reg.publicKeyJwk, reg.signCount, flow.rpId, label, Date.now());
  S.audit(ctx.user.family_id, ctx.user.id, 'passkey', 'add', ctx.ip);
  return { ok: true };
});
route('DELETE', '/api/passkey/:id', { auth: 'parent' }, (req, res, ctx) => {
  const id = Number(ctx.params.id);
  const r = db.run('DELETE FROM passkeys WHERE id = ? AND user_id = ?', id, ctx.user.id);
  if (r.changes) S.audit(ctx.user.family_id, ctx.user.id, 'passkey', 'remove', ctx.ip);
  return { ok: true };
});
route('POST', '/api/passkey/login/begin', {}, (req, res, ctx) => {
  rateLimit('pk-login:' + ctx.ip, 30, 60000);
  const origin = waOrigin(req); const rpId = waRpId(origin);
  const challenge = webauthn.bufToB64url(C.randomToken(32));
  const flowId = waPutFlow({ kind: 'login', challenge, origin, rpId });
  return { flowId, options: webauthn.loginOptions({ rpId, challenge }) };
});
route('POST', '/api/passkey/login/finish', {}, async (req, res, ctx) => {
  rateLimit('pk-login:' + ctx.ip, 30, 60000);
  const b = await readJson(req);
  const flow = waTakeFlow(String(b.flowId || ''));
  if (!flow || flow.kind !== 'login') throw bad('flow_expired', 'Please try again');
  const pk = db.get('SELECT * FROM passkeys WHERE cred_id = ?', String(b.id || ''));
  if (!pk || pk.rp_id !== flow.rpId) throw new HttpError(401, 'passkey_unknown', 'Unknown passkey');
  let v;
  try {
    v = webauthn.verifyAssertion({ authenticatorData: b.authenticatorData, clientDataJSON: b.clientDataJSON, signature: b.signature, publicKeyJwk: pk.public_key, expectedChallenge: flow.challenge, expectedOrigin: flow.origin, rpId: flow.rpId, prevCount: pk.sign_count });
  } catch (e) { throw new HttpError(401, 'passkey_failed', String(e.message).slice(0, 120)); }
  const user = db.get("SELECT * FROM users WHERE id = ? AND role = 'parent'", pk.user_id);
  if (!user) throw new HttpError(401, 'passkey_unknown');
  db.run('UPDATE passkeys SET sign_count = ?, last_used = ? WHERE id = ?', v.signCount, Date.now(), pk.id);
  db.run('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?', user.id);
  S.audit(user.family_id, user.id, 'login', 'passkey', ctx.ip);
  createSession(res, user, ctx.ip, req);
  return { user: publicUser(user) };
});

// ─── Second parent: remove (never yourself, never the last parent) ───
route('DELETE', '/api/parents/:id', { auth: 'parent' }, (req, res, ctx) => {
  const id = Number(ctx.params.id);
  if (id === ctx.user.id) throw bad('cannot_remove_self');
  const p = db.get("SELECT id, email FROM users WHERE id = ? AND family_id = ? AND role = 'parent'", id, ctx.user.family_id);
  if (!p) throw new HttpError(404, 'not_found');
  db.run('DELETE FROM sessions WHERE user_id = ?', id);
  db.run('DELETE FROM users WHERE id = ?', id);
  S.audit(ctx.user.family_id, ctx.user.id, 'parent_removed', p.email, ctx.ip);
  return { ok: true };
});

// ─── Family screen: a read-only page for a tablet or TV (time left per child, nothing else) ───
const screenKey = () => { const r = db.get("SELECT value FROM settings WHERE key = 'screen'"); return r ? JSON.parse(r.value) : null; };
route('POST', '/api/screen', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req).catch(() => ({}));
  if (b.off) { db.run("DELETE FROM settings WHERE key = 'screen'"); S.audit(ctx.user.family_id, ctx.user.id, 'family_screen', 'off', ctx.ip); return { on: false }; }
  const key = require('node:crypto').randomBytes(18).toString('base64url');
  db.run("INSERT INTO settings (key, value) VALUES ('screen', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify({ fid: ctx.user.family_id, key: require('node:crypto').createHash('sha256').update(key).digest('hex'), at: Date.now() }));
  S.audit(ctx.user.family_id, ctx.user.id, 'family_screen', 'new link', ctx.ip);
  return { on: true, key };
});
route('GET', '/api/screen', { auth: 'parent' }, () => ({ on: Boolean(screenKey()) }));
route('GET', '/api/screen/:key', {}, (req, res, ctx) => {
  rateLimit('screen:' + ctx.ip, 120, 60000);
  const s = screenKey();
  const h = require('node:crypto').createHash('sha256').update(String(ctx.params.key)).digest('hex');
  if (!s || s.key.length !== h.length || !require('node:crypto').timingSafeEqual(Buffer.from(s.key), Buffer.from(h))) throw new HttpError(404, 'not_found');
  const kids = db.all("SELECT id, name, avatar FROM users WHERE family_id = ? AND role = 'child' ORDER BY id", s.fid);
  return { family: db.get('SELECT name FROM families WHERE id = ?', s.fid)?.name, day_type: fam.dayType(), prayer_now: fam.prayerNow(), next_prayer: fam.nextPrayer?.() || null, now: Date.now(),
    kids: kids.map((k) => { const x = todayFor(s.fid, k); return { name: k.name, avatar: k.avatar, limit: x.limit, left: x.left, bonus: x.bonus, bedtime: x.bedtime ? { from: x.bedtime.from, to: x.bedtime.to } : null, paused: Boolean(x.pause) }; }) };
});

// ─── Weekly report: a summary to read, print or share (counts only; no messages) ───
route('GET', '/api/weekly', { auth: 'parent' }, (req, res, ctx) => weeklyReport(ctx.user.family_id));
function weeklyReport(fid) {
  const since = Date.now() - 7 * 86400000;
  const kids = db.all("SELECT id, name, avatar, age FROM users WHERE family_id = ? AND role = 'child' ORDER BY id", fid);
  const sev = db.all('SELECT severity, COUNT(*) AS n FROM alerts WHERE family_id = ? AND created_at > ? GROUP BY severity', fid, since);
  const cats = db.all("SELECT category, COUNT(*) AS n FROM alerts WHERE family_id = ? AND created_at > ? AND source != 'dns' GROUP BY category ORDER BY n DESC LIMIT 6", fid, since);
  const sites = db.get(`SELECT COUNT(DISTINCT domain) AS d, COUNT(*) AS n FROM dns_events WHERE created_at > ? AND category NOT IN (${[...RULE_CATS].map(() => '?').join(',')}, 'ads')`, since, ...RULE_CATS);
  const days = []; for (let i = 6; i >= 0; i--) days.push(fam.dayOf(Date.now() - i * 86400000));
  const per = kids.map((k) => {
    const ips = controls.ipsOfChild(k.id);
    const games = ips.length ? db.all(`SELECT day, SUM(minutes) AS m FROM usage WHERE ip IN (${ips.map(() => '?').join(',')}) AND day IN (${days.map(() => '?').join(',')}) GROUP BY day`, ...ips, ...days) : [];
    const top = ips.length ? db.all(`SELECT app, SUM(minutes) AS m FROM usage WHERE ip IN (${ips.map(() => '?').join(',')}) AND day IN (${days.map(() => '?').join(',')}) GROUP BY app ORDER BY m DESC LIMIT 3`, ...ips, ...days).map((x) => { const a = apps.view().find((y) => y.id === x.app); return { ...x, ar: a?.ar || x.app, en: a?.en || x.app }; }) : [];
    const al = db.get("SELECT COUNT(*) AS n, SUM(severity IN ('high','critical')) AS hi FROM alerts WHERE family_id = ? AND child_id = ? AND created_at > ?", fid, k.id, since);
    const act = db.all('SELECT kind, COUNT(*) AS n FROM activity WHERE family_id = ? AND child_id = ? AND created_at > ? GROUP BY kind', fid, k.id, since);
    const a = Object.fromEntries(act.map((x) => [x.kind, x.n]));
    return { id: k.id, name: k.name, avatar: k.avatar, age: k.age, games: days.map((d) => games.find((g) => g.day === d)?.m || 0), top, alerts: al.n || 0, high: al.hi || 0,
      late_nights: a.late_night || 0, new_apps: a.new_app || 0, rewards: a.bonus || 0, mood: fam.moodTrend(fid, k.id).level };
  });
  const sevMap = Object.fromEntries(sev.map((x) => [x.severity, x.n]));
  // plain-language week summary in a parent's everyday words (built locally from the numbers)
  const totalAlerts = per.reduce((s, k) => s + k.alerts, 0);
  const serious = (sevMap.critical || 0) + (sevMap.high || 0);
  const busiest = per.slice().sort((a, b) => b.alerts - a.alerts)[0];
  const needTalk = per.filter((k) => k.mood === 'talk_now').map((k) => k.name);
  const nar = { ar: [], en: [] };
  if (!totalAlerts) { nar.ar.push('هذا الأسبوع كان هادئاً ولله الحمد — ما ظهر أي تنبيه يستدعي انتباهك.'); nar.en.push('This week was calm — nothing needed your attention.'); }
  else {
    nar.ar.push(`هذا الأسبوع ظهر ${totalAlerts} تنبيه، منها ${serious} مهم.`);
    nar.en.push(`This week raised ${totalAlerts} alerts, ${serious} of them serious.`);
    if (busiest && busiest.alerts) { nar.ar.push(`أكثرها كان عند ${busiest.name}.`); nar.en.push(`Most were about ${busiest.name}.`); }
    nar.ar.push(serious ? 'افتح صفحة التنبيهات وتكلم مع ابنك بهدوء عن المهم منها.' : 'كلها بسيطة وتكفي متابعة خفيفة.');
    nar.en.push(serious ? 'Open Alerts and have a calm talk about the serious ones.' : 'All minor — a light touch is enough.');
  }
  if (needTalk.length) { nar.ar.push(`يُفضّل تتكلم قريباً مع: ${needTalk.join('، ')}.`); nar.en.push(`Worth checking in soon with: ${needTalk.join(', ')}.`); }
  if (sites.d) { nar.ar.push(`وحجبت الحماية محاولات دخول لـ ${sites.d} موقع غير مناسب في الخلفية.`); nar.en.push(`Protection also blocked ${sites.d} unsuitable sites in the background.`); }
  return { from: since, to: Date.now(), days, family: db.get('SELECT name FROM families WHERE id = ?', fid)?.name, severity: sevMap, categories: cats, sites: { domains: sites.d || 0, attempts: sites.n || 0 }, kids: per, internet: ng.netStatus(), narrative: { ar: nar.ar.join(' '), en: nar.en.join(' ') } };
}

// Weekly report as a self-contained, print-ready HTML file (idea 3). Arabic renders correctly in the
// browser's own print-to-PDF; counts only, never any message text. Downloaded, not stored.
route('GET', '/api/weekly/report.html', { auth: 'parent' }, (req, res, ctx) => {
  const w = weeklyReport(ctx.user.family_id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const d = (ts) => new Date(ts).toLocaleDateString('ar', { day: 'numeric', month: 'long', year: 'numeric' });
  const CATS = { ...CATEGORY_LABELS, ...engine.CATEGORIES };
  const catLabel = (c) => (CATS[c]?.ar || c);
  const sev = w.severity || {};
  const sevRow = [['critical', 'حرج'], ['high', 'عالي'], ['medium', 'متوسط'], ['low', 'منخفض']]
    .map(([k, ar]) => `<span class="pill ${k}">${ar}: <b>${sev[k] || 0}</b></span>`).join(' ');
  const kidRows = w.kids.map((k) => `<tr><td>${esc(k.avatar || '')} ${esc(k.name)}</td><td>${k.age}</td><td>${k.alerts}</td><td>${k.high}</td><td>${(k.games || []).reduce((a, b) => a + b, 0)} د</td><td>${esc((k.top || []).map((t) => t.ar).join('، '))}</td></tr>`).join('');
  const catRows = (w.categories || []).map((c) => `<tr><td>${esc(catLabel(c.category))}</td><td>${c.n}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">لا يوجد</td></tr>';
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>تقرير أمان الأسبوعي</title><style>
*{box-sizing:border-box} body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;margin:0;padding:32px;color:#1e293b;background:#fff;line-height:1.6}
.wrap{max-width:820px;margin:0 auto} h1{color:#0f2a4a;margin:0 0 4px} .sub{color:#64748b;margin:0 0 20px}
.band{background:#0f2a4a;color:#fff;border-radius:14px;padding:18px 22px;margin:0 0 22px}
.band .logo{display:inline-flex;width:34px;height:34px;border-radius:50%;background:#0FA3A3;color:#fff;align-items:center;justify-content:center;font-weight:700;margin-inline-end:10px;vertical-align:middle}
.card{border:1px solid #e2e8f0;border-radius:12px;padding:16px 18px;margin:0 0 16px} h2{font-size:1.1rem;color:#0f2a4a;margin:0 0 10px}
.narr{background:#f0fdfa;border:1px solid #99f6e4;border-radius:12px;padding:14px 18px;margin:0 0 16px;font-size:1.05rem}
table{width:100%;border-collapse:collapse} th,td{text-align:right;padding:8px 10px;border-bottom:1px solid #eef2f7} th{color:#64748b;font-weight:600;font-size:.9rem}
.pill{display:inline-block;padding:3px 10px;border-radius:999px;background:#f1f5f9;margin:2px;font-size:.9rem}
.pill.critical{background:#fee2e2} .pill.high{background:#ffedd5} .pill.medium{background:#fef9c3} .pill.low{background:#dcfce7}
.muted{color:#94a3b8} .foot{color:#94a3b8;font-size:.8rem;margin-top:24px;text-align:center}
.noprint{margin:0 0 18px} @media print{.noprint{display:none} body{padding:0}}
button{background:#0FA3A3;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:1rem;cursor:pointer}
</style></head><body><div class="wrap">
<div class="noprint"><button onclick="window.print()">طباعة / حفظ PDF</button></div>
<div class="band"><span class="logo">أمان</span><b style="font-size:1.3rem">التقرير الأسبوعي للعائلة</b><div style="opacity:.85;margin-top:4px">${esc(w.family || '')} — ${d(w.from)} إلى ${d(w.to)}</div></div>
<div class="narr">${esc(w.narrative?.ar || '')}</div>
<div class="card"><h2>ملخص التنبيهات</h2>${sevRow}</div>
<div class="card"><h2>حسب الطفل</h2><table><tr><th>الطفل</th><th>العمر</th><th>تنبيهات</th><th>مهمة</th><th>وقت الألعاب</th><th>أكثر التطبيقات</th></tr>${kidRows}</table></div>
<div class="card"><h2>أنواع المخاطر</h2><table><tr><th>النوع</th><th>العدد</th></tr>${catRows}</table></div>
<div class="card"><h2>حماية الشبكة</h2><p>حجبت الحماية محاولات دخول لـ <b>${w.sites.domains}</b> موقع غير مناسب (${w.sites.attempts} محاولة) في الخلفية هذا الأسبوع.</p></div>
<div class="foot">تقرير محلي من أمان · أرقام فقط بدون نص أي محادثة · كل البيانات تبقى داخل المنزل</div>
</div></body></html>`;
  S.audit(ctx.user.family_id, ctx.user.id, 'export', 'weekly report', ctx.ip);
  send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': `attachment; filename="aman-weekly-${new Date().toISOString().slice(0, 10)}.html"` });
});

// Demo / presentation mode: seed or clear a fully synthetic dataset (idea 1). Everything is flagged
// demo=1; clear() removes only that. Never touches real children, devices or alerts.
route('GET', '/api/demo', { auth: 'parent' }, (req, res, ctx) => ({ active: demo.isActive(ctx.user.family_id) }));
route('POST', '/api/demo/seed', { auth: 'parent' }, async (req, res, ctx) => {
  const r = await demo.seed(ctx.user.family_id);
  S.audit(ctx.user.family_id, ctx.user.id, 'demo_seed', `${r.children} children, ${r.alerts} alerts`, ctx.ip);
  return { ok: true, ...r };
});
route('POST', '/api/demo/clear', { auth: 'parent' }, (req, res, ctx) => {
  const r = demo.clear(ctx.user.family_id);
  S.audit(ctx.user.family_id, ctx.user.id, 'demo_clear', null, ctx.ip);
  return { ok: true, ...r };
});

// Decision log (idea 4): the parent-facing actions from the audit trail — proof that the human decides.
const DECISION_ACTIONS = {
  alert_resolved: { ar: 'إغلاق تنبيه (مراجعة تمت)', en: 'Resolved an alert' },
  alert_ack: { ar: 'استلام تنبيه', en: 'Acknowledged an alert' },
  alert_report: { ar: 'تجهيز بلاغ رسمي', en: 'Prepared an official report' },
  alert_feedback_tp: { ar: 'تأكيد: تنبيه صحيح', en: 'Marked an alert correct' },
  alert_feedback_fp: { ar: 'تأكيد: إنذار خاطئ', en: 'Marked an alert a false alarm' },
  dns_rule: { ar: 'تغيير قاعدة حظر/سماح', en: 'Changed a block/allow rule' },
  internet_rules: { ar: 'تعديل قواعد الإنترنت', en: 'Edited internet rules' },
  schedule: { ar: 'تعديل جدول/وقت', en: 'Edited a schedule' },
  portal_exempt: { ar: 'استثناء جهاز', en: 'Exempted a device' },
  off: { ar: 'إيقاف إنترنت جهاز', en: 'Paused a device' },
  resume: { ar: 'استئناف إنترنت جهاز', en: 'Resumed a device' },
  evidence_played: { ar: 'الاستماع لتسجيل دليل', en: 'Played an evidence clip' },
  consent_revoked: { ar: 'سحب موافقة', en: 'Revoked a consent' },
};
route('GET', '/api/decisions', { auth: 'parent' }, (req, res, ctx) => {
  const keys = Object.keys(DECISION_ACTIONS);
  const rows = db.all(`SELECT a.action, a.detail, a.created_at, u.name AS by FROM audit a LEFT JOIN users u ON u.id = a.user_id
    WHERE a.family_id = ? AND a.action IN (${keys.map(() => '?').join(',')}) ORDER BY a.id DESC LIMIT 200`, ctx.user.family_id, ...keys);
  return rows.map((r) => ({ action: r.action, label: DECISION_ACTIONS[r.action], detail: r.detail, by: r.by, at: r.created_at }));
});

// ─── Network guard: daily lists, smart devices, router watch, firmware reminders, internet ───
route('GET', '/api/netguard', { auth: 'parent' }, () => {
  const gear = lan.clients().filter((c) => c.grp === 'infra' || c.router);
  return {
    feeds: Object.entries(ng.feedSettings()).map(([k, v]) => ({ id: k, ar: ng.FEEDS[k].ar, en: ng.FEEDS[k].en, ...v })),
    internet: ng.netStatus(),
    gear: gear.map((g) => ({ ip: g.ip, name: g.name || g.hostname || g.vendor || null, kind: g.router ? 'router' : (g.infra_kind || 'other'), fw: ng.needsFw(g.router ? 'router' : g.infra_kind), fw_checked: db.get('SELECT fw_checked FROM lan_clients WHERE ip = ?', g.ip)?.fw_checked || null, services: ng.infraProfile(g.ip).length, risks: g.risks || [] })),
    fw_days: ng.FW_DAYS,
    gateway: (() => { const r = db.get("SELECT value FROM settings WHERE key = 'gw_mac'"); return r ? JSON.parse(r.value) : null; })(),
  };
});
route('PUT', '/api/netguard/feeds/:name', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const s = ng.setFeed(ctx.params.name, b.on);
  ng.loadFeeds(blocklist);
  S.audit(ctx.user.family_id, ctx.user.id, 'feed', `${ctx.params.name} ${b.on ? 'on' : 'off'}`, ctx.ip);
  if (b.on) ng.updateFeeds(blocklist).catch(() => {});
  return s;
});
route('POST', '/api/netguard/feeds/update', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('feeds:' + ctx.user.family_id, 3, 600000);
  const r = await ng.updateFeeds(blocklist, { force: true });
  return { result: r, feeds: ng.feedSettings(), blocklist_size: blocklist.size };
});
route('POST', '/api/netguard/fw-checked', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const kind = oneOf(b.kind, 'kind', [...ng.FW_KINDS]);
  const gw = gatewayIp();
  const ips = lan.clients().filter((c) => c.grp === 'infra' || c.router).filter((c) => (c.router ? 'router' : c.infra_kind) === kind).map((c) => c.ip);
  const n = ng.markUpdatedMany(ips.filter((ip) => validIp(ip) && lan.isPrivate(ip)));
  S.audit(ctx.user.family_id, ctx.user.id, 'fw_checked', `${kind} ×${n}${gw ? '' : ''}`, ctx.ip);
  return { ok: true, count: n };
});
route('POST', '/api/lan/:ip/fw-checked', { auth: 'parent' }, (req, res, ctx) => {
  const ip = ctx.params.ip; if (!validIp(ip) || !lan.isPrivate(ip)) throw bad('invalid_ip');
  ng.markUpdated(ip); S.audit(ctx.user.family_id, ctx.user.id, 'fw_checked', ip, ctx.ip);
  return { ok: true, at: Date.now() };
});

// ─── Home safety score: what is protected now, and the next thing to fix ───
route('GET', '/api/security', { auth: 'parent' }, async (req, res, ctx) => {
  const st = portal.settings();
  const list = lan.clients().filter((c) => !c.router);
  const gear = list.filter((c) => c.grp === 'infra');
  const risky = gear.filter((c) => c.risks.length);
  const unnamed = list.filter((c) => !c.name && c.grp !== 'infra');
  const kids = db.all("SELECT id FROM users WHERE family_id = ? AND role = 'child'", ctx.user.family_id);
  const kidDevices = list.filter((c) => c.child_id || (c.grp && c.grp !== 'infra' && c.grp !== 'age_adult')).length;
  const om = await ollama.status().catch(() => ({ ok: false }));
  const C = (id, ok, weight, link) => ({ id, ok: Boolean(ok), weight, link });
  const checks = [
    C('dns53', config.dns.publicPort === 53 && dnsState.running, 20, '#/network'),
    C('router', lan.viaRouter() || list.some((c) => c.protected && !c.via_router), 20, '#/network'),
    C('safe_search', st.safe_search, 10, '#/network'),
    C('bypass', st.block_bypass, 10, '#/network'),
    C('new_device', st.new_device_alerts, 5, '#/network'),
    C('kid_devices', kids.length === 0 || kidDevices > 0, 10, '#/map'),
    C('gear_safe', risky.length === 0, 10, '#/map'),
    C('named', unnamed.length <= 3, 5, '#/map'),
    C('ai', om.ok, 5, '#/settings'),
    C('push', notify.ntfyOn() || Boolean(notify.telegramOn?.()), 5, '#/settings'),
    C('feeds', (() => { const f = ng.feedSettings(); return f.threats.on && f.phishing.on && (f.threats.count + f.phishing.count) > 0; })(), 10, '#/network'),
    C('firmware', gear.filter((g) => ng.needsFw(g.infra_kind)).every((g) => { const x = db.get('SELECT fw_checked FROM lan_clients WHERE ip = ?', g.ip)?.fw_checked; return x && Date.now() - x < ng.FW_DAYS * 86400000; }), 5, '#/network'),
  ];
  const max = checks.reduce((a, c) => a + c.weight, 0);
  const score = Math.round(100 * checks.filter((c) => c.ok).reduce((a, c) => a + c.weight, 0) / max);
  return { score, checks, counts: { devices: list.length, gear: gear.length, risky: risky.length, unnamed: unnamed.length, kid_devices: kidDevices } };
});
// ─── Games protection: per-game safety profile + usage + alerts (honest about chat visibility) ───
route('GET', '/api/games', { auth: 'parent' }, (req, res, ctx) => {
  const raw = ctx.url.searchParams.get('child');
  const childId = raw ? Number(raw) : null;
  return games.overview(ctx.user.family_id, Number.isFinite(childId) ? childId : null);
});

// ─── Smart-device security report (idea 8): consolidated view of cameras/APs/switches/IoT ───
// Alerts only — AMAN never tries passwords or logs into a device. Firmware age, open ports, risks.
route('GET', '/api/iot-report', { auth: 'parent' }, () => {
  const gear = lan.clients().filter((c) => c.grp === 'infra');
  const now = Date.now();
  const devices = gear.map((g) => {
    const fw = db.get('SELECT fw_checked FROM lan_clients WHERE ip = ?', g.ip)?.fw_checked || null;
    const fwDays = fw ? Math.floor((now - fw) / 86400000) : null;
    return { ip: g.ip, name: g.name || g.hostname || g.ip, vendor: g.vendor || null, kind: g.infra_kind || 'iot',
      online: g.online, ports: g.ports, risks: g.risks || [],
      needs_fw: ng.needsFw(g.infra_kind), fw_days: fwDays, fw_stale: ng.needsFw(g.infra_kind) && (!fw || now - fw > ng.FW_DAYS * 86400000) };
  });
  const risky = devices.filter((d) => d.risks.length || d.fw_stale);
  return {
    generated_at: now, total: devices.length,
    summary: { risky: risky.length, cameras: devices.filter((d) => d.kind === 'camera').length, fw_stale: devices.filter((d) => d.fw_stale).length, open_ports: devices.filter((d) => d.ports.length).length },
    devices,
    advice: {
      ar: 'ضع الكاميرات والأجهزة الذكية على شبكة ضيوف/IoT منفصلة في الراوتر، غيّر كلمات السر الافتراضية، وأطفئ المنافذ غير المستخدمة. أمان ينبّه فقط — لا يجرّب كلمات سر ولا يدخل الأجهزة.',
      en: 'Put cameras and smart devices on a separate guest/IoT network in the router, change default passwords, and turn off unused ports. AMAN only alerts — it never tries passwords or logs into devices.',
    },
  };
});
// ─── Family rules per child: bedtime, blocked apps/games, daily game limit; time online ───
route('GET', '/api/apps', { auth: 'parent' }, () => apps.view());
// Whole-home app block: switch an app off for EVERY device at home, straight from AMAN.
route('GET', '/api/home-block', { auth: 'parent' }, () => ({ blocked: [...controls.homeBlocked()], apps: apps.view() }));
route('PUT', '/api/home-block', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const blocked = controls.setHomeBlocked(b.blocked);
  S.audit(ctx.user.family_id, ctx.user.id, 'home_block', blocked.join(',') || '(none)', ctx.ip);
  return { blocked };
});

route('GET', '/api/controls', { auth: 'parent' }, (req, res, ctx) => {
  const kids = db.all("SELECT id, name, age FROM users WHERE family_id = ? AND role = 'child' ORDER BY id", ctx.user.family_id);
  const rules = controls.all();
  const pick = (k) => rules[k] || null;
  return {
    default_rule: controls.DEFAULT_RULE, default: pick('default'),
    children: kids.map((k) => ({ id: k.id, name: k.name, age: k.age, age_group: ages.forAge(k.age)?.id || null, rule: pick(String(k.id)), game_minutes_today: controls.gameMinutesToday(k.id) })),
    groups: ages.view().map((g) => ({ ...g, rule: controls.groupRule(g.id), custom: Boolean(rules[g.id]) })),
    pauses: controls.pauses(),
  };
});
route('PUT', '/api/controls/:key', { auth: 'parent' }, async (req, res, ctx) => {
  const key = ctx.params.key;
  if (key !== 'default' && !ages.byId(key)) childOfFamily(ctx.user.family_id, Number(key));
  const rule = controls.setRule(key, await readJson(req));
  S.audit(ctx.user.family_id, ctx.user.id, 'internet_rules', `${key} ${JSON.stringify(rule)}`, ctx.ip);
  return rule;
});
// Back to the UAE-based starting rules for an age group
route('DELETE', '/api/controls/:key', { auth: 'parent' }, (req, res, ctx) => {
  const key = ctx.params.key;
  if (!ages.byId(key)) throw bad('invalid_key');
  controls.clearRule(key);
  S.audit(ctx.user.family_id, ctx.user.id, 'internet_rules', `${key} reset`, ctx.ip);
  return controls.groupRule(key);
});
route('PATCH', '/api/lan/:ip', { auth: 'parent' }, async (req, res, ctx) => {
  const ip = String(ctx.params.ip);
  if (!validIp(ip) || !lan.isPrivate(ip)) throw bad('invalid_ip');
  const b = await readJson(req);
  const name = b.name === undefined ? undefined : (b.name ? String(b.name).slice(0, 60) : null);
  const child = b.child_id === undefined ? undefined : (b.child_id ? childOfFamily(ctx.user.family_id, Number(b.child_id)).id : null);
  const room = b.room === undefined ? undefined : (b.room ? String(b.room).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || null : null);
  if (b.grp !== undefined && b.grp !== null && b.grp !== 'infra' && !ages.byId(b.grp)) throw bad('invalid_group');
  const grp = b.grp === undefined ? undefined : (b.grp || null);
  db.run('INSERT INTO lan_clients (ip, first_seen, last_seen, queries) VALUES (?,?,?,0) ON CONFLICT(ip) DO NOTHING', ip, Date.now(), Date.now());
  if (name !== undefined) db.run('UPDATE lan_clients SET name = ? WHERE ip = ?', name, ip);
  if (child !== undefined) db.run('UPDATE lan_clients SET child_id = ? WHERE ip = ?', child, ip);
  if (room !== undefined) db.run('UPDATE lan_clients SET room = ? WHERE ip = ?', room, ip);
  if (grp !== undefined) db.run('UPDATE lan_clients SET grp = ? WHERE ip = ?', grp, ip);
  controls.forgetIp(ip);
  S.audit(ctx.user.family_id, ctx.user.id, 'home_device', `${ip} ${name ?? ''} ${child ?? ''} ${grp ?? ''}`, ctx.ip);
  const row = db.get('SELECT room, grp FROM lan_clients WHERE ip = ?', ip);
  return { ip, ...lan.nameOf(ip), room: row?.room ?? null, grp: row?.grp ?? null };
});
let gwCache = { at: 0, ip: null };
function gatewayIp(now = Date.now()) {
  if (now - gwCache.at > 60000) gwCache = { at: now, ip: lan.gateway() };
  return gwCache.ip;
}
route('POST', '/api/lan/discover', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('discover:' + ctx.user.family_id, 4, 60000);
  const r = await lan.discover();
  S.audit(ctx.user.family_id, ctx.user.id, 'home_devices_added', `${r.found} found, ${r.added} new`, ctx.ip);
  return r;
});
// Import device names from the home router (ASUS). The router login is used once and never stored.
route('POST', '/api/lan/import-router', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('router-import:' + ctx.user.family_id, 5, 15 * 60000);
  const b = await readJson(req);
  const user = str(b.user, 'user', { max: 64 });
  const pass = str(b.pass, 'pass', { max: 128 });
  const gw = lan.gateway();
  const base = process.env.AMAN_ROUTER_URL || (gw ? `http://${gw}` : null);
  if (!base) throw bad('no_router');
  let list;
  try { list = await require('./src/asus').clientList({ base, user, pass }); }
  catch (e) { throw bad(e.code || 'router_unreachable'); }
  const r = lan.importRouterList(list);
  await lan.classify(list); // vendor names (e.g. Hikvision) put cameras and access points in their own group
  S.audit(ctx.user.family_id, ctx.user.id, 'home_devices_imported', `router: ${r.total} devices, ${r.named} named`, ctx.ip);
  return r;
});
route('GET', '/api/usage', { auth: 'parent' }, () => {
  controls.tick();
  const u = controls.usage(7);
  return { today: u.today, apps: apps.view(), devices: u.devices.map((d) => ({ ...d, ...lan.nameOf(d.ip) })) };
});
// AI analysis of the family's (aggregated) activity — runs on the local model only
route('POST', '/api/insights', { auth: 'parent' }, async (req, res, ctx) => {
  rateLimit('insights:' + ctx.user.family_id, 6, 600000);
  const b = await readJson(req);
  const fid = ctx.user.family_id;
  const child = b.child_id ? childOfFamily(fid, Number(b.child_id)) : null;
  controls.tick();
  const since = Date.now() - 7 * 86400000;
  const u = controls.usage(7);
  const ips = child ? new Set(controls.ipsOfChild(child.id)) : null;
  const devs = u.devices.filter((d) => !ips || ips.has(d.ip));
  const appMin = {}; const daily = {};
  for (const d of devs) {
    for (const [a, m] of Object.entries(d.apps_today)) appMin[a] = (appMin[a] || 0) + m;
    for (const [day, m] of Object.entries(d.days)) daily[day] = (daily[day] || 0) + m;
  }
  const appName = (id) => apps.byId(id)?.en || id;
  const facts = {
    child: child ? { name: child.name, age: child.age || null } : 'whole family',
    minutes_online_per_day_last_7_days: daily,
    minutes_per_app_today: Object.fromEntries(Object.entries(appMin).map(([a, m]) => [appName(a), m])),
    blocked_sites_by_category_7d: Object.fromEntries(db.all(`SELECT category, COUNT(*) n FROM dns_events WHERE family_id = ? AND created_at > ?${child ? ' AND child_id = ?' : ''} GROUP BY category`, fid, since, ...(child ? [child.id] : [])).map((r) => [r.category, r.n])),
    safety_alerts_by_category_7d: Object.fromEntries(db.all(`SELECT category, severity, COUNT(*) n FROM alerts WHERE family_id = ? AND created_at > ?${child ? ' AND child_id = ?' : ''} GROUP BY category, severity`, fid, since, ...(child ? [child.id] : [])).map((r) => [`${r.category}/${r.severity}`, r.n])),
    rules: child ? controls.ruleFor(child.id) : controls.ruleFor(null),
  };
  const ai = await ollama.insights(facts);
  if (ai) return { source: 'ai', facts, ...ai };
  // fallback without the model: plain summary from the numbers
  const total = Object.values(daily).reduce((s, m) => s + m, 0);
  const top = Object.entries(facts.minutes_per_app_today).sort((a, c) => c[1] - a[1]).slice(0, 3);
  const alertsN = Object.values(facts.safety_alerts_by_category_7d).reduce((s, n) => s + n, 0);
  return {
    source: 'rules', facts,
    summary_ar: `خلال 7 أيام: حوالي ${Math.round(total / 60)} ساعة اتصال${top.length ? '، وأكثر التطبيقات اليوم: ' + top.map(([a, m]) => `${a} (${m} دقيقة)`).join('، ') : ''}. عدد تنبيهات الأمان: ${alertsN}. (التحليل بالذكاء الاصطناعي غير متاح الآن.)`,
    summary_en: `Last 7 days: about ${Math.round(total / 60)} h online${top.length ? '; top apps today: ' + top.map(([a, m]) => `${a} (${m} min)`).join(', ') : ''}. Safety alerts: ${alertsN}. (AI analysis unavailable right now.)`,
    risks: [], tips: [],
  };
});
route('POST', '/api/network/rules', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const domain = str(b.domain, 'domain', { max: 253 }).toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(domain)) throw bad('invalid_domain');
  const action = oneOf(b.action, 'action', ['block', 'allow']);
  db.run('INSERT INTO dns_rules (family_id, domain, action, created_at) VALUES (?,?,?,?) ON CONFLICT(family_id, domain) DO UPDATE SET action = excluded.action', ctx.user.family_id, domain, action, Date.now());
  familyRulesCache.delete(ctx.user.family_id);
  S.audit(ctx.user.family_id, ctx.user.id, 'dns_rule', `${action} ${domain}`, ctx.ip);
  return { ok: true };
});
route('DELETE', '/api/network/rules/:id', { auth: 'parent' }, (req, res, ctx) => {
  const r = db.run('DELETE FROM dns_rules WHERE id = ? AND family_id = ?', Number(ctx.params.id), ctx.user.family_id);
  if (!r.changes) throw new HttpError(404, 'not_found');
  familyRulesCache.delete(ctx.user.family_id);
  return { ok: true };
});
route('GET', '/api/network/check', { auth: 'parent' }, (req, res, ctx) => {
  const domain = String(ctx.url.searchParams.get('domain') || '').toLowerCase().trim();
  return { domain, ...decide(blocklist, familyRules(ctx.user.family_id), domain) };
});

// ─── Reports ──────────────────────────────────────────────────────
route('GET', '/api/reports', { auth: 'parent' }, (req, res, ctx) => {
  const period = oneOf(ctx.url.searchParams.get('period') || 'daily', 'period', ['daily', 'weekly']);
  let start = ctx.url.searchParams.get('start');
  if (!start) start = S.dayKey(Date.now() - (period === 'weekly' ? 6 : 0) * 86400000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw bad('invalid_start');
  return S.buildReport(ctx.user.family_id, period, start);
});
route('GET', '/api/reports/saved', { auth: 'parent' }, (req, res, ctx) => db.all('SELECT id, period, period_start, created_at FROM reports WHERE family_id = ? ORDER BY period_start DESC, period LIMIT 60', ctx.user.family_id));
route('GET', '/api/reports/saved/:id', { auth: 'parent' }, (req, res, ctx) => {
  const r = db.get('SELECT * FROM reports WHERE id = ? AND family_id = ?', Number(ctx.params.id), ctx.user.family_id);
  if (!r) throw new HttpError(404, 'not_found');
  return S.dec(r.family_id, r.data_enc, 'report', true);
});

// ─── System / privacy ─────────────────────────────────────────────
route('GET', '/api/integrations', { auth: 'parent' }, () => integrations);
route('GET', '/api/system', { auth: 'parent' }, async () => ({
  version: VERSION,
  ollama: await ollama.status(),
  dns: { ...dnsState, blocklist_size: blocklist.size },
  portal: { ...portal.settings(), port: config.portal.port, server_ip: portal.SERVER_IP },
  whisper: { configured: audio.available() },
  models: { image: vision.imageAvailable(), deepfake: vision.deepfakeAvailable() },
  notifications: { sse: true, ntfy: notify.ntfyOn(), webhook: Boolean(config.notify.webhookUrl) },
  privacy: { retention_days: config.retentionDays, stored_when: 'severity >= medium (others analysed in memory only)', encryption: 'AES-256-GCM, per-family key' },
}));
// ─── Pre-presentation readiness: will a live demo work right now? ───
// Severity: 'ok' = ready; 'warn' = optional / nice-to-have; 'todo' = needed before showing.
route('GET', '/api/readiness', { auth: 'parent' }, async (req, res, ctx) => {
  const fid = ctx.user.family_id;
  const kids = db.all("SELECT id FROM users WHERE family_id = ? AND role = 'child'", fid).length;
  const om = await ollama.status().catch(() => ({ ok: false }));
  const feeds = ng.feedSettings();
  const R = (id, ok, need, group) => ({ id, ok: Boolean(ok), severity: ok ? 'ok' : (need ? 'todo' : 'warn'), group });
  const checks = [
    // Core — the system itself
    R('server', true, true, 'core'),
    R('dns', dnsState.running, true, 'core'),
    R('blocklist', blocklist.size > 10000, true, 'core'),
    R('children', kids > 0, true, 'core'),
    // Demo — what a live walkthrough needs
    R('demo', demo.isActive(fid), false, 'demo'),
    R('ai', om.ok, false, 'demo'),
    R('feeds', feeds.threats.count + feeds.phishing.count > 0, false, 'demo'),
    // Optional models / channels
    R('whisper', audio.available(), false, 'optional'),
    R('image_model', vision.imageAvailable(), false, 'optional'),
    R('deepfake_model', vision.deepfakeAvailable(), false, 'optional'),
    R('push', notify.ntfyOn() || Boolean(notify.telegramOn?.()), false, 'optional'),
  ];
  const todo = checks.filter((c) => c.severity === 'todo').length;
  const warn = checks.filter((c) => c.severity === 'warn').length;
  return { ready: todo === 0, todo, warn, version: VERSION, checks };
});
// ─── Reliability (Batch 4.1): backups, one-tap self-test, health ───
const selftestDeps = () => ({ blocklist, dnsState, ollamaOk: lastOllamaOk, whisper: audio.available() });
route('GET', '/api/backups', { auth: 'parent' }, () => ({ backups: ops.listBackups(), last: ops.lastBackup(), stale: ops.backupStale(), keep: ops.KEEP }));
route('POST', '/api/backups', { auth: 'parent' }, (req, res, ctx) => {
  const b = ops.backupNow('manual');
  S.audit(ctx.user.family_id, ctx.user.id, 'backup', b.name, ctx.ip);
  return { ok: true, backup: { name: b.name, bytes: b.bytes, at: b.at } };
});
route('GET', '/api/selftest', { auth: 'parent' }, async () => { lastOllamaOk = (await ollama.status().catch(() => ({ ok: false }))).ok; return ops.selftest(selftestDeps()); });
route('GET', '/api/health/full', { auth: 'parent' }, async () => { lastOllamaOk = (await ollama.status().catch(() => ({ ok: false }))).ok; return ops.health(selftestDeps()); });
route('GET', '/api/audit', { auth: 'parent' }, (req, res, ctx) => db.all('SELECT a.action, a.detail, a.ip, a.created_at, u.name AS user_name FROM audit a LEFT JOIN users u ON u.id = a.user_id WHERE a.family_id = ? ORDER BY a.id DESC LIMIT 200', ctx.user.family_id));
// Tamper-evidence: recompute the hash chain and report whether the log is intact
route('GET', '/api/audit/verify', { auth: 'parent' }, () => S.verifyAudit());
// Repeat-offender fingerprints (same account/link across children or over time)
route('GET', '/api/offenders', { auth: 'parent' }, (req, res, ctx) => {
  const days = Math.min(365, Math.max(1, Number(ctx.url.searchParams.get('days')) || 90));
  return { offenders: S.offenders(ctx.user.family_id, { days, min: 2 }) };
});
// Family emergency screen: open SOS calls + child location + the most concerning recent activity, in one view
route('GET', '/api/emergency', { auth: 'parent' }, (req, res, ctx) => {
  const fid = ctx.user.family_id;
  const since = Date.now() - 48 * 3600000;
  const sosRows = db.all("SELECT * FROM alerts WHERE family_id = ? AND source = 'sos' AND created_at > ? ORDER BY created_at DESC", fid, since);
  const open = sosRows.filter((r) => r.status !== 'resolved');
  const events = (open.length ? open : sosRows.slice(0, 3)).map((r) => {
    const v = S.alertView(r);
    const child = S.childById(r.child_id);
    const context = child ? db.all("SELECT * FROM alerts WHERE child_id = ? AND source != 'sos' AND severity IN ('high','critical') AND created_at > ? ORDER BY created_at DESC LIMIT 3", r.child_id, r.created_at - 72 * 3600000).map((a) => S.alertView(a)) : [];
    const dev = child ? db.all('SELECT name, kind, last_seen FROM devices WHERE child_id = ? ORDER BY last_seen DESC', r.child_id) : [];
    return { id: r.id, child: child ? { id: child.id, name: child.name, avatar: child.avatar, age: child.age } : null, created_at: r.created_at, status: r.status, message: v.excerpt?.message?.text || null, location: v.location || null, recent: context, devices: dev };
  });
  const parents = db.all("SELECT name, email FROM users WHERE family_id = ? AND role = 'parent'", fid);
  return { open: open.length, events, helplines: config.helplines, parents };
});
// Suspicious sites that devices tried to open (blocked by AMAN), grouped by site, with the full link
const RULE_CATS = new Set(['bedtime', 'app_blocked', 'time_limit', 'bypass', 'paused', 'focus', 'exam', 'study', 'prayer']);
function suspiciousSites(fid, q) {
  const days = Math.min(90, Math.max(1, Number(q.get('days')) || 7));
  const since = Date.now() - days * 86400000;
  const cat = q.get('category') || '';
  const child = q.get('child') ? Number(q.get('child')) : null;
  const all = q.get('all') === '1';
  const rows = db.all(`SELECT e.domain, e.category, e.client_ip, e.created_at, COALESCE(e.child_id, l.child_id) AS child_id
    FROM dns_events e LEFT JOIN lan_clients l ON l.ip = e.client_ip WHERE e.family_id = ? AND e.created_at > ? ORDER BY e.created_at DESC LIMIT 20000`, fid, since);
  const by = new Map();
  for (const r of rows) {
    if (!all && RULE_CATS.has(r.category)) continue;
    if (cat && r.category !== cat) continue;
    if (child && r.child_id !== child) continue;
    const k = r.domain;
    const s = by.get(k) || { domain: k, url: 'https://' + k, category: r.category, count: 0, first: r.created_at, last: r.created_at, devices: new Map() };
    s.count++; s.first = Math.min(s.first, r.created_at); s.last = Math.max(s.last, r.created_at);
    if (!s.devices.has(r.client_ip)) { const n = lan.nameOf(r.client_ip); s.devices.set(r.client_ip, { ip: r.client_ip, name: n.name, child_name: n.child_name }); }
    by.set(k, s);
  }
  const sites = [...by.values()].map((s) => ({ ...s, devices: [...s.devices.values()] }))
    .sort((a, b) => b.last - a.last);
  const cats = {};
  for (const s of sites) cats[s.category] = (cats[s.category] || 0) + 1;
  return { days, total: sites.length, categories: cats, sites: sites.slice(0, 500) };
}
route('GET', '/api/sites', { auth: 'parent' }, (req, res, ctx) => suspiciousSites(ctx.user.family_id, ctx.url.searchParams));
route('GET', '/api/sites.csv', { auth: 'parent' }, (req, res, ctx) => {
  const r = suspiciousSites(ctx.user.family_id, ctx.url.searchParams);
  const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const when = (ts) => new Date(ts).toLocaleString('en-GB', { timeZone: 'Asia/Dubai' });
  const lines = [['domain', 'link', 'category', 'times', 'first', 'last', 'devices'].join(',')]
    .concat(r.sites.map((s) => [s.domain, s.url, CATEGORY_LABELS[s.category]?.ar || s.category, s.count, when(s.first), when(s.last), s.devices.map((d) => `${d.name || d.ip}${d.child_name ? ' (' + d.child_name + ')' : ''}`).join(' | ')].map(esc).join(',')));
  S.audit(ctx.user.family_id, ctx.user.id, 'export_sites', `${r.days}d`, ctx.ip);
  send(res, 200, '\ufeff' + lines.join('\r\n'), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="aman-sites-${S.dayKey()}.csv"` });
});
route('GET', '/api/export', { auth: 'parent' }, (req, res, ctx) => {
  const fid = ctx.user.family_id;
  S.audit(fid, ctx.user.id, 'export', null, ctx.ip);
  res.setHeader('Content-Disposition', `attachment; filename="aman-export-${S.dayKey()}.json"`);
  return {
    exported_at: new Date().toISOString(),
    family: db.get('SELECT name, created_at FROM families WHERE id = ?', fid),
    parents: db.all("SELECT name, email, created_at FROM users WHERE family_id = ? AND role = 'parent'", fid),
    children: db.all("SELECT * FROM users WHERE family_id = ? AND role = 'child'", fid).map(childView),
    alerts: db.all('SELECT * FROM alerts WHERE family_id = ? ORDER BY id', fid).map((r) => S.alertView(r)),
    devices: db.all('SELECT * FROM devices WHERE family_id = ?', fid).map(deviceView),
    dns_rules: db.all('SELECT domain, action FROM dns_rules WHERE family_id = ?', fid),
  };
});
route('POST', '/api/family/delete', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const fam = db.get('SELECT name FROM families WHERE id = ?', ctx.user.family_id);
  if (!C.verifySecret(String(b.password || ''), ctx.user.secret_hash) || b.confirm !== fam.name) throw new HttpError(401, 'confirmation_failed');
  S.deleteFamily(ctx.user.family_id);
  res.setHeader('Set-Cookie', 'aman_sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
  return { ok: true };
});

// ─── Child ────────────────────────────────────────────────────────
route('GET', '/api/child/home', { auth: 'child' }, (req, res, ctx) => {
  const c = ctx.user;
  const showAlerts = c.age >= 13; // teens see warnings about them (transparency); younger kids get a simpler view
  const parents = db.all("SELECT name FROM users WHERE family_id = ? AND role = 'parent'", c.family_id).map((p) => p.name);
  const band = c.age <= 8 ? 'young' : c.age <= 12 ? 'middle' : 'teen';
  // digital coach: gentle, age-appropriate guidance tied to the child's most recent risky event (last 7 days)
  const recent = db.get("SELECT category FROM alerts WHERE child_id = ? AND created_at > ? AND source NOT IN ('sos','talk','child_report') ORDER BY created_at DESC LIMIT 1", c.id, Date.now() - 7 * 86400000);
  // Gentle daily summary for the child (idea 5): awareness, not surveillance — minutes today and
  // a kind line. If something risky happened today, a soft nudge to talk; otherwise encouragement.
  const mins = controls.gameMinutesToday(c.id) || 0;
  const riskyToday = db.get("SELECT 1 FROM alerts WHERE child_id = ? AND created_at > ? AND severity IN ('high','critical') AND source NOT IN ('sos','talk','child_report','pattern')", c.id, Date.now() - 86400000);
  const todayNote = riskyToday
    ? { ar: 'لاحظنا شي اليوم ممكن يضايقك. تذكّر: تقدر تحكي لأهلك وانت مرتاح، وما عليك لوم.', en: 'We noticed something today that might have bothered you. Remember: you can talk to your parents, and you are not to blame.' }
    : { ar: 'يومك آمن 👍 استمتع وقتك على النت، وإذا شفت شي غريب تعرف تسوي إيش.', en: 'Your day looks safe 👍 enjoy your time online, and you know what to do if something feels off.' };

  return {
    child: publicUser(c), parents, helplines: config.helplines, help_contact: portal.settings().help_contact || null,
    age_band: band,
    today: { minutes: mins, note: todayNote },
    coach: coach.coachFor(recent?.category, band),
    my_alerts: showAlerts ? db.all('SELECT * FROM alerts WHERE child_id = ? ORDER BY created_at DESC LIMIT 20', c.id).map((r) => S.alertView(r, { forChild: true })) : null,
    sos: db.all("SELECT id, status, created_at FROM alerts WHERE child_id = ? AND source = 'sos' ORDER BY created_at DESC LIMIT 5", c.id),
    devices: db.all('SELECT name, kind FROM devices WHERE child_id = ?', c.id),
  };
});
route('POST', '/api/child/sos', { auth: 'child' }, async (req, res, ctx) => {
  rateLimit('sos:' + ctx.user.id, 10, 60000);
  const b = await readJson(req);
  const id = await S.sos({ familyId: ctx.user.family_id, child: ctx.user, message: typeof b.message === 'string' ? b.message : null, location: b.location || null });
  S.audit(ctx.user.family_id, ctx.user.id, 'sos', null, ctx.ip);
  return { ok: true, id };
});
route('POST', '/api/child/report', { auth: 'child' }, async (req, res, ctx) => {
  rateLimit('report:' + ctx.user.id, 20, 60000);
  const b = await readJson(req);
  const text = str(b.text, 'text', { max: 8000 });
  const platform = PLATFORMS.includes(b.platform) ? b.platform : 'other';
  const messages = parseConversation(text);
  const conv = engine.analyzeConversation(messages, { age: ctx.user.age, sensitivity: ctx.user.sensitivity, domainCheck: (h) => blocklist.lookup(h) });
  // A child asking for help is always worth a parent's attention: at least "medium".
  const sev = S.SEV_RANK[conv.severity] >= S.SEV_RANK.medium ? conv.severity : 'medium';
  const reasons = [{ id: 'child_report', ar: 'الطفل أبلغ بنفسه عن محادثة مقلقة', en: 'The child reported a worrying conversation' }];
  for (const m of conv.messages) for (const x of m.result.matches) if (!reasons.some((r) => r.id === x.id)) reasons.push({ id: x.id, ar: x.d_ar, en: x.d_en });
  for (const e of conv.escalations) reasons.push({ id: 'escalation', ar: `نمط استدراج متدرّج (${e.stages.length} مراحل)`, en: `Progressive grooming pattern (${e.stages.length} stages)`, stages: e.stages });
  const id = await S.createAlert({ familyId: ctx.user.family_id, childId: ctx.user.id, source: 'child_report', platform, category: conv.category || 'report', severity: sev, score: Math.max(conv.score, 0.5), reasons, excerpt: { context: [], message: { sender: 'report', direction: 'in', text }, platform } });
  S.bumpStats(ctx.user.family_id, ctx.user.id, 'analyzed', messages.length);
  S.audit(ctx.user.family_id, ctx.user.id, 'child_report', null, ctx.ip);
  return { ok: true, id, severity: sev, category: conv.category };
});
// Non-emergency help line: "I want to talk" — gently notifies parents, no analysis, no content required.
route('POST', '/api/child/talk', { auth: 'child' }, async (req, res, ctx) => {
  rateLimit('talk:' + ctx.user.id, 6, 300000);
  const b = await readJson(req);
  const note = typeof b.message === 'string' && b.message.trim() ? b.message.trim().slice(0, 500) : null;
  const reasons = [{ id: 'child_talk', ar: 'الطفل طلب التحدث مع ولي الأمر', en: 'The child asked to talk with a parent' }];
  const id = await S.createAlert({ familyId: ctx.user.family_id, childId: ctx.user.id, source: 'talk', platform: null, category: 'talk', severity: 'medium', score: 0.5, reasons, excerpt: note ? { message: { sender: ctx.user.name, direction: 'out', text: note } } : null });
  S.audit(ctx.user.family_id, ctx.user.id, 'child_talk', null, ctx.ip);
  return { ok: true, id };
});

// ─── Family digital charter: a shared agreement parent and child both sign ───
const CHARTER_DEFAULT_AR = [
  'نتفق أن الهدف من أمان هو حمايتنا، لا التجسس علينا.',
  'أوقات الأجهزة والألعاب متفق عليها، ويُحترم وقت النوم والمذاكرة.',
  'إذا ضايقني أحد أو طلب مني شيئاً غريباً، أخبر والديّ ولا أخاف.',
  'لا نشارك معلوماتنا أو صورنا مع الغرباء على الإنترنت.',
  'يحترم الوالدان خصوصية الطفل، ولا يُقرأ محتوى إلا عند وجود خطر حقيقي.',
  'نتكلم بهدوء عن أي تنبيه يظهر، ونعتبره فرصة للتعلّم لا للعقاب.',
];
const CHARTER_DEFAULT_EN = [
  'AMAN exists to keep us safe, not to spy on us.',
  'Screen and game times are agreed together; sleep and study time are respected.',
  'If anyone bothers me or asks for something strange, I tell my parents without fear.',
  'We never share our personal details or photos with strangers online.',
  'Parents respect the child\u2019s privacy; content is read only when there is a real risk.',
  'We talk calmly about any alert — it is a chance to learn, not to punish.',
];
function charterState(fid) {
  const row = db.get("SELECT value FROM settings WHERE key = ?", 'charter:' + fid);
  const base = row ? JSON.parse(row.value) : { clauses_ar: CHARTER_DEFAULT_AR, clauses_en: CHARTER_DEFAULT_EN, updated_at: null, signatures: {} };
  if (!base.signatures) base.signatures = {};
  return base;
}
function saveCharter(fid, c) {
  db.run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", 'charter:' + fid, JSON.stringify(c));
}
route('GET', '/api/charter', { auth: 'any' }, (req, res, ctx) => {
  const c = charterState(ctx.user.family_id);
  const signers = db.all("SELECT id, name, role FROM users WHERE family_id = ?", ctx.user.family_id)
    .map((u) => ({ name: u.name, role: u.role, signed_at: c.signatures[u.id]?.ts || null }));
  return { clauses_ar: c.clauses_ar, clauses_en: c.clauses_en, updated_at: c.updated_at, signers, me_signed: Boolean(c.signatures[ctx.user.id]) };
});
route('PUT', '/api/charter', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const clean = (arr, max) => Array.isArray(arr) ? arr.map((x) => String(x || '').slice(0, 240)).filter(Boolean).slice(0, max) : null;
  const c = charterState(ctx.user.family_id);
  const ar = clean(b.clauses_ar, 20), en = clean(b.clauses_en, 20);
  if (ar) c.clauses_ar = ar;
  if (en) c.clauses_en = en;
  c.updated_at = Date.now();
  c.signatures = {}; // editing the text invalidates prior signatures — everyone re-signs the new version
  saveCharter(ctx.user.family_id, c);
  S.audit(ctx.user.family_id, ctx.user.id, 'charter_edit', null, ctx.ip);
  return { ok: true };
});
route('POST', '/api/charter/sign', { auth: 'any' }, (req, res, ctx) => {
  const c = charterState(ctx.user.family_id);
  c.signatures[ctx.user.id] = { name: ctx.user.name, role: ctx.user.role, ts: Date.now() };
  saveCharter(ctx.user.family_id, c);
  S.audit(ctx.user.family_id, ctx.user.id, 'charter_sign', null, ctx.ip);
  return { ok: true };
});


// ─── Network consent portal ───────────────────────────────────────
const uaKind = (ua) => { ua = String(ua || ''); return /iPad/.test(ua) ? 'ipad' : /iPhone/.test(ua) ? 'iphone' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Mac OS/.test(ua) ? 'mac' : 'other'; };
/** Attach the device at `ip` to a child (one device row per address). */
function linkDevice(child, ip, ua, name, watch) {
  const kind = uaKind(ua);
  db.run('UPDATE devices SET ip = NULL WHERE ip = ? AND family_id = ?', ip, child.family_id);
  const r = db.run('INSERT INTO devices (family_id, child_id, name, kind, token_hash, ip, created_at, last_seen, watch) VALUES (?,?,?,?,?,?,?,?,?)',
    child.family_id, child.id, name || `${kind} (${ip})`, kind, C.sha256(C.randomToken(32)), ip, Date.now(), Date.now(), watch ? 1 : 0);
  return { id: Number(r.lastInsertRowid), kind };
}
const PORTAL_ROLES = ['child', 'adult', 'guest'];
const appUrl = (req) => {
  const h = String(req.headers.host || '');
  return /^[\w.-]+:\d+$/.test(h) && !h.endsWith(':' + config.portal.port) ? `http://${h}` : `http://${portal.SERVER_IP}:${config.port}`;
};
const portalUrl = () => `http://${portal.SERVER_IP}${config.portal.port === 80 ? '' : ':' + config.portal.port}/`;
const firstFamily = () => db.get('SELECT id, name FROM families ORDER BY id LIMIT 1');

route('GET', '/api/portal/status', {}, (req, res, ctx) => {
  const st = portal.settings();
  const c = portal.activeConsent(ctx.ip);
  const fam = firstFamily();
  return {
    enabled: st.enabled, consented: Boolean(c), ip: ctx.ip, policy_version: portal.POLICY_VERSION, consent_days: st.consent_days,
    family_name: fam?.name || null, app_url: appUrl(req), helplines: config.helplines,
    consent: c ? { name: c.name, role: c.role, kind: c.kind, accepted_at: c.accepted_at, expires_at: c.expires_at } : null,
  };
});

route('POST', '/api/portal/accept', {}, async (req, res, ctx) => {
  rateLimit('portal:' + ctx.ip, 10, 60000);
  const b = await readJson(req);
  if (b.agree !== true) throw bad('agreement_required');
  const fam = firstFamily();
  if (!fam) throw new HttpError(409, 'not_setup');
  const role = oneOf(b.role, 'role', PORTAL_ROLES);
  const name = str(b.name, 'name', { max: 60 });
  // A device already linked to a child must not be able to re-consent as 'adult' or 'guest' and
  // thereby shed that child's per-child controls. Keep it on the child track.
  if (role !== 'child' && S.deviceByIp(ctx.ip)) throw new HttpError(409, 'device_is_child', 'This device belongs to a child account');
  let childId = null;
  if (role === 'child' && b.username) {
    // Optional: link this device to the child's account so blocked sites are attributed correctly
    const f = db.get('SELECT id FROM families WHERE family_code = ?', String(b.family_code || '').trim().toUpperCase());
    const child = f ? db.get("SELECT * FROM users WHERE family_id = ? AND username = ? AND role = 'child'", f.id, String(b.username).trim().toLowerCase()) : null;
    checkLock(child);
    if (!child || !C.verifySecret(String(b.pin || ''), child.secret_hash)) loginFailed(child, ctx, 'portal_link');
    db.run('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?', child.id);
    childId = child.id;
    linkDevice(child, ctx.ip, req.headers['user-agent'], null, false);
  }
  const id = portal.recordConsent({ familyId: childId ? db.get('SELECT family_id FROM users WHERE id = ?', childId).family_id : fam.id, ip: ctx.ip, name, role, childId, userAgent: req.headers['user-agent'] });
  S.audit(fam.id, null, 'network_consent', `${role} ${name} ${ctx.ip}`, ctx.ip);
  notify.publish(fam.id, { type: 'consent', ip: ctx.ip, name, role, created_at: Date.now() });
  return { ok: true, id, app_url: appUrl(req), linked_child: Boolean(childId) };
});


// ─── Parent pairing codes (consent given by the parent for a minor) ───
const PAIR_TTL = 15 * 60000;
const pairHash = (code) => C.sha256('aman-pair:' + code);
const profileTokens = new Map(); // one-time iOS profile download tokens (memory only, 15 min)
route('POST', '/api/pairing', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const child = childOfFamily(ctx.user.family_id, b.child_id);
  let pw = null;
  if (b.removal_password) {
    pw = String(b.removal_password);
    if (pw.length < 4 || pw.length > 64) throw bad('invalid_removal_password');
  }
  const now = Date.now();
  db.run('DELETE FROM pairing_codes WHERE expires_at < ? AND used_at IS NULL', now - 86400000);
  let code;
  for (let i = 0; i < 20; i++) {
    code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    if (!db.get('SELECT 1 FROM pairing_codes WHERE code_hash = ?', pairHash(code))) break;
  }
  db.run('INSERT INTO pairing_codes (family_id, child_id, code_hash, removal_pw_enc, created_by, created_at, expires_at) VALUES (?,?,?,?,?,?,?)',
    child.family_id, child.id, pairHash(code), pw ? S.enc(child.family_id, pw, 'pairing') : null, ctx.user.id, now, now + PAIR_TTL);
  S.audit(ctx.user.family_id, ctx.user.id, 'pairing_code_created', `${child.username}${pw ? ' +removal-password' : ''}`, ctx.ip);
  return { code, expires_at: now + PAIR_TTL, child_name: child.name, portal_url: portalUrl(), with_profile: Boolean(pw) };
});

route('POST', '/api/portal/pair', {}, async (req, res, ctx) => {
  rateLimit('pair:' + ctx.ip, 5, 60000);
  rateLimit('pair:all', 60, 60000); // caps guessing across the whole network
  const b = await readJson(req);
  const code = String(b.code || '').replace(/\D/g, '');
  if (code.length !== 6) throw bad('invalid_code');
  const now = Date.now();
  const row = db.get('SELECT * FROM pairing_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?', pairHash(code), now);
  if (!row) { S.audit(null, null, 'pairing_failed', null, ctx.ip); noteFailure('pairing', ctx); throw new HttpError(401, 'invalid_code'); }
  const child = db.get("SELECT * FROM users WHERE id = ? AND role = 'child'", row.child_id);
  const name = b.name ? String(b.name).slice(0, 60) : null;
  const dev = db.tx(() => {
    const used = db.run('UPDATE pairing_codes SET used_at = ?, used_ip = ? WHERE id = ? AND used_at IS NULL', now, ctx.ip, row.id);
    if (!used.changes) throw new HttpError(401, 'invalid_code'); // lost a race with another device
    const d = linkDevice(child, ctx.ip, req.headers['user-agent'], name ? `${name}` : `${child.name} – ${uaKind(req.headers['user-agent'])}`, true);
    portal.recordConsent({ familyId: child.family_id, ip: ctx.ip, kind: 'parent', name: name || child.name, role: 'child', childId: child.id, userAgent: req.headers['user-agent'] });
    return d;
  });
  S.audit(child.family_id, row.created_by, 'device_paired', `${child.username} ${ctx.ip} ${dev.kind}`, ctx.ip);
  notify.publish(child.family_id, { type: 'device_paired', child_name: child.name, kind: dev.kind, ip: ctx.ip, created_at: now });
  // the browser extension asks for its own device token (sent once, stored only as a hash)
  let deviceToken = null;
  if (b.want_token === true) {
    deviceToken = C.randomToken(32);
    db.run('UPDATE devices SET token_hash = ? WHERE id = ?', C.sha256(deviceToken), dev.id);
  }
  let profileUrl = null;
  if (row.removal_pw_enc) {
    const token = C.randomToken(24);
    profileTokens.set(token, { id: row.id, exp: now + PAIR_TTL });
    for (const [k, v] of profileTokens) if (v.exp < now) profileTokens.delete(k);
    profileUrl = `/download/aman-child.mobileconfig?t=${token}`;
  }
  return { ok: true, child_name: child.name, device_kind: dev.kind, app_url: appUrl(req), profile_url: profileUrl, ...(deviceToken ? { device_token: deviceToken } : {}) };
});

route('GET', '/api/consents', { auth: 'parent' }, (req, res, ctx) => ({
  settings: portal.settings(), server_ip: portal.SERVER_IP, portal_url: portalUrl(), portal_port: config.portal.port, dns_port: config.dns.publicPort,
  consents: db.all('SELECT c.*, u.name AS child_name FROM consents c LEFT JOIN users u ON u.id = c.child_id WHERE c.family_id = ? ORDER BY c.id DESC LIMIT 200', ctx.user.family_id)
    .map((c) => ({ id: c.id, ip: c.ip, kind: c.kind, name: c.name, role: c.role, child_name: c.child_name, user_agent: c.user_agent, accepted_at: c.accepted_at, expires_at: c.expires_at, revoked_at: c.revoked_at, active: !c.revoked_at && c.expires_at > Date.now() })),
  pending: portal.pendingList(),
}));
route('PATCH', '/api/portal/settings', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const st = portal.updateSettings({ enabled: b.enabled, consent_days: b.consent_days, offline_hours: b.offline_hours, safe_search: b.safe_search, block_bypass: b.block_bypass, new_device_alerts: b.new_device_alerts, escalate_minutes: b.escalate_minutes, help_contact: b.help_contact, region: b.region });
  S.audit(ctx.user.family_id, ctx.user.id, 'portal_settings', JSON.stringify(st), ctx.ip);
  return st;
});
// Guest / relatives mode: for N hours, visiting devices are auto-admitted AND filtered with a
// strict safe profile (no captive-portal nag, safe search + bypass-block forced). hours=0 ends it.
route('POST', '/api/guest', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const hours = Math.max(0, Math.min(48, Number(b.hours) || 0));
  const until = hours > 0 ? Date.now() + hours * 3600000 : 0;
  portal.updateSettings({ guest_until: until });
  S.audit(ctx.user.family_id, ctx.user.id, hours > 0 ? 'guest_on' : 'guest_off', String(hours), ctx.ip);
  return { ok: true, guest_until: until };
});
// Travel mode (idea 9): force the strict safe profile on every device for N days (hotel/airport, away).
route('POST', '/api/travel', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const days = Math.max(0, Math.min(30, Number(b.days) || 0));
  const until = days > 0 ? Date.now() + days * 86400000 : 0;
  portal.updateSettings({ travel_until: until });
  S.audit(ctx.user.family_id, ctx.user.id, days > 0 ? 'travel_on' : 'travel_off', String(days), ctx.ip);
  return { ok: true, travel_until: until };
});
route('POST', '/api/consents/exempt', { auth: 'parent' }, async (req, res, ctx) => {
  const b = await readJson(req);
  const ip = str(b.ip, 'ip', { max: 45 });
  if (!validIp(ip)) throw bad('invalid_ip');
  const id = portal.recordConsent({ familyId: ctx.user.family_id, ip, kind: 'exempt', name: b.name ? String(b.name).slice(0, 60) : 'exempt', role: 'device' });
  S.audit(ctx.user.family_id, ctx.user.id, 'portal_exempt', ip, ctx.ip);
  return { ok: true, id };
});
route('DELETE', '/api/consents/:id', { auth: 'parent' }, (req, res, ctx) => {
  if (!portal.revoke(Number(ctx.params.id), ctx.user.family_id)) throw new HttpError(404, 'not_found');
  S.audit(ctx.user.family_id, ctx.user.id, 'consent_revoked', ctx.params.id, ctx.ip);
  return { ok: true };
});

// ─── Downloads (public: setup files contain only the server address) ──
route('GET', '/api/download/info', {}, (req) => ({
  app_url: appUrl(req), server_ip: portal.SERVER_IP, dns_port: config.dns.publicPort, portal_url: portalUrl(), version: VERSION,
}));
route('GET', '/download/windows-setup.cmd', {}, (req, res) => {
  const url = appUrl(req); const ip = portal.SERVER_IP; const dns53 = config.dns.publicPort === 53;
  const lines = [
    '@echo off', 'title AMAN AI - Windows setup', 'echo ==================================================', 'echo   AMAN AI - Family online-safety setup for Windows', 'echo ==================================================', 'echo.',
    'echo This setup is visible and reversible. It will:',
    dns53 ? `echo   1. Point this PC's DNS to the AMAN home server ${ip} (needs Administrator)` : 'echo   1. (DNS step skipped: the AMAN DNS filter is not on port 53 yet)',
    'echo   2. Put an "AMAN" shortcut on the desktop', 'echo   3. Open the AMAN app', 'echo.', 'pause',
  ];
  if (dns53) {
    lines.push('net session >nul 2>&1', 'if errorlevel 1 (', '  echo.', '  echo Please right-click this file and choose "Run as administrator".', '  pause', '  exit /b 1', ')',
      `powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetAdapter | Where-Object {$_.Status -eq 'Up'} | ForEach-Object { Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ServerAddresses '${ip}' }"`,
      'ipconfig /flushdns >nul', `echo DNS set to ${ip}.`);
  }
  lines.push(
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); Set-Content -Path (Join-Path $d 'AMAN.url') -Value ('[InternetShortcut]','URL=${url}/','IconIndex=0') -Encoding ASCII"`,
    'echo Shortcut created on the desktop.', `start "" "${url}/"`, 'echo.',
    'echo To undo: delete AMAN.url from the desktop' + (dns53 ? ' and run (as admin) in PowerShell:' : '.'),
    ...(dns53 ? ['echo   Get-NetAdapter ^| Set-DnsClientServerAddress -ResetServerAddresses'] : []),
    'pause');
  send(res, 200, lines.join('\r\n') + '\r\n', { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="AMAN-Setup.cmd"' });
});
// Windows: browser safety policies for Edge and Chrome (visible, reversible, needs Administrator).
route('GET', '/download/windows-browser-safety.cmd', {}, (req, res) => {
  const pol = [
    ['ForceGoogleSafeSearch', 1, 'Google SafeSearch always on'],
    ['ForceBingSafeSearch', 2, 'Bing SafeSearch strict'],
    ['ForceYouTubeRestrict', 1, 'YouTube Restricted Mode (moderate)'],
    ['DnsOverHttpsMode', 'off', 'Encrypted DNS off, so the home filter cannot be skipped'],
  ];
  const keys = [['Edge', 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge', 'InPrivateModeAvailability'], ['Chrome', 'HKLM\\SOFTWARE\\Policies\\Google\\Chrome', 'IncognitoModeAvailability']];
  const add = (key, name, val) => typeof val === 'number' ? `reg add "${key}" /v ${name} /t REG_DWORD /d ${val} /f >nul` : `reg add "${key}" /v ${name} /t REG_SZ /d ${val} /f >nul`;
  const lines = ['@echo off', 'title AMAN AI - Browser safety (Edge and Chrome)', 'echo ==================================================', 'echo   AMAN AI - Browser safety settings for Edge and Chrome', 'echo ==================================================', 'echo.',
    'echo This file is visible and reversible. It turns on, for every user of this PC:',
    ...pol.map(([, , d]) => `echo   - ${d}`), 'echo   - Private / Incognito windows off (so protection always applies)', 'echo.',
    'echo Browsers will show "Managed by your organization" - that is these settings.', 'echo.', 'pause',
    'net session >nul 2>&1', 'if errorlevel 1 (', '  echo.', '  echo Please right-click this file and choose "Run as administrator".', '  pause', '  exit /b 1', ')'];
  for (const [, key, privateName] of keys) { for (const [n, v] of pol) lines.push(add(key, n, v)); lines.push(add(key, privateName, 1)); }
  lines.push('echo Done. Close and reopen Edge / Chrome.', 'echo.', 'echo To undo, run as administrator:',
    ...keys.map(([, key]) => `echo   reg delete "${key}" /f`), 'pause');
  send(res, 200, lines.join('\r\n') + '\r\n', { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="AMAN-Browser-Safety.cmd"' });
});
// Browser extension (Edge/Chrome), built with this server's address. Load it unpacked from the zip.
function zipStore(files) { // minimal ZIP writer (stored, no compression)
  const zlib = require('node:zlib');
  const local = []; const central = []; let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name); const crc = zlib.crc32(data) >>> 0;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    local.push(h, n, data); central.push(c, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}
route('GET', '/download/aman-browser.zip', {}, (req, res) => {
  const dir = path.join(__dirname, 'extension');
  const server = appUrl(req);
  const files = fs.readdirSync(dir).sort().map((f) => {
    let data = fs.readFileSync(path.join(dir, f));
    if (/\.(js|json)$/.test(f)) data = Buffer.from(data.toString('utf8').replaceAll('__SERVER__', server));
    return ['aman-browser/' + f, data];
  });
  send(res, 200, zipStore(files), { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="aman-browser.zip"' });
});
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const uuidFrom = (seed) => { const h = C.sha256(seed); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`.toUpperCase(); };
route('GET', '/download/aman.mobileconfig', {}, (req, res) => {
  const url = appUrl(req) + '/';
  let icon = '';
  try { icon = fs.readFileSync(path.join(config.publicDir, 'icon-192.png')).toString('base64'); } catch { /* optional */ }
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadContent</key><array><dict>
<key>PayloadType</key><string>com.apple.webClip.managed</string>
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>ae.aman.webclip</string>
<key>PayloadUUID</key><string>${uuidFrom('clip' + url)}</string>
<key>PayloadDisplayName</key><string>AMAN</string>
<key>Label</key><string>أمان</string>
<key>URL</key><string>${xml(url)}</string>
<key>IsRemovable</key><true/>
<key>FullScreen</key><true/>${icon ? `\n<key>Icon</key><data>${icon}</data>` : ''}
</dict></array>
<key>PayloadDisplayName</key><string>AMAN AI – أمان</string>
<key>PayloadDescription</key><string>يضيف أيقونة تطبيق أمان إلى الشاشة الرئيسية. لا يغيّر أي إعدادات أخرى ويمكن حذفه في أي وقت. Adds the AMAN app icon only; removable any time.</string>
<key>PayloadIdentifier</key><string>ae.aman.profile</string>
<key>PayloadOrganization</key><string>AMAN AI</string>
<key>PayloadRemovalDisallowed</key><false/>
<key>PayloadType</key><string>Configuration</string>
<key>PayloadUUID</key><string>${uuidFrom('profile' + url)}</string>
<key>PayloadVersion</key><integer>1</integer>
</dict></plist>
`;
  send(res, 200, plist, { 'Content-Type': 'application/x-apple-aspen-config', 'Content-Disposition': 'attachment; filename="AMAN.mobileconfig"' });
});

// iOS/iPadOS profile for a paired child device: AMAN icon + a removal password chosen by the parent.
route('GET', '/download/aman-child.mobileconfig', {}, (req, res, ctx) => {
  const t = profileTokens.get(String(ctx.url.searchParams.get('t') || ''));
  if (!t || t.exp < Date.now()) throw new HttpError(404, 'expired');
  profileTokens.delete(ctx.url.searchParams.get('t'));
  const row = db.get('SELECT * FROM pairing_codes WHERE id = ?', t.id);
  const pw = row?.removal_pw_enc ? S.dec(row.family_id, row.removal_pw_enc, 'pairing') : null;
  if (!pw) throw new HttpError(404, 'expired');
  db.run('UPDATE pairing_codes SET removal_pw_enc = NULL WHERE id = ?', row.id); // the server forgets the password
  const child = db.get('SELECT name FROM users WHERE id = ?', row.child_id);
  const url = appUrl(req) + '/';
  let icon = '';
  try { icon = fs.readFileSync(path.join(config.publicDir, 'icon-192.png')).toString('base64'); } catch { /* optional */ }
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadContent</key><array>
<dict>
<key>PayloadType</key><string>com.apple.webClip.managed</string>
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>ae.aman.child.webclip</string>
<key>PayloadUUID</key><string>${uuidFrom('cclip' + row.id)}</string>
<key>PayloadDisplayName</key><string>AMAN</string>
<key>Label</key><string>أمان</string>
<key>URL</key><string>${xml(url)}</string>
<key>IsRemovable</key><false/>
<key>FullScreen</key><true/>${icon ? `\n<key>Icon</key><data>${icon}</data>` : ''}
</dict>
<dict>
<key>PayloadType</key><string>com.apple.profileRemovalPassword</string>
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>ae.aman.child.removal</string>
<key>PayloadUUID</key><string>${uuidFrom('crem' + row.id)}</string>
<key>PayloadDisplayName</key><string>AMAN removal password</string>
<key>RemovalPassword</key><string>${xml(pw)}</string>
</dict>
</array>
<key>PayloadDisplayName</key><string>AMAN AI – حماية ${xml(child?.name || '')}</string>
<key>PayloadDescription</key><string>حماية أمان العائلية بإشراف ولي الأمر. تضيف أيقونة أمان، ولا يمكن إزالتها إلا برمز ولي الأمر. لا تقرأ الرسائل ولا تتجاوز التشفير. Family protection managed by the parent; removable only with the parent's password.</string>
<key>PayloadIdentifier</key><string>ae.aman.child.${row.id}</string>
<key>PayloadOrganization</key><string>AMAN AI</string>
<key>PayloadType</key><string>Configuration</string>
<key>PayloadUUID</key><string>${uuidFrom('cprofile' + row.id)}</string>
<key>PayloadVersion</key><integer>1</integer>
</dict></plist>
`;
  S.audit(row.family_id, null, 'child_profile_downloaded', String(row.child_id), ctx.ip);
  send(res, 200, plist, { 'Content-Type': 'application/x-apple-aspen-config', 'Content-Disposition': 'attachment; filename="AMAN-Child.mobileconfig"' });
});

// ─── Server-Sent Events ───────────────────────────────────────────
route('GET', '/api/events', { auth: 'any' }, (req, res, ctx) => {
  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(`event: hello\ndata: ${JSON.stringify({ role: ctx.user.role })}\n\n`);
  const unsub = notify.subscribe(ctx.user.family_id, { res, role: ctx.user.role, userId: ctx.user.id });
  req.on('close', unsub);
  return undefined; // keep open
});

// ─── static files ─────────────────────────────────────────────────
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
function serveStatic(req, res, pathname) {
  let p = decodeURIComponent(pathname);
  if (p === '/' || !path.extname(p)) p = '/index.html';
  const file = path.resolve(config.publicDir, '.' + p);
  if (!file.startsWith(config.publicDir + path.sep)) return send(res, 403, 'forbidden');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'not found');
    const ext = path.extname(file);
    send(res, 200, data, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.woff2' ? 'public, max-age=2592000, immutable' : 'no-cache' });
  });
}

// ─── request handler ──────────────────────────────────────────────
// Home-network only: AMAN refuses connections from public internet addresses (defence in depth behind the
// router). Set AMAN_ALLOW_PUBLIC=true only if you deliberately publish it behind your own secure proxy.
const lanOnly = process.env.AMAN_ALLOW_PUBLIC !== 'true';
const BASE_PATH = (process.env.AMAN_BASE_PATH ?? '/aman').replace(/\/+$/, '');
function outsider(req) { return lanOnly && !lan.isPrivate(req.socket.remoteAddress); }
async function handle(req, res) {
  if (outsider(req)) { req.socket.destroy(); return; }
  const ctx = { ip: clientIp(req), url: new URL(req.url, 'http://local') };
  // Also served under a path prefix (e.g. https://<tailscale name>/aman/ through Tailscale Serve or nginx).
  if (BASE_PATH && ctx.url.pathname === BASE_PATH) { res.writeHead(301, { Location: BASE_PATH + '/' + ctx.url.search }); return res.end(); }
  if (BASE_PATH && ctx.url.pathname.startsWith(BASE_PATH + '/')) ctx.url.pathname = ctx.url.pathname.slice(BASE_PATH.length);
  try {
    if (!ctx.url.pathname.startsWith('/api/') && !ctx.url.pathname.startsWith('/download/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
      if (ctx.url.pathname === '/consent') return serveStatic(req, res, '/portal.html');
      return serveStatic(req, res, ctx.url.pathname);
    }
    rateLimit('ip:' + ctx.ip, config.ipRatePerMin, 60000);
    const r = routes.find((x) => x.method === req.method && x.re.test(ctx.url.pathname));
    if (!r) throw new HttpError(404, 'not_found');
    const m = ctx.url.pathname.match(r.re);
    ctx.params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));

    if (r.auth === 'device') {
      ctx.device = deviceFromBearer(req);
      if (!ctx.device) throw new HttpError(401, 'invalid_device_token');
    } else if (r.auth) {
      ctx.user = sessionUser(req);
      if (!ctx.user) throw new HttpError(401, 'unauthenticated');
      if (r.auth !== 'any' && ctx.user.role !== r.auth) throw new HttpError(403, 'forbidden');
    }
    // CSRF defence for cookie-authenticated, state-changing requests: require a custom header
    // (cannot be sent cross-site without a CORS pre-flight, which we never grant) and same-origin.
    if (req.method !== 'GET' && r.auth !== 'device') {
      if (req.headers['x-aman'] !== '1') throw new HttpError(403, 'csrf');
      const origin = req.headers.origin;
      if (origin) {
        let host = null;
        try { host = new URL(origin).host; } catch { /* "null" or malformed */ }
        // the AMAN browser extension links itself with a one-time parent code (no cookies involved)
        const extPair = /^(chrome|extension)-extension:\/\//.test(origin) && ctx.url.pathname === '/api/portal/pair';
        // behind a local reverse proxy (Tailscale Serve, nginx) the public host arrives as X-Forwarded-Host
        const loop = /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress || '');
        const fwdHost = loop ? String(req.headers['x-forwarded-host'] || '').split(',')[0].trim() : '';
        if (host !== req.headers.host && !(fwdHost && host === fwdHost) && !extPair) throw new HttpError(403, 'bad_origin');
      }
    }
    const out = await r.handler(req, res, ctx);
    if (out !== undefined && !res.headersSent) send(res, 200, out);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error('[aman] error', e);
    if (!res.headersSent) send(res, status, { error: e.code || 'server_error', message: status === 500 ? 'Internal error' : e.message });
  }
}

// ─── boot ─────────────────────────────────────────────────────────
async function start(opts = {}) {
  const { port = config.port, host = config.host, dns = config.dns.enabled } = opts;
  C.loadMasterKey();
  db.getDb();
  try { S.restampAuditChain(); } catch (e) { console.error('[aman] audit re-stamp', e.message); }
  try { portal.ensureProtectionDefaults(); } catch (e) { console.error('[aman] protect defaults', e.message); }
  const n = blocklist.loadFile(config.dns.blocklistFile);
  try { ng.loadFeeds(blocklist); } catch (e) { console.error('[aman] feeds', e.message); }
  const server = http.createServer(handle);
  server.headersTimeout = 20000;
  server.requestTimeout = 120000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  const addr = server.address();
  console.log(`[aman] AMAN AI ${VERSION} listening on http://${host}:${addr.port}  (blocklist: ${n} domains)`);
  console.log('[aman] © 2025 محمد خلفان السلامي — جميع الحقوق محفوظة / All rights reserved');

  // Consent-portal listener (port 80 in production): every unknown URL shows the consent page,
  // which makes phones/PCs pop up their "Sign in to network" screen automatically.
  let portalServer = null;
  if (opts.portal !== false) {
    const PORTAL_ASSETS = new Set(['/portal.js', '/portal.css', '/icons.js', '/icon.svg', '/icon-192.png', '/icon-512.png']);
    portalServer = http.createServer((req, res) => {
      if (outsider(req)) { req.socket.destroy(); return; }
      const p = new URL(req.url, 'http://x').pathname;
      if (p.startsWith('/api/portal/') || p.startsWith('/download/') || PORTAL_ASSETS.has(p)) return handle(req, res);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
      return serveStatic(req, res, '/portal.html');
    });
    try {
      await new Promise((resolve, reject) => { portalServer.once('error', reject); portalServer.listen(opts.portalPort ?? config.portal.port, config.portal.host, resolve); });
      console.log(`[aman] consent portal on http://${portal.SERVER_IP}:${portalServer.address().port}`);
    } catch (e) { console.error('[aman] consent portal could not start:', e.message); portalServer = null; }
  }

  // SafeSearch hosts resolved through the upstream filter (cached 10 min)
  const resolver = new (require('node:dns').promises.Resolver)({ timeout: 3000, tries: 2 });
  resolver.setServers([`${config.dns.upstream}:${config.dns.upstreamPort}`]);
  const safeCache = new Map();
  async function resolveName(host) {
    const c = safeCache.get(host);
    if (c && Date.now() - c.at < 600000) return c.ip;
    const [ip] = await resolver.resolve4(host);
    safeCache.set(host, { ip, at: Date.now() });
    return ip;
  }
  // A device the home network has never seen before (after a 24 h learning period)
  function newDevice(ip) {
    const st = portal.settings();
    if (!st.new_device_alerts || !st.protect_since || Date.now() - st.protect_since < 86400000) return;
    const fid = db.get('SELECT id FROM families ORDER BY id LIMIT 1')?.id;
    if (!fid) return;
    S.createAlert({
      familyId: fid, childId: null, source: 'device', platform: 'network', category: 'security', severity: 'medium', score: 0.55,
      reasons: [{ id: 'new_device', ar: `جهاز جديد دخل شبكة البيت (${ip}). إذا لم تعرفه: غيّر كلمة سر الواي فاي من الراوتر.`, en: `A new device joined the home network (${ip}). If you do not recognise it, change the Wi-Fi password on the router.` }],
      excerpt: { device: ip, kind: 'new', ip, last_seen: Date.now() },
    }).catch((e) => console.error('[aman] new device alert', e));
  }
  // Activity the parent asked to hear about: a child's first use of an app, and use after bedtime
  function familyWatch(fid, ip, domain, cv) {
    try {
      const sch = fam.schedule();
      const child = controls.childOfIp(ip);
      if (!child) return;
      if (cv?.category === 'bedtime' && sch.late_alerts && fam.lateOnce(ip)) {
        const nm = kidName(fid, child); const dev = db.get('SELECT name, hostname FROM lan_clients WHERE ip = ?', ip);
        fam.note(fid, child, 'late_night', dev?.name || dev?.hostname || ip, ip);
        notify.publish(fid, { type: 'family', what: 'late_night', child_id: child, ip });
        notify.pushExternal({ title: `AMAN - ${nm}`, message: `${nm}: جهاز يستخدم الإنترنت بعد وقت النوم / device online after bedtime`, severity: 'low', tags: ['crescent_moon'] });
      }
      const a = apps.appOf(domain);
      if (a && sch.new_app_alerts && fam.firstUse('c' + child, a.id)) {
        const learning = db.get("SELECT MIN(first_seen) AS t FROM child_apps WHERE who = ?", 'c' + child).t;
        // the first 3 days only learn the child's usual apps; after that a new one is worth a note
        const nm = kidName(fid, child);
        if (Date.now() - learning >= (Number(process.env.AMAN_APP_LEARN_MS) || 3 * 86400000)) {
          fam.note(fid, child, 'new_app', a.id, ip);
          notify.publish(fid, { type: 'family', what: 'new_app', child_id: child, app: a.id });
          notify.pushExternal({ title: `AMAN - ${nm}`, message: `${nm} بدأ يستخدم ${a.ar} لأول مرة / first use of ${a.en}`, severity: 'low', tags: ['new'] });
        }
      }
    } catch (e) { console.error('[aman] family watch', e.message); }
  }
  // Smart devices and cameras: after a learning week, a service the device never used is worth a look
  function gearWatch(fid, ip, domain) {
    try {
      const hit = ng.noteInfra(ip, domain);
      if (!hit) return;
      const g = db.get('SELECT name, hostname, infra_kind FROM lan_clients WHERE ip = ?', ip) || {};
      const nm = g.name || g.hostname || ip;
      S.createAlert({ familyId: fid, childId: null, source: 'device', platform: 'network', category: 'security', severity: 'low', score: 0.4,
        reasons: [{ id: 'iot_new_service', ar: `الجهاز "${nm}" (${ip}) بدأ يتصل بخدمة جديدة: ${hit.domain}. إذا ما ركّبت تحديث أو تطبيق جديد له، افحصه أو افصله عن النت.`, en: `"${nm}" (${ip}) started talking to a new service: ${hit.domain}. If you did not update it or add an app, check it or take it off the internet.` }],
        excerpt: { device: nm, kind: 'iot_new_service', ip, domain: hit.domain, last_seen: Date.now() } }).catch(() => {});
    } catch (e) { console.error('[aman] gear watch', e.message); }
  }
  let dnsHandle = null;
  if (dns) {
    try {
      dnsHandle = await startDnsServer({
        host: config.dns.host, port: config.dns.port, upstream: config.dns.upstream, upstreamPort: config.dns.upstreamPort,
        decide: (domain, ip) => {
          if (lan.noteClient(ip)) newDevice(ip);
          // The router forwarding the whole home's lookups is never sent to the consent page or
          // given per-device rules (that would cut off every device behind it at once).
          const isRouter = ip === gatewayIp();
          const exempt = isRouter || controls.isInfra(ip); // router and network gear (cameras, APs, switches)
          if (!exempt && !portal.isAllowed(ip)) { portal.notePending(ip); return { portal: portal.SERVER_IP }; }
          const dev = S.deviceByIp(ip);
          if (dev) S.touchDevice(dev);
          const fid = dev?.family_id || db.get('SELECT id FROM families ORDER BY id LIMIT 1')?.id;
          const v = decide(blocklist, familyRules(fid), domain);
          if (v.reason === 'allow') { controls.noteUsage(ip, domain); return v; } // parent's allow rule wins
          const cv = exempt ? null : controls.verdict(domain, ip); // bedtime, blocked apps, daily game limit
          if (!exempt && fid) familyWatch(fid, ip, domain, cv);
          else if (fid && !isRouter && controls.isInfra(ip)) gearWatch(fid, ip, domain);
          if (cv) return cv;
          if (v.blocked) return v;
          controls.noteUsage(ip, domain);
          // Guest mode: an unassigned (visitor) device gets a strict safe profile. Travel mode:
          // the strict profile is forced on EVERY non-exempt device (hotel/airport, family away).
          const strict = !exempt && (portal.travelActive() || (portal.guestActive() && !dev));
          const prof = strict ? { ...portal.settings(), safe_search: true, block_bypass: true } : portal.settings();
          return lan.protectVerdict(domain, prof) || v;
        },
        resolveName,
        onEvent: (e) => {
          if (e.type === 'error') { dnsState.error = e.error; return; }
          dnsState.queries++;
          if (e.type === 'portal') { dnsState.portal++; return; }
          if (e.type === 'blocked') {
            dnsState.blocked++;
            if (e.category === 'bedtime' || e.category === 'paused' || e.category === 'ads') return; // counted, not logged (every lookup is paused / ads are noise)
            S.recordDnsBlock({ domain: e.domain, category: e.category, clientIp: e.clientIp, alertCategories: ALERT_CATEGORIES }).catch((err) => console.error('[aman] dns record', err));
          }
        },
      });
      Object.assign(dnsState, { running: true, error: null, port: config.dns.port, started_at: Date.now() });
      console.log(`[aman] DNS filter on udp://${config.dns.host}:${config.dns.port} -> upstream ${config.dns.upstream}`);
    } catch (e) {
      dnsState.error = String(e.message || e);
      console.error('[aman] DNS filter could not start:', dnsState.error);
    }
  }
  // Flush DNS query counters into daily stats every minute (allowed queries are only counted)
  let lastFlushed = 0;
  const flush = setInterval(() => {
    const delta = dnsState.queries - lastFlushed; lastFlushed = dnsState.queries;
    const fid = db.get('SELECT id FROM families ORDER BY id LIMIT 1')?.id;
    if (delta > 0 && fid) S.bumpStats(fid, 0, 'dns_queries', delta);
  }, 60000);
  const hb = setInterval(notify.heartbeat, 25000);
  const infraWatch = async () => {
    await lan.discover();
    const fid = db.get('SELECT id FROM families ORDER BY id LIMIT 1')?.id;
    if (!fid) return;
    const K = { camera: ['كاميرا', 'Camera'], ap: ['نقطة وصول', 'Access point'], switch: ['سويتش', 'Switch'], nas: ['جهاز تخزين', 'Storage'], iot: ['جهاز ذكي', 'Smart device'] };
    for (const g of lan.infraOffline()) {
      const nm = g.name || g.hostname || g.ip; const k = K[g.infra_kind] || ['جهاز شبكة', 'Network device'];
      await S.createAlert({ familyId: fid, childId: null, source: 'device', platform: 'network', category: 'security', severity: 'medium', score: 0.55,
        reasons: [{ id: 'infra_offline', ar: `${k[0]} "${nm}" (${g.ip}) انقطعت عن الشبكة منذ أكثر من ساعتين. تأكد من الكهرباء والكابل، وأن أحداً لم يفصلها.`, en: `${k[1]} "${nm}" (${g.ip}) has been off the network for over 2 hours. Check its power and cable, and that nobody unplugged it.` }],
        excerpt: { device: nm, kind: 'infra_offline', ip: g.ip, last_seen: g.arp_seen } });
    }
  };
  const discoverTick = setInterval(() => infraWatch().catch((e) => console.error('[aman] discover', e)), 30 * 60000); discoverTick.unref();
  setTimeout(() => infraWatch().catch(() => {}), 15000).unref();
  const usageTick = setInterval(() => { try { controls.tick(); } catch (e) { console.error('[aman] usage', e); } }, 20000);
  const jobs = setInterval(() => S.scheduledJobs().catch((e) => console.error('[aman] jobs', e)), 3600000);
  // The offline/tamper watch needs the home network to use AMAN's DNS (port 53 + router setting);
  // otherwise devices never show up and every paired device would raise a false alarm.
  const watchOn = process.env.AMAN_OFFLINE_WATCH ? process.env.AMAN_OFFLINE_WATCH === 'true' : config.dns.enabled && config.dns.publicPort === 53;
  if (!watchOn) console.log('[aman] offline watch off: network DNS is not on port 53 (set AMAN_OFFLINE_WATCH=true to force)');
  const watch = setInterval(() => watchOn && S.checkOfflineDevices(Date.now(), portal.settings().offline_hours).catch((e) => console.error('[aman] watch', e)), 10 * 60000);
  watch.unref();
  // escalate serious unacknowledged alerts to all parents (incl. a second parent)
  const escal = setInterval(() => { const m = portal.settings().escalate_minutes; if (m > 0) S.checkEscalations(Date.now(), m).catch((e) => console.error('[aman] escalate', e)); }, 2 * 60000);
  escal.unref();
  setTimeout(() => S.scheduledJobs().catch((e) => console.error('[aman] jobs', e)), 5000).unref();
  [flush, hb, jobs, usageTick].forEach((t) => t.unref());
  // Self-health watchdog (Batch 4.1): every 5 min refresh the AI status cache and, if a CORE
  // component (the DNS filter) is down, raise one alert per outage — deduped until it recovers.
  let healthDown = false;
  const healthTick = async () => {
    lastOllamaOk = (await ollama.status().catch(() => ({ ok: false }))).ok;
    const h = ops.health({ dnsState, ollamaOk: lastOllamaOk, whisper: audio.available() });
    if (!h.ok && !healthDown) {
      healthDown = true;
      const fid = db.get('SELECT id FROM families ORDER BY id LIMIT 1')?.id;
      if (fid) S.createAlert({ familyId: fid, childId: null, source: 'device', platform: 'network', category: 'security', severity: 'high', score: 0.8,
        reasons: [{ id: 'system_down', ar: `توقف جزء أساسي من الحماية: ${h.down.join('، ')}. أعد تشغيل الخدمة على اللابتوب: systemctl --user restart aman-ai`, en: `A core protection component is down: ${h.down.join(', ')}. Restart the service on the laptop: systemctl --user restart aman-ai` }],
        excerpt: { kind: 'system_down', down: h.down } }).catch(() => {});
    } else if (h.ok) { healthDown = false; }
  };
  setTimeout(healthTick, 30000).unref(); setInterval(healthTick, 5 * 60000).unref();
  // daily threat / ad lists
  const feedsAuto = process.env.AMAN_FEEDS_AUTO !== '0';
  const feedTick = () => feedsAuto && ng.updateFeeds(blocklist).catch((e) => console.error('[aman] feeds', e.message));
  setTimeout(feedTick, 60000).unref(); setInterval(feedTick, 6 * 3600000).unref();
  // router impersonation watch (every 2 minutes)
  const gwFid = () => db.get('SELECT id FROM families ORDER BY id LIMIT 1')?.id;
  let gwLast = '';
  setInterval(() => {
    try {
      const f = ng.checkGateway(gatewayIp(), lan.neighbours()); const fid = gwFid();
      if (!f || !fid) { gwLast = ''; return; }
      const sig = f.kind + f.mac + (f.others || []).join(); if (sig === gwLast) return; gwLast = sig;
      const ar = f.kind === 'mac_shared' ? `جهاز (${f.others.join('، ')}) يحمل نفس عنوان الراوتر ${f.gw}. هذا علامة انتحال (ARP spoofing): أحد يحاول يمرر نت البيت عبر جهازه. افصل الجهاز وغيّر كلمة سر الواي فاي.` : `عنوان الراوتر ${f.gw} تغيّر (${f.was} ← ${f.mac}). إذا ما غيّرت الراوتر، ممكن أحد يدّعي إنه الراوتر. أعد تشغيل الراوتر وغيّر كلمة سر الواي فاي.`;
      const en = f.kind === 'mac_shared' ? `A device (${f.others.join(', ')}) carries the router's address ${f.gw}. This is a sign of ARP spoofing: someone may be routing the home's traffic through their device. Unplug it and change the Wi-Fi password.` : `The router ${f.gw} hardware address changed (${f.was} → ${f.mac}). If you did not replace the router, something may be pretending to be it. Restart the router and change the Wi-Fi password.`;
      S.createAlert({ familyId: fid, childId: null, source: 'device', platform: 'network', category: 'security', severity: 'high', score: 0.8, reasons: [{ id: 'gw_' + f.kind, ar, en }], excerpt: { device: f.gw, kind: 'gw_' + f.kind, ip: f.gw, last_seen: Date.now() } }).catch(() => {});
    } catch (e) { console.error('[aman] gateway watch', e.message); }
  }, 120000).unref();
  // internet monitor (every minute): a lookup through the upstream resolver
  if (process.env.AMAN_NET_MONITOR !== '0') {
    const probe = new (require('node:dns').promises.Resolver)({ timeout: 4000, tries: 1 });
    try { probe.setServers([config.dns.upstream]); } catch { /* keep system resolvers */ }
    setInterval(async () => {
      const t0 = Date.now(); let ok = true;
      try { await probe.resolve4('one.one.one.one'); } catch { ok = false; }
      const ev = ng.noteCheck(ok, Date.now() - t0); const fid = gwFid();
      if (!ev || !fid) return;
      if (ev.event === 'down') notify.publish(fid, { type: 'netstatus', online: false, since: ev.since });
      else {
        fam.note(fid, null, 'outage', String(ev.minutes));
        notify.publish(fid, { type: 'netstatus', online: true, minutes: ev.minutes });
        notify.pushExternal({ title: 'AMAN', message: `انقطع الإنترنت ${ev.minutes} دقيقة ورجع / internet was down ${ev.minutes} min`, severity: 'low', tags: ['globe_with_meridians'] });
      }
    }, 60000).unref();
  }

  return { server, port: addr.port, portalPort: portalServer?.address().port, dns: dnsHandle, blocklist, close: () => { server.close(); server.closeAllConnections?.(); portalServer?.close(); portalServer?.closeAllConnections?.(); dnsHandle?.close(); } };
}

if (require.main === module) {
  start().catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { start, parseConversation };
