'use strict';
// Demo / presentation mode: seed a realistic but entirely synthetic dataset so the system can be
// shown full and alive without exposing a real family. Every row is flagged demo=1 and clear()
// removes only those rows — real children, devices and alerts are never touched.
const db = require('./db');
const S = require('./service');

const CHILDREN = [
  { name: 'عبيد', username: 'demo_obaid', age: 11, avatar: '👦', sensitivity: 'balanced' },
  { name: 'حمدان', username: 'demo_hamdan', age: 14, avatar: '🧑', sensitivity: 'high' },
  { name: 'شيخة', username: 'demo_shaikha', age: 8, avatar: '👧', sensitivity: 'high' },
];

// Synthetic home devices: family gear + network/infra so the separate protected group is visible.
const DEVICES = [
  { ip: '192.168.1.41', name: 'جوال عبيد', vendor: 'Apple', who: 0, q: 5200 },
  { ip: '192.168.1.42', name: 'آيباد عبيد', vendor: 'Apple', who: 0, q: 3100 },
  { ip: '192.168.1.43', name: 'جوال حمدان', vendor: 'Samsung', who: 1, q: 6700 },
  { ip: '192.168.1.44', name: 'بلايستيشن 5', vendor: 'Sony', who: 1, q: 2400 },
  { ip: '192.168.1.45', name: 'آيباد شيخة', vendor: 'Apple', who: 2, q: 900 },
  { ip: '192.168.1.90', name: 'كاميرا المدخل', vendor: 'Hangzhou Hikvision', who: null, q: 120 },
  { ip: '192.168.1.91', name: 'سويتش الصالة', vendor: 'TP-Link', who: null, q: 40 },
  { ip: '192.168.1.92', name: 'فيش ذكي', vendor: 'Tuya Smart', who: null, q: 60 },
];

// A spread of alerts across categories, severities, ages — some already reviewed (for the metrics).
// daysAgo/hoursAgo place them across the week; status 'resolved'/'ack' with acked set feeds response time.
function alertPlan() {
  return [
    { who: 0, cat: 'grooming', sev: 'critical', platform: 'discord', sender: 'x_gamer_2011', days: 0, hours: 2, status: 'new', text: 'لا تخبر أهلك، أرسل لي صورتك وبنكمل اللعب سوا' },
    { who: 0, cat: 'grooming', sev: 'high', platform: 'discord', sender: 'x_gamer_2011', days: 1, hours: 5, status: 'ack', ackMin: 22, text: 'وش رقمك؟ نتكلم على طول بعيد عن هنا' },
    { who: 1, cat: 'bullying', sev: 'high', platform: 'manual', sender: 'زميل', days: 1, hours: 3, status: 'resolved', ackMin: 40, text: 'بنضربك بكرة في المدرسة وما حد بيحميك' },
    { who: 1, cat: 'extremism', sev: 'critical', platform: 'web', sender: 'قناة', days: 2, hours: 6, status: 'ack', ackMin: 15, text: 'انضم لنا، هذا هو الطريق الصحيح للجهاد' },
    { who: 2, cat: 'adult', sev: 'high', platform: 'dns', sender: null, days: 2, hours: 1, status: 'resolved', ackMin: 8, text: 'محاولة دخول موقع للكبار (حُظر تلقائياً)' },
    { who: 1, cat: 'drugs', sev: 'medium', platform: 'web', sender: null, days: 3, hours: 4, status: 'resolved', ackMin: 55, text: 'بحث عن طريقة شراء حبوب بدون وصفة' },
    { who: 0, cat: 'selfharm', sev: 'high', platform: 'manual', sender: 'صديق', days: 4, hours: 2, status: 'ack', ackMin: 30, text: 'أحس إني تعبان وما ودي أعيش' },
    { who: 2, cat: 'scam', sev: 'medium', platform: 'roblox', sender: 'free_robux_now', days: 5, hours: 7, status: 'resolved', ackMin: 12, text: 'اضغط الرابط وتاخذ روبكس مجاني، بس لا تقول لأحد' },
  ];
}

function isActive(familyId) {
  return Boolean(db.get('SELECT 1 FROM users WHERE family_id = ? AND demo = 1 LIMIT 1', familyId));
}

