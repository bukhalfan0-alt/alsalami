'use strict';
// Family life around the rules: day types (school day / weekend / holiday), Ramadan, prayer-time pauses,
// extra minutes a parent grants (rewards or a child's request), and a short activity log
// (new app first used, internet use after bedtime). Nothing here reads content.
const db = require('./db');

const TZ = 'Asia/Dubai';
const dayOf = (ts = Date.now()) => new Date(ts).toLocaleDateString('en-CA', { timeZone: TZ });
const hmOf = (ts = Date.now()) => new Date(ts).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const weekdayOf = (ts = Date.now()) => new Date(ts).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' }); // Mon..Sun

// ── schedule settings ──
const DEFAULT_SCHEDULE = {
  vacation: false,                  // school holiday: weekend limits every day, no study window
  ramadan: false, ramadan_shift: 60, // Ramadan: bedtime starts later by this many minutes
  prayer: { on: false, minutes: 15, fajr: false }, // pause games at each prayer time (Dubai)
  late_alerts: true,                // tell the parent when a child's device is used after bedtime
  new_app_alerts: true,             // tell the parent the first time a child uses an app or game
  lat: 25.2048, lng: 55.2708,       // Dubai; prayer times are computed locally
};
let schedCache = null;
function schedule() {
  if (schedCache) return schedCache;
  const row = db.get("SELECT value FROM settings WHERE key = 'schedule'");
  const v = row ? JSON.parse(row.value) : {};
  schedCache = { ...DEFAULT_SCHEDULE, ...v, prayer: { ...DEFAULT_SCHEDULE.prayer, ...(v.prayer || {}) } };
  return schedCache;
}
function setSchedule(b) {
  const cur = schedule();
  const num = (x, lo, hi, d) => { const n = Number(x); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
  const p = b.prayer || {};
  const next = {
    vacation: b.vacation !== undefined ? Boolean(b.vacation) : cur.vacation,
    ramadan: b.ramadan !== undefined ? Boolean(b.ramadan) : cur.ramadan,
    ramadan_shift: b.ramadan_shift !== undefined ? num(b.ramadan_shift, 0, 240, 60) : cur.ramadan_shift,
    prayer: { on: p.on !== undefined ? Boolean(p.on) : cur.prayer.on, minutes: p.minutes !== undefined ? num(p.minutes, 5, 60, 15) : cur.prayer.minutes, fajr: p.fajr !== undefined ? Boolean(p.fajr) : cur.prayer.fajr },
    late_alerts: b.late_alerts !== undefined ? Boolean(b.late_alerts) : cur.late_alerts,
    new_app_alerts: b.new_app_alerts !== undefined ? Boolean(b.new_app_alerts) : cur.new_app_alerts,
    lat: cur.lat, lng: cur.lng,
  };
  db.run("INSERT INTO settings (key, value) VALUES ('schedule', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(next));
  schedCache = next;
  return next;
}

// UAE weekend is Saturday and Sunday.
const isWeekend = (ts = Date.now()) => ['Sat', 'Sun'].includes(weekdayOf(ts));
/** 'holiday' | 'weekend' | 'school' */
function dayType(ts = Date.now()) { if (schedule().vacation) return 'holiday'; return isWeekend(ts) ? 'weekend' : 'school'; }

// ── prayer times (UAE method: Fajr and Isha at 18.2°, Asr Shafi'i). Accurate to about ±2 minutes. ──
const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const fix = (a, b) => { a -= b * Math.floor(a / b); return a < 0 ? a + b : a; };
function sunPos(jd) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(rad(g)) + 0.020 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15;
  return { decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L)))), eqt: q / 15 - fix(RA, 24) };
}
function prayerTimes(dateStr = dayOf(), lat = schedule().lat, lng = schedule().lng, tz = 4) {
  const [y0, m0, d] = dateStr.split('-').map(Number);
  let y = y0, m = m0; if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  const jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5 - lng / (15 * 24);
  const mid = (t) => fix(12 - sunPos(jd + t).eqt, 24);
  const angleTime = (angle, t, ccw) => {
    const { decl } = sunPos(jd + t);
    const T = deg(Math.acos((-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(lat))) / (Math.cos(rad(decl)) * Math.cos(rad(lat))))) / 15;
    return mid(t) + (ccw ? -T : T);
  };
  const asrAngle = (t) => { const { decl } = sunPos(jd + t); return -deg(Math.atan(1 / (1 + Math.tan(rad(Math.abs(lat - decl)))))); };
  const raw = {
    fajr: angleTime(18.2, 5 / 24, true), dhuhr: mid(12 / 24), asr: angleTime(asrAngle(13 / 24), 13 / 24, false),
    maghrib: angleTime(0.833, 18 / 24, false), isha: angleTime(18.2, 18 / 24, false),
  };
  const out = {};
  for (const [k, h] of Object.entries(raw)) {
    const t = fix(h + tz - lng / 15, 24); const mins = Math.round(t * 60) % 1440;
    out[k] = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }
  return out;
}
const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const ptCache = new Map();
/** The prayer whose pause window covers now, or null. */
function prayerNow(ts = Date.now()) {
  const s = schedule();
  if (!s.prayer.on) return null;
  const day = dayOf(ts);
  let pt = ptCache.get(day); if (!pt) { pt = prayerTimes(day); ptCache.clear(); ptCache.set(day, pt); }
  const now = toMin(hmOf(ts));
  for (const [k, hm] of Object.entries(pt)) {
    if (k === 'fajr' && !s.prayer.fajr) continue;
    const st = toMin(hm); if (now >= st && now < st + s.prayer.minutes) return { prayer: k, at: hm, until: st + s.prayer.minutes };
  }
  return null;
}
function shiftHm(hm, minutes) { const m = (toMin(hm) + minutes + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }

// ── extra minutes (rewards and approved requests) ──
function bonusToday(childId, day = dayOf()) {
  if (!childId || typeof childId !== 'number') return 0;
  return db.get('SELECT COALESCE(SUM(minutes), 0) AS m FROM bonus WHERE child_id = ? AND day = ?', childId, day).m;
}
function grant(familyId, childId, minutes, reason, by) {
  const m = Math.round(Number(minutes));
  if (!Number.isInteger(m) || m < 5 || m > 240) throw Object.assign(new Error('invalid_minutes'), { status: 400, code: 'invalid_minutes' });
  db.run('INSERT INTO bonus (family_id, child_id, day, minutes, reason, by_user, created_at) VALUES (?,?,?,?,?,?,?)', familyId, childId, dayOf(), m, String(reason || '').slice(0, 60), by || null, Date.now());
  return { minutes: m, today: bonusToday(childId) };
}
function bonusLog(familyId, days = 14) {
  return db.all('SELECT child_id, day, minutes, reason, created_at FROM bonus WHERE family_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 100', familyId, Date.now() - days * 86400000);
}

// ── requests from a child ("more time", "homework done", "I read") ──
const REQ_KINDS = { more_time: 15, homework: 20, reading: 15, chores: 15 };
function request(familyId, childId, kind, note) {
  if (!REQ_KINDS[kind]) throw Object.assign(new Error('invalid_kind'), { status: 400, code: 'invalid_kind' });
  const open = db.get("SELECT COUNT(*) AS n FROM time_requests WHERE child_id = ? AND status = 'pending'", childId).n;
  if (open >= 3) throw Object.assign(new Error('too_many_requests'), { status: 429, code: 'too_many_requests' });
  const r = db.run("INSERT INTO time_requests (family_id, child_id, kind, minutes, note, status, created_at) VALUES (?,?,?,?,?,'pending',?)", familyId, childId, kind, REQ_KINDS[kind], String(note || '').slice(0, 120), Date.now());
  return db.get('SELECT * FROM time_requests WHERE id = ?', r.lastInsertRowid);
}
function requests(familyId, { childId = null, days = 7 } = {}) {
  return db.all(`SELECT * FROM time_requests WHERE family_id = ? ${childId ? 'AND child_id = ?' : ''} AND created_at > ? ORDER BY created_at DESC LIMIT 50`, ...[familyId, ...(childId ? [childId] : []), Date.now() - days * 86400000]);
}
function decide(familyId, id, approve, minutes, by) {
  const r = db.get("SELECT * FROM time_requests WHERE id = ? AND family_id = ?", id, familyId);
  if (!r) throw Object.assign(new Error('not_found'), { status: 404, code: 'not_found' });
  if (r.status !== 'pending') throw Object.assign(new Error('already_decided'), { status: 409, code: 'already_decided' });
  const m = minutes !== undefined ? Math.round(Number(minutes)) : r.minutes;
  if (approve) grant(familyId, r.child_id, m, 'req:' + r.kind, by);
  db.run('UPDATE time_requests SET status = ?, minutes = ?, decided_at = ? WHERE id = ?', approve ? 'approved' : 'declined', approve ? m : r.minutes, Date.now(), id);
  return db.get('SELECT * FROM time_requests WHERE id = ?', id);
}

// ── activity log ──
function note(familyId, childId, kind, detail, ip) {
  db.run('INSERT INTO activity (family_id, child_id, ip, kind, detail, created_at) VALUES (?,?,?,?,?,?)', familyId, childId || null, ip || null, kind, String(detail || '').slice(0, 120), Date.now());
}
function activity(familyId, days = 7) {
  return db.all('SELECT child_id, ip, kind, detail, created_at FROM activity WHERE family_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 60', familyId, Date.now() - days * 86400000);
}
/** First time this child (or device) uses an app: true once. */
function firstUse(key, appId) {
  const r = db.run('INSERT OR IGNORE INTO child_apps (who, app, first_seen) VALUES (?,?,?)', key, appId, Date.now());
  return r.changes > 0;
}
const lateSeen = new Map();
/** Once per device per night. */
function lateOnce(ip, ts = Date.now()) {
  const night = dayOf(ts - 12 * 3600000); // a night belongs to the evening it started
  if (lateSeen.get(ip) === night) return false;
  lateSeen.set(ip, night); if (lateSeen.size > 2000) lateSeen.clear();
  return true;
}

// ── how a child's week went: alerts by kind over the last 4 weeks ──
function moodTrend(familyId, childId, now = Date.now()) {
  const W = 7 * 86400000; const weeks = [];
  for (let i = 3; i >= 0; i--) {
    const from = now - (i + 1) * W, to = now - i * W;
    const rows = db.all("SELECT category, COUNT(*) AS n FROM alerts WHERE family_id = ? AND child_id = ? AND created_at >= ? AND created_at < ? AND source != 'dns' GROUP BY category", familyId, childId, from, to);
    const by = Object.fromEntries(rows.map((r) => [r.category, r.n]));
    weeks.push({ from, to, bullying: (by.bullying || 0) + (by.threat || 0), selfharm: by.selfharm || 0, grooming: (by.grooming || 0) + (by.sextortion || 0) + (by.harassment || 0), total: rows.reduce((s, r) => s + r.n, 0) });
  }
  const late = db.get("SELECT COUNT(*) AS n FROM activity WHERE family_id = ? AND child_id = ? AND kind = 'late_night' AND created_at > ?", familyId, childId, now - W).n;
  const last = weeks[3], prev = weeks[2];
  let level = 'calm';
  if (last.selfharm > 0 || last.grooming > 0) level = 'talk_now';
  else if (last.bullying >= 2 || (last.bullying > 0 && prev.bullying > 0) || late >= 3) level = 'check_in';
  return { weeks, late_nights: late, level };
}

/** The next prayer today (for the family screen), or null after Isha. */
function nextPrayer(ts = Date.now()) {
  const pt = prayerTimes(dayOf(ts)); const now = toMin(hmOf(ts));
  for (const [k, hm] of Object.entries(pt)) if (toMin(hm) > now) return { prayer: k, at: hm };
  return null;
}
// Behaviour-change detection (idea 6): a sudden shift in a child's own pattern over the last few
// days vs their 2-week baseline — a screen-time jump, new late-night use, or newly-tried apps.
// Returns plain, non-judgemental change lines; `strong` flags a shift worth a gentle check-in.
function behaviorShift(familyId, childId, now = Date.now()) {
  const D = 86400000; const changes = [];
  let ips = [];
  try { ips = require('./controls').ipsOfChild(childId); } catch { ips = []; }
  if (ips.length) {
    const ph = ips.map(() => '?').join(',');
    const days = (from, to) => db.all(`SELECT day, SUM(minutes) AS m FROM usage WHERE ip IN (${ph}) AND day >= ? AND day < ? GROUP BY day`, ...ips, dayOf(from), dayOf(to));
    const recent = days(now - 3 * D, now + D); // last 3 days incl. today
    const base = days(now - 17 * D, now - 3 * D); // prior 14 days
    const recAvg = recent.length ? recent.reduce((a, r) => a + r.m, 0) / recent.length : 0;
    const baseAvg = base.length ? base.reduce((a, r) => a + r.m, 0) / base.length : 0;
    if (baseAvg >= 15 && recAvg >= baseAvg * 2 && recAvg - baseAvg >= 45) {
      changes.push({ id: 'screen_jump', strong: true, ar: `وقت الشاشة ارتفع من ~${Math.round(baseAvg)} إلى ~${Math.round(recAvg)} دقيقة باليوم`, en: `Screen time rose from ~${Math.round(baseAvg)} to ~${Math.round(recAvg)} min/day` });
    } else if (baseAvg >= 60 && recent.length >= 2 && recAvg <= baseAvg * 0.35) {
      changes.push({ id: 'screen_drop', strong: false, ar: `انخفاض واضح في وقت الشاشة (من ~${Math.round(baseAvg)} إلى ~${Math.round(recAvg)} دقيقة)`, en: `Notable drop in screen time (from ~${Math.round(baseAvg)} to ~${Math.round(recAvg)} min)` });
    }
  }
  const late = db.get("SELECT COUNT(*) AS n FROM activity WHERE family_id = ? AND child_id = ? AND kind = 'late_night' AND created_at > ?", familyId, childId, now - 3 * D).n;
  const lateBase = db.get("SELECT COUNT(*) AS n FROM activity WHERE family_id = ? AND child_id = ? AND kind = 'late_night' AND created_at >= ? AND created_at < ?", familyId, childId, now - 17 * D, now - 3 * D).n;
  if (late >= 2 && lateBase === 0) changes.push({ id: 'new_late', strong: true, ar: `سهر جديد على النت (${late} ليالٍ آخر 3 أيام) لم يكن معتاداً`, en: `New late-night use (${late} nights in 3 days), not usual before` });
  const apps = db.all("SELECT detail FROM activity WHERE family_id = ? AND child_id = ? AND kind = 'new_app' AND created_at > ?", familyId, childId, now - 3 * D).map((r) => r.detail);
  if (apps.length >= 2) changes.push({ id: 'new_apps', strong: false, ar: `جرّب تطبيقات جديدة: ${apps.slice(0, 4).join('، ')}`, en: `Tried new apps: ${apps.slice(0, 4).join(', ')}` });
  return { child_id: childId, changes, strong: changes.some((c) => c.strong) };
}

module.exports = { nextPrayer, schedule, setSchedule, dayType, isWeekend, prayerTimes, prayerNow, shiftHm, bonusToday, grant, bonusLog, request, requests, decide, note, activity, firstUse, lateOnce, moodTrend, behaviorShift, REQ_KINDS, dayOf, hmOf, DEFAULT_SCHEDULE, _reset: () => { schedCache = null; ptCache.clear(); lateSeen.clear(); } };
