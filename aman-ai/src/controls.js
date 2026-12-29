'use strict';
// Family internet rules per child (or for unassigned devices): bedtime, blocked apps, daily game limit;
// and approximate time online per device / app, counted from DNS activity (no content, no history of sites).
const db = require('./db');
const apps = require('./apps');
const ages = require('./agegroups');
const fam = require('./family');

const TZ = 'Asia/Dubai';
const dayOf = (ts = Date.now()) => new Date(ts).toLocaleDateString('en-CA', { timeZone: TZ });
const hmOf = (ts = Date.now()) => new Date(ts).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });

// ── rules ──
const DEFAULT_RULE = { bedtime: { on: false, from: '22:00', to: '06:00' }, blocked: [], game_limit: 0 };
let cache = null;
function all() {
  if (cache) return cache;
  const row = db.get("SELECT value FROM settings WHERE key = 'controls'");
  cache = row ? JSON.parse(row.value) : {};
  return cache;
}
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
function setRule(key, r) {
  if (!(key === 'default' || /^\d+$/.test(String(key)) || ages.ids.includes(key))) throw Object.assign(new Error('invalid_key'), { status: 400, code: 'invalid_key' });
  const b = r.bedtime || {};
  if (b.from !== undefined && !HM.test(b.from)) throw Object.assign(new Error('invalid_time'), { status: 400, code: 'invalid_time' });
  if (b.to !== undefined && !HM.test(b.to)) throw Object.assign(new Error('invalid_time'), { status: 400, code: 'invalid_time' });
  const lim = Number(r.game_limit ?? 0);
  if (!Number.isInteger(lim) || lim < 0 || lim > 1440) throw Object.assign(new Error('invalid_limit'), { status: 400, code: 'invalid_limit' });
  const blocked = [...new Set((Array.isArray(r.blocked) ? r.blocked : []).filter((id) => apps.byId(id)))];
  const limW = Number(r.game_limit_weekend ?? 0);
  if (!Number.isInteger(limW) || limW < 0 || limW > 1440) throw Object.assign(new Error('invalid_limit'), { status: 400, code: 'invalid_limit' });
  const st = r.study || {};
  if (st.from !== undefined && !HM.test(st.from)) throw Object.assign(new Error('invalid_time'), { status: 400, code: 'invalid_time' });
  if (st.to !== undefined && !HM.test(st.to)) throw Object.assign(new Error('invalid_time'), { status: 400, code: 'invalid_time' });
  const rule = { bedtime: { on: Boolean(b.on), from: b.from || DEFAULT_RULE.bedtime.from, to: b.to || DEFAULT_RULE.bedtime.to }, blocked, game_limit: lim,
    game_limit_weekend: limW, study: { on: Boolean(st.on), from: st.from || '16:00', to: st.to || '19:00' } };
  const next = { ...all(), [key]: rule };
  db.run("INSERT INTO settings (key, value) VALUES ('controls', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(next));
  cache = next;
  return rule;
}
const groupRule = (id) => all()[id] || ages.preset(id);

// ── whole-home app block: block an app for EVERY device at home (independent of child/age) ──
let hbCache = null;
function homeBlocked() {
  if (hbCache) return hbCache;
  const row = db.get("SELECT value FROM settings WHERE key = 'home_block'");
  hbCache = new Set(row ? JSON.parse(row.value) : []);
  return hbCache;
}
function setHomeBlocked(ids) {
  const clean = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => apps.byId(id)))];
  db.run("INSERT INTO settings (key, value) VALUES ('home_block', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(clean));
  hbCache = new Set(clean);
  return clean;
}
function clearRule(key) {
  const next = { ...all() }; delete next[key];
  db.run("INSERT INTO settings (key, value) VALUES ('controls', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(next));
  cache = next;
}
const ruleFor = (childId) => all()[childId ?? 'default'] || (childId ? all().default : null) || null;
/** Rule for one device: the group the parent put it in wins, then the child's own rule, then the default. */
function ruleForIp(ip) {
  const { child, grp } = whoIs(ip);
  if (grp === 'infra') return null;           // network gear: never paused or blocked by family rules
  if (grp && ages.byId(grp)) return groupRule(grp);
  return ruleFor(child);
}

function inWindow(hm, from, to) {
  return from <= to ? hm >= from && hm < to : hm >= from || hm < to; // window may cross midnight
}

// ── which child uses an address ──
const ipChildCache = new Map();
function whoIs(ip) {
  const c = ipChildCache.get(ip);
  if (c && Date.now() - c.at < 60000) return c;
  const d = db.get('SELECT child_id FROM devices WHERE ip = ? AND child_id IS NOT NULL ORDER BY last_seen DESC LIMIT 1', ip);
  const l = db.get('SELECT child_id, grp FROM lan_clients WHERE ip = ?', ip);
  const v = { child: d?.child_id ?? l?.child_id ?? null, grp: l?.grp || null, at: Date.now() };
  ipChildCache.set(ip, v);
  if (ipChildCache.size > 5000) ipChildCache.clear();
  return v;
}
const childOfIp = (ip) => whoIs(ip).child;
const isInfra = (ip) => whoIs(ip).grp === 'infra';
const forgetIp = (ip) => ipChildCache.delete(ip);
function ipsOfChild(childId) {
  return [...new Set([
    ...db.all('SELECT ip FROM devices WHERE child_id = ? AND ip IS NOT NULL', childId).map((r) => r.ip),
    ...db.all('SELECT ip FROM lan_clients WHERE child_id = ?', childId).map((r) => r.ip),
  ])];
}

// ── usage (minutes with activity) ──
// Each pending bucket is keyed by its own minute index, so a background flush (the 20 s
// usage tick) and an explicitly-timestamped noteUsage never misattribute each other's minutes.
let minute = Math.floor(Date.now() / 60000);
const actIp = new Map(); // "minuteIdx|ip" → queries in that minute
const actApp = new Set(); // "minuteIdx|ip|app" in that minute
function noteUsage(ip, domain, now = Date.now()) {
  const m = Math.floor(now / 60000);
  actIp.set(m + '|' + ip, (actIp.get(m + '|' + ip) || 0) + 1);
  const a = apps.appOf(domain);
  if (a) actApp.add(m + '|' + ip + '|' + a.id);
  flush(now); // writes out every completed minute; the current minute stays pending
}
function flush(now = Date.now()) {
  const cur = Math.floor(now / 60000);
  const add = (ip, app, midx) => db.run('INSERT INTO usage (ip, day, app, minutes) VALUES (?,?,?,1) ON CONFLICT(ip, day, app) DO UPDATE SET minutes = minutes + 1', ip, dayOf(midx * 60000), app);
  let changed = false;
  // a device counts as "online" in a minute with real activity (3+ lookups), not background pings
  for (const [k, n] of actIp) { const i = k.indexOf('|'); const midx = +k.slice(0, i); if (midx < cur) { if (n >= 3) add(k.slice(i + 1), '', midx); actIp.delete(k); changed = true; } }
  for (const k of actApp) { const [mi, ip, app] = k.split('|'); if (+mi < cur) { add(ip, app, +mi); actApp.delete(k); changed = true; } }
  minute = cur;
  if (changed) gameCache.clear();
}

const gameCache = new Map();
function gameMinutesToday(childId) {
  const c = gameCache.get(childId);
  if (c !== undefined) return c;
  const ips = typeof childId === 'string' && childId.startsWith('ip:') ? [childId.slice(3)] : childId ? ipsOfChild(childId) : [];
  const games = apps.APPS.filter((a) => a.type === 'game').map((a) => a.id);
  let total = 0;
  if (ips.length) {
    const rows = db.all(`SELECT ip, MAX(minutes) AS m FROM usage WHERE day = ? AND app IN (${games.map(() => '?').join(',')}) AND ip IN (${ips.map(() => '?').join(',')}) GROUP BY ip`, dayOf(), ...games, ...ips);
    // per device, overlapping games in the same minute are counted once by taking the busiest game
    total = rows.reduce((s, r) => s + r.m, 0);
  }
  gameCache.set(childId, total);
  return total;
}

// ── quick pauses: "pause the internet" or "study time" for a child, a device or every child at once ──
// key: child id, 'ip:<address>' or 'kids' (every device of a child or in a children's age group)
function pauses(now = Date.now()) {
  const row = db.get("SELECT value FROM settings WHERE key = 'pauses'");
  const all = row ? JSON.parse(row.value) : {};
  return Object.fromEntries(Object.entries(all).filter(([, p]) => p.until > now));
}
function setPause(key, mode, until) {
  if (!(key === 'kids' || /^\d+$/.test(String(key)) || /^ip:[0-9a-f.:]+$/i.test(String(key)))) throw Object.assign(new Error('invalid_key'), { status: 400, code: 'invalid_key' });
  const next = pauses();
  if (!until || until <= Date.now()) delete next[key];
  else {
    if (!['pause', 'focus', 'exam'].includes(mode)) throw Object.assign(new Error('invalid_mode'), { status: 400, code: 'invalid_mode' });
    next[key] = { mode, until: Math.min(until, Date.now() + 7 * 86400000), since: Date.now() };
  }
  db.run("INSERT INTO settings (key, value) VALUES ('pauses', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(next));
  pauseCache = { at: 0, v: null };
  return next[key] || null;
}
let pauseCache = { at: 0, v: null };
function activePause(ip, now = Date.now()) {
  if (now - pauseCache.at > 5000) pauseCache = { at: now, v: pauses(now) };
  const P = pauseCache.v;
  if (!Object.keys(P).length) return null;
  const { child, grp } = whoIs(ip);
  const kid = child || (grp && grp !== 'infra' && grp !== 'age_adult' && ages.byId(grp));
  const hit = [P['ip:' + ip], child ? P[String(child)] : null, kid ? P.kids : null].filter((p) => p && p.until > now);
  if (!hit.length) return null;
  return hit.find((p) => p.mode === 'pause') || hit[0];
}
const FOCUS_TYPES = new Set(['game', 'social', 'video']);
const EXAM_TYPES = new Set(['game', 'social', 'video', 'music', 'stream', 'shopping']);

/** DNS verdict from the family rules, or null. */
function verdict(domain, ip, now = Date.now()) {
  const child = childOfIp(ip);
  if (isInfra(ip)) return null;
  // whole-home block: parent switched this app off for the entire house, every device
  const hb = homeBlocked();
  if (hb.size) { const ha = apps.appOf(domain); if (ha && hb.has(ha.id)) return { blocked: true, category: 'app_blocked', app: ha.id }; }
  const pz = activePause(ip, now);
  if (pz?.mode === 'pause') return { blocked: true, category: 'paused' };
  if (pz?.mode === 'focus') { const a = apps.appOf(domain); if (a && FOCUS_TYPES.has(a.type)) return { blocked: true, category: 'focus', app: a.id }; }
  // exam mode: block every entertainment app (games, social, video, music, shopping); education and plain web stay open
  if (pz?.mode === 'exam') { const a = apps.appOf(domain); if (a && EXAM_TYPES.has(a.type)) return { blocked: true, category: 'exam', app: a.id }; }
  const r = ruleForIp(ip);
  if (!r) return null;
  const sch = fam.schedule();
  const hm = hmOf(now);
  if (r.bedtime?.on) {
    const from = sch.ramadan ? fam.shiftHm(r.bedtime.from, sch.ramadan_shift) : r.bedtime.from;
    if (inWindow(hm, from, r.bedtime.to)) return { blocked: true, category: 'bedtime' };
  }
  const a = apps.appOf(domain);
  if (!a) return null;
  if (r.blocked?.includes(a.id)) return { blocked: true, category: 'app_blocked', app: a.id };
  const type = fam.dayType(now);
  if (r.study?.on && type === 'school' && FOCUS_TYPES.has(a.type) && inWindow(hm, r.study.from, r.study.to)) return { blocked: true, category: 'study', app: a.id };
  if (a.type === 'game' && sch.prayer.on && fam.prayerNow(now)) return { blocked: true, category: 'prayer', app: a.id };
  const limit = type !== 'school' && r.game_limit_weekend > 0 ? r.game_limit_weekend : r.game_limit;
  if (a.type === 'game' && limit > 0 && gameMinutesToday(child || 'ip:' + ip) >= limit + fam.bonusToday(child)) return { blocked: true, category: 'time_limit', app: a.id };
  return null;
}

/** Usage summary for the dashboard: per device today, per app today, last 7 days per day. */
function usage(days = 7) {
  const since = dayOf(Date.now() - (days - 1) * 86400000);
  const today = dayOf();
  const rows = db.all('SELECT ip, day, app, minutes FROM usage WHERE day >= ? ORDER BY day', since);
  const per = new Map();
  for (const r of rows) {
    const d = per.get(r.ip) || { ip: r.ip, today: 0, apps_today: {}, days: {} };
    if (r.app === '') { d.days[r.day] = r.minutes; if (r.day === today) d.today = r.minutes; }
    else if (r.day === today) d.apps_today[r.app] = r.minutes;
    per.set(r.ip, d);
  }
  return { today, devices: [...per.values()].map((d) => ({ ...d, child_id: childOfIp(d.ip) })) };
}

function prune(keepDays = 90) { db.run('DELETE FROM usage WHERE day < ?', dayOf(Date.now() - keepDays * 86400000)); }

const effectiveLimit = (r, now = Date.now()) => (fam.dayType(now) !== 'school' && r?.game_limit_weekend > 0 ? r.game_limit_weekend : r?.game_limit || 0);
module.exports = { effectiveLimit, pauses, setPause, activePause, all, setRule, clearRule, groupRule, ruleFor, ruleForIp, isInfra, whoIs, verdict, noteUsage, flush, usage, gameMinutesToday, childOfIp, forgetIp, ipsOfChild, inWindow, dayOf, prune, homeBlocked, setHomeBlocked, DEFAULT_RULE };
/** Save the last minute even when no new lookups arrive (called every minute). */
module.exports.tick = (now = Date.now()) => { if (Math.floor(now / 60000) !== minute) flush(now); };