function clear(familyId) {
  const kids = db.all('SELECT id FROM users WHERE family_id = ? AND demo = 1', familyId).map((r) => r.id);
  for (const id of kids) db.run('DELETE FROM sessions WHERE user_id = ?', id);
  db.run('DELETE FROM alerts WHERE family_id = ? AND demo = 1', familyId);
  db.run('DELETE FROM offenders WHERE family_id = ? AND demo = 1', familyId);
  db.run('DELETE FROM lan_clients WHERE demo = 1 AND ip LIKE ?', '192.168.1.%'); // demo IPs only
  db.run('DELETE FROM usage WHERE ip LIKE ?', '192.168.1.4%');
  db.run('DELETE FROM users WHERE family_id = ? AND demo = 1', familyId);
  return { cleared: kids.length };
}

async function seed(familyId) {
  clear(familyId); // idempotent: never stack two demo datasets
  const C = require('./crypto');
  const now = Date.now();
  // children
  const kidIds = CHILDREN.map((c) => {
    const r = db.run("INSERT INTO users (family_id, role, name, username, secret_hash, age, avatar, sensitivity, lang, created_at, demo) VALUES (?,?,?,?,?,?,?,?,?,?,1)",
      familyId, 'child', c.name, c.username, C.hashSecret('0000'), c.age, c.avatar, c.sensitivity, 'ar', now);
    return Number(r.lastInsertRowid);
  });
  // devices + a little usage today so time charts aren't empty
  const today = S.dayKey(now);
  DEVICES.forEach((d) => {
    db.run("INSERT OR REPLACE INTO lan_clients (ip, first_seen, last_seen, queries, name, child_id, vendor, demo) VALUES (?,?,?,?,?,?,?,1)",
      d.ip, now - 30 * 86400000, now - 1800000, d.q, d.name, d.who == null ? null : kidIds[d.who], d.vendor);
    if (d.who != null) for (const [app, mins] of [['game', 60 + (d.q % 40)], ['social', 25 + (d.q % 20)], ['video', 30]]) {
      db.run('INSERT OR REPLACE INTO usage (ip, day, app, minutes) VALUES (?,?,?,?)', d.ip, today, app, mins);
    }
  });
  // alerts (direct insert: controlled time/status, encrypted excerpt, no external push during a demo)
  let madeAlerts = 0; const offenderByKid = {};
  for (const a of alertPlan()) {
    const cid = kidIds[a.who];
    const ts = now - a.days * 86400000 - a.hours * 3600000;
    const acked = a.ackMin ? ts + a.ackMin * 60000 : null;
    const reasons = JSON.stringify([a.cat]);
    const r = db.run(`INSERT INTO alerts (family_id, child_id, source, platform, category, severity, score, reasons, excerpt_enc, created_at, status, acked_at, demo)
                      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    familyId, cid, a.platform === 'dns' ? 'dns' : (a.platform === 'manual' ? 'manual' : 'chat'), a.platform, a.cat, a.sev,
    a.sev === 'critical' ? 0.95 : a.sev === 'high' ? 0.8 : 0.55, reasons,
    S.enc(familyId, a.sender ? `${a.sender}: ${a.text}` : a.text, 'excerpt'), ts, a.status, acked);
    madeAlerts++;
    // repeat-offender cluster: the same Discord account across two of عبيد's alerts
    if (a.sender && a.platform === 'discord') {
      const key = a.platform + '|' + a.sender;
      db.run(`INSERT INTO offenders (family_id, kind, ident_hash, label_enc, platform, category, severity, child_id, alert_id, ts, demo)
              VALUES (?,?,?,?,?,?,?,?,?,?,1)`,
      familyId, 'account', C.sha256(key), S.enc(familyId, a.sender, 'offender'), a.platform, a.cat, a.sev, cid, Number(r.lastInsertRowid), ts);
      offenderByKid[a.sender] = true;
    }
  }
  // one open SOS with a location, so the emergency screen is populated
  await S.sos({ familyId, child: db.get('SELECT * FROM users WHERE id = ?', kidIds[2]), message: 'أنا خايفة، فيه ولد غريب يكلمني', location: { lat: 24.4539, lng: 54.3773, accuracy: 25 } })
    .catch(() => {});
  db.run("UPDATE alerts SET demo = 1 WHERE family_id = ? AND source = 'sos' AND demo = 0", familyId);
  return { children: kidIds.length, devices: DEVICES.length, alerts: madeAlerts, offenders: Object.keys(offenderByKid).length };
}

module.exports = { seed, clear, isActive };
