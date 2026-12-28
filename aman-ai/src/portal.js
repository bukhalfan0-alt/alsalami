'use strict';
// Network consent portal ("captive portal").
// When enabled, any device on the home network that has not accepted the monitoring notice gets
// every DNS name answered with this server's address, so its browser / OS "Sign in to network"
// screen opens the AMAN consent page. After the person accepts, DNS works normally (filtered).
// This is transparent by design: nobody is monitored without first seeing what is monitored.
const os = require('node:os');
const config = require('./config');
const db = require('./db');

const POLICY_VERSION = '2026-12-v1';
const DAY = 86400000;

function detectServerIp() {
  if (config.portal.ip) return config.portal.ip;
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) return a.address;
    }
  }
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return '127.0.0.1';
}
const SERVER_IP = detectServerIp();
const LOCAL_IPS = new Set(['127.0.0.1', '::1', SERVER_IP, ...Object.values(os.networkInterfaces()).flat().map((a) => a && a.address).filter(Boolean)]);

// ─── settings (global, stored in DB) ───────────────────────────────
const DEFAULTS = { enabled: false, consent_days: 30, offline_hours: 24, safe_search: true, block_bypass: true, new_device_alerts: false, protect_since: null, escalate_minutes: 30, help_contact: '', guest_until: 0, travel_until: 0, region: '' };
let cache = null;
/** One-time hardening: turn SafeSearch + bypass-blocking ON for existing installs so protection
 *  actually bites (devices can't skip the filter via encrypted DNS / Private Relay). Parents can
 *  still turn either off from the Network page. Runs once, guarded by a flag in the settings row. */
function ensureProtectionDefaults() {
  const s = settings();
  if (s._hardened_v1) return;
  const next = { ...s, safe_search: true, block_bypass: true, _hardened_v1: true };
  db.run("INSERT INTO settings (key, value) VALUES ('portal', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(next));
  cache = next;
}
function settings() {
  if (cache) return cache;
  const row = db.get("SELECT value FROM settings WHERE key = 'portal'");
  cache = { ...DEFAULTS, ...(row ? JSON.parse(row.value) : {}) };
  return cache;
}
function updateSettings(patch) {
  const next = { ...settings() };
  if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
  for (const k of ['safe_search', 'block_bypass', 'new_device_alerts']) if (patch[k] !== undefined) next[k] = Boolean(patch[k]);
  if (next.new_device_alerts && !settings().new_device_alerts) next.protect_since = Date.now(); // learning period starts
  if (patch.consent_days !== undefined) {
    const d = Number(patch.consent_days);
    if (!Number.isInteger(d) || d < 1 || d > 365) throw Object.assign(new Error('invalid_consent_days'), { status: 400, code: 'invalid_consent_days' });
    next.consent_days = d;
  }
  if (patch.offline_hours !== undefined) {
    const h = Number(patch.offline_hours);
    if (!Number.isInteger(h) || h < 1 || h > 720) throw Object.assign(new Error('invalid_offline_hours'), { status: 400, code: 'invalid_offline_hours' });
    next.offline_hours = h;
  }
  if (patch.escalate_minutes !== undefined) {
    const m = Number(patch.escalate_minutes);
    if (!Number.isInteger(m) || m < 0 || m > 1440) throw Object.assign(new Error('invalid_escalate_minutes'), { status: 400, code: 'invalid_escalate_minutes' });
    next.escalate_minutes = m; // 0 = disabled
  }
  if (patch.help_contact !== undefined) {
    // Phone number, email, or an explicit tel:/mailto:/https: link only — never a javascript:/data:
    // scheme that would become a clickable trap in the child's view.
    const hc = String(patch.help_contact || '').trim().slice(0, 64);
    next.help_contact = (hc === '' || /^[+\d][\d\s()-]{3,}$/.test(hc) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hc) || /^(tel:|mailto:|https:\/\/)/i.test(hc)) ? hc : '';
  }
  if (patch.region !== undefined) next.region = String(patch.region || '').slice(0, 48); // coarse area only (e.g. an emirate) — no address
  if (patch.guest_until !== undefined) {
    const g = Number(patch.guest_until);
    if (!Number.isFinite(g) || g < 0 || g > Date.now() + 7 * 86400000) throw Object.assign(new Error('invalid_guest_until'), { status: 400, code: 'invalid_guest_until' });
    next.guest_until = Math.round(g);
  }
  if (patch.travel_until !== undefined) {
    const v = Number(patch.travel_until);
    if (!Number.isFinite(v) || v < 0 || v > Date.now() + 90 * 86400000) throw Object.assign(new Error('invalid_travel_until'), { status: 400, code: 'invalid_travel_until' });
    next.travel_until = Math.round(v);
  }
  db.run("INSERT INTO settings (key, value) VALUES ('portal', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(next));
  cache = next; allowCache.clear();
  return next;
}

// ─── consent lookup (cached 10 s per IP) ───────────────────────────
const allowCache = new Map();
const cleanIp = (ip) => String(ip || '').replace(/^::ffff:/, '');

function activeConsent(ip) {
  return db.get('SELECT * FROM consents WHERE ip = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1', cleanIp(ip), Date.now());
}

function guestActive() { return settings().guest_until > Date.now(); }
// Travel mode: force the strict safe profile (safe search + bypass blocking) on EVERY device,
// whoever it belongs to — for hotel/airport networks and when the family is away.
function travelActive() { return settings().travel_until > Date.now(); }
function isAllowed(rawIp) {
  if (!settings().enabled) return true;
  if (guestActive()) return true; // guest window: auto-admit everyone (still filtered), no captive portal
  const ip = cleanIp(rawIp);
  if (LOCAL_IPS.has(ip) || config.portal.exempt.includes(ip)) return true;
  const c = allowCache.get(ip);
  if (c && Date.now() - c.t < 10000) return c.ok;
  const ok = Boolean(activeConsent(ip));
  allowCache.set(ip, { ok, t: Date.now() });
  return ok;
}

// Devices seen on the network that have NOT consented (memory only: IP, last seen, query count — no domains)
const pending = new Map();
function notePending(rawIp) {
  const ip = cleanIp(rawIp);
  const p = pending.get(ip) || { ip, first_seen: Date.now(), queries: 0 };
  p.last_seen = Date.now(); p.queries++;
  pending.set(ip, p);
  if (pending.size > 2000) pending.delete(pending.keys().next().value);
}
function pendingList() {
  const cutoff = Date.now() - DAY;
  return [...pending.values()].filter((p) => p.last_seen > cutoff && !activeConsent(p.ip)).sort((a, b) => b.last_seen - a.last_seen).slice(0, 100);
}

function recordConsent({ familyId, ip, kind = 'consent', name, role, childId = null, userAgent }) {
  const now = Date.now();
  const clean = cleanIp(ip);
  // a new consent replaces any older one for the same address
  db.run('UPDATE consents SET revoked_at = ? WHERE ip = ? AND revoked_at IS NULL', now, clean);
  // exempt devices and a parent's consent for a minor's device last until revoked
  const days = kind === 'exempt' || kind === 'parent' ? 3650 : settings().consent_days;
  const r = db.run('INSERT INTO consents (family_id, ip, kind, name, role, child_id, user_agent, policy_version, accepted_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    familyId, clean, kind, name || null, role || null, childId, userAgent ? String(userAgent).slice(0, 200) : null, POLICY_VERSION, now, now + days * DAY);
  allowCache.delete(clean); pending.delete(clean);
  return Number(r.lastInsertRowid);
}
function revoke(id, familyId) {
  const row = db.get('SELECT ip FROM consents WHERE id = ? AND family_id = ?', id, familyId);
  if (!row) return false;
  db.run('UPDATE consents SET revoked_at = ? WHERE id = ?', Date.now(), id);
  allowCache.delete(row.ip);
  return true;
}

module.exports = { POLICY_VERSION, SERVER_IP, settings, updateSettings, ensureProtectionDefaults, isAllowed, guestActive, travelActive, activeConsent, notePending, pendingList, recordConsent, revoke, cleanIp };
