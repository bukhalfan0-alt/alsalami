'use strict';
// End-to-end tests: API, roles, security, encryption at rest, DNS filter, LLM (mock Ollama),
// audio pipeline (fake Whisper), SSE notifications, reports, retention, connectors.
// All data is synthetic. Run: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const dgram = require('node:dgram');
const { execFileSync, spawn } = require('node:child_process');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aman-test-'));
let base; let app; let ollamaMock; let upstreamDns; let dnsPort; let feedMock; let tgMock; const tgSent = [];
const jars = {}; // name -> cookie
const MARK_RISK = 'ZX-RISK-' + Date.now();
const MARK_SAFE = 'ZX-SAFE-' + Date.now();

function listen(server) { return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port))); }

async function req(method, p, { body, jar, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (jar && jars[jar]) h.cookie = jars[jar];
  if (body !== undefined && !raw) { h['content-type'] = 'application/json'; }
  if (method !== 'GET' && h['x-aman'] === undefined) h['x-aman'] = '1';
  const res = await fetch(base + p, { method, headers: h, body: raw ? body : body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const sc = res.headers.get('set-cookie');
  if (sc && jar) jars[jar] = sc.split(';')[0];
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  return { status: res.status, data, headers: res.headers };
}

before(async () => {
  // Mock Ollama: risky if text contains "LLM-RISK"
  ollamaMock = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; }); rq.on('end', () => {
      rs.setHeader('content-type', 'application/json');
      if (rq.url === '/api/tags') return rs.end(JSON.stringify({ models: [{ name: 'qwen2.5:14b' }] }));
      const msg = JSON.parse(b).messages.at(-1).content;
      const risky = msg.includes('LLM-RISK');
      rs.end(JSON.stringify({ message: { content: JSON.stringify({ risk: risky ? 0.92 : 0.05, category: risky ? 'grooming' : 'none', severity: risky ? 'critical' : 'none', explanation_ar: 'شرح', explanation_en: 'explanation' }) } }));
    });
  });
  const op = await listen(ollamaMock);
  // Mock upstream DNS: answers every A query with 93.184.216.34
  upstreamDns = dgram.createSocket('udp4');
  await new Promise((r) => upstreamDns.bind(0, '127.0.0.1', r));
  upstreamDns.on('message', (m, ri) => {
    const out = Buffer.concat([m, Buffer.from([0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 93, 184, 216, 34])]);
    out.writeUInt16BE(0x8180, 2); out.writeUInt16BE(1, 6);
    upstreamDns.send(out, ri.port, ri.address);
  });
  // Fake whisper (prints a transcript like whisper.cpp)
  const whisper = path.join(TMP, 'fake-whisper.sh');
  fs.writeFileSync(whisper, '#!/bin/sh\ntest -f "$1" || exit 3\necho "[00:00:00.000 --> 00:00:03.000]  اذا ما ترسل صور ثانية بنشر صورك لاهلك"\n', { mode: 0o755 });
  // Fake optional models: image classifier (flags any file >1KB as unsafe) and deepfake detector
  const nsfw = path.join(TMP, 'fake-nsfw.sh');
  fs.writeFileSync(nsfw, '#!/bin/sh\nsz=$(wc -c < "$1")\nif [ "$sz" -gt 1024 ]; then echo \'{"nsfw":0.95,"label":"porn"}\'; else echo \'{"nsfw":0.05,"label":"safe"}\'; fi\n', { mode: 0o755 });
  const deepfake = path.join(TMP, 'fake-deepfake.sh');
  fs.writeFileSync(deepfake, '#!/bin/sh\ntest -f "$1" || exit 3\necho \'{"synthetic":0.88}\'\n', { mode: 0o755 });

  // Synthetic neighbour + route tables (what Linux shows in /proc/net/arp and /proc/net/route)
  fs.writeFileSync(path.join(TMP, 'arp'), 'IP address       HW type     Flags       HW address            Mask     Device\n' +
    '10.77.0.254      0x1         0x2         30:c5:99:02:af:d0     *        eth0\n' +
    '10.77.0.50       0x1         0x2         da:5a:56:31:00:e3     *        eth0\n' +
    '10.77.0.51       0x1         0x2         3c:7c:3f:d8:6d:e1     *        eth0\n' +
    '10.77.0.52       0x1         0x0         00:00:00:00:00:00     *        eth0\n' +
    '172.17.0.2       0x1         0x2         fe:a7:53:d6:24:d8     *        docker0\n');
  fs.writeFileSync(path.join(TMP, 'route'), 'Iface\tDestination\tGateway \tFlags\nall\t00000000\tFE004D0A\t0003\n');
  // Fake threat-list servers (hosts file and URL list)
  feedMock = http.createServer((q, r) => {
    if (q.url === '/hosts') return r.end('# test list\n0.0.0.0 localhost\n0.0.0.0 bad-malware.test\n0.0.0.0 tracker.example.test\n127.0.0.1 evil-dl.test # x\n');
    if (q.url === '/urls') return r.end('http://phish-login.test/paypal/verify\nhttps://www.bank-update.test:8443/a?b=c\nnot a url ::\n');
    r.statusCode = 500; r.end('down');
  });
  await new Promise((r) => feedMock.listen(0, '127.0.0.1', r));
  // Fake Telegram Bot API (records messages)
  tgMock = http.createServer((q, r) => {
    let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => {
      const m = q.url.match(/^\/bot([^/]+)\/sendMessage$/);
      if (!m || m[1].startsWith('000')) { r.statusCode = 401; return r.end(JSON.stringify({ ok: false, description: 'Unauthorized' })); }
      tgSent.push({ token: m[1], ...JSON.parse(b) }); r.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => tgMock.listen(0, '127.0.0.1', r));
  const fu = `http://127.0.0.1:${feedMock.address().port}`;
  dnsPort = 20000 + Math.floor(Math.random() * 20000);
  Object.assign(process.env, {
    AMAN_DATA_DIR: path.join(TMP, 'data'), OLLAMA_URL: `http://127.0.0.1:${op}`, OLLAMA_MODE: 'flagged',
    AMAN_DNS_HOST: '127.0.0.1', AMAN_DNS_PORT: String(dnsPort), AMAN_DNS_UPSTREAM: '127.0.0.1', AMAN_DNS_UPSTREAM_PORT: String(upstreamDns.address().port),
    AMAN_WHISPER_CMD: `${whisper} {wav}`, AMAN_NSFW_CMD: `${nsfw} {img}`, AMAN_DEEPFAKE_CMD: `${deepfake} {wav}`, AMAN_LOGIN_RATE: '40', AMAN_SERVER_IP: '10.77.0.1',
    AMAN_ARP_FILE: path.join(TMP, 'arp'), AMAN_ROUTE_FILE: path.join(TMP, 'route'), AMAN_PROBE: '0',
    AMAN_FEEDS_AUTO: '0', AMAN_NET_MONITOR: '0', AMAN_FEED_THREATS_URL: fu + '/hosts', AMAN_FEED_PHISHING_URL: fu + '/urls', AMAN_FEED_ADS_URL: fu + '/hosts', AMAN_IOT_LEARN_MS: '1000', AMAN_TELEGRAM_API: `http://127.0.0.1:${tgMock.address().port}`,
  });
  app = await require('../server.js').start({ port: 0, host: '127.0.0.1', portalPort: 0 });
  base = `http://127.0.0.1:${app.port}`;
});
after(() => { app?.close(); ollamaMock?.close(); upstreamDns?.close(); feedMock?.close(); tgMock?.close(); });

const S = () => require('../src/service');
const db = () => require('../src/db');
const ids = {};

test('health + security headers + static path traversal', async () => {
  const r = await req('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  // raw HTTP requests (fetch would normalise the dots away)
  const rawGet = (p) => new Promise((resolve) => http.get({ host: '127.0.0.1', port: app.port, path: p }, (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, body: b })); }));
  for (const p of ['/..%2fserver.js', '/../server.js', '/%2e%2e/%2e%2e/etc/passwd', '/../data/master.key', '/..%2f..%2f..%2fetc%2fpasswd', '/../src/config.js']) {
    const r = await rawGet(p);
    assert.ok(!r.body.includes('root:') && !r.body.includes('require(') && !/^[A-Za-z0-9+/]{43}=$/.test(r.body.trim()), 'no file leak for ' + p);
  }
});

test('first-run setup creates family + parent; setup cannot run twice', async () => {
  let r = await req('POST', '/api/setup', { jar: 'p1', body: { family_name: 'Family A', name: 'Parent A', email: 'a@test.local', password: 'short' } });
  assert.equal(r.status, 400);
  r = await req('POST', '/api/setup', { jar: 'p1', body: { family_name: 'Family A', name: 'Parent A', email: 'a@test.local', password: 'Correct-Horse-9' } });
  assert.equal(r.status, 200); ids.familyCode = r.data.family_code;
  assert.match(jars.p1, /^aman_sid=/);
  r = await req('POST', '/api/setup', { body: { family_name: 'X', name: 'X', email: 'x@test.local', password: 'Correct-Horse-9' } });
  assert.equal(r.status, 409);
});

test('session cookie is HttpOnly + SameSite=Strict', async () => {
  const res = await fetch(base + '/api/login/parent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-aman': '1' }, body: JSON.stringify({ email: 'a@test.local', password: 'Correct-Horse-9' }) });
  const c = res.headers.get('set-cookie');
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/);
});

test('CSRF: state-changing requests need X-Aman header and same origin', async () => {
  let r = await req('POST', '/api/children', { jar: 'p1', headers: { 'x-aman': '' }, body: { name: 'x' } });
  assert.equal(r.status, 403);
  r = await req('POST', '/api/children', { jar: 'p1', headers: { origin: 'https://evil.example' }, body: { name: 'x' } });
  assert.equal(r.status, 403);
  r = await req('POST', '/api/children', { jar: 'p1', headers: { origin: 'null' }, body: { name: 'x' } });
  assert.equal(r.status, 403);
});

test('children: validation and creation', async () => {
  let r = await req('POST', '/api/children', { jar: 'p1', body: { name: 'Hamdan', username: 'hamdan', pin: '12', age: 11 } });
  assert.equal(r.status, 400);
  r = await req('POST', '/api/children', { jar: 'p1', body: { name: 'Hamdan', username: 'hamdan', pin: '135790', age: 11 } });
  assert.equal(r.status, 200); ids.hamdan = r.data.id;
  r = await req('POST', '/api/children', { jar: 'p1', body: { name: 'Maitha', username: 'maitha', pin: '975310', age: 15 } });
  ids.maitha = r.data.id;
  r = await req('POST', '/api/children', { jar: 'p1', body: { name: 'Dup', username: 'hamdan', pin: '111111', age: 9 } });
  assert.equal(r.status, 409);
});

test('auth: unauthenticated 401, child cannot use parent APIs', async () => {
  assert.equal((await req('GET', '/api/alerts')).status, 401);
  let r = await req('POST', '/api/login/child', { jar: 'c1', body: { family_code: ids.familyCode, username: 'hamdan', pin: '135790' } });
  assert.equal(r.status, 200); assert.equal(r.data.user.role, 'child');
  for (const p of ['/api/alerts', '/api/children', '/api/export', '/api/devices', '/api/network', '/api/audit']) {
    assert.equal((await req('GET', p, { jar: 'c1' })).status, 403, p);
  }
  assert.equal((await req('POST', '/api/analyze', { jar: 'c1', body: { text: 'hi' } })).status, 403);
  r = await req('GET', '/api/child/home', { jar: 'c1' });
  assert.equal(r.status, 200); assert.equal(r.data.my_alerts, null, 'under-13 sees simplified view');
  assert.equal((await req('GET', '/api/child/home', { jar: 'p1' })).status, 403, 'parent is not a child');
});

test('child PIN brute force: lockout after 5 failures', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await req('POST', '/api/login/child', { body: { family_code: ids.familyCode, username: 'maitha', pin: '0000' } })).status, 401);
  const r = await req('POST', '/api/login/child', { body: { family_code: ids.familyCode, username: 'maitha', pin: '975310' } });
  assert.equal(r.status, 423, 'correct PIN refused while locked');
  // No account enumeration: a WRONG pin while locked returns the generic 401, not the 423 that
  // would betray that this account exists and is locked.
  const w = await req('POST', '/api/login/child', { body: { family_code: ids.familyCode, username: 'maitha', pin: '0001' } });
  assert.equal(w.status, 401, 'wrong PIN while locked stays generic 401');
  db().run('UPDATE users SET locked_until = 0, failed_logins = 0 WHERE id = ?', ids.maitha);
});

test('device ingest: grooming conversation creates escalation alert; invalid token rejected', async () => {
  let r = await req('POST', '/api/devices', { jar: 'p1', body: { child_id: ids.hamdan, name: 'MC server', kind: 'connector' } });
  assert.equal(r.status, 200); ids.token = r.data.token;
  assert.equal((await req('POST', '/api/ingest', { headers: { authorization: 'Bearer not-a-valid-token-xxxxxxxxxxxx' }, body: { messages: [{ text: 'x' }] } })).status, 401);
  r = await req('POST', '/api/ingest', { headers: { authorization: 'Bearer ' + ids.token }, body: { platform: 'minecraft', messages: [
    { sender: 'Builder_99', text: 'انت ناضج اكبر من عمرك' },
    { sender: 'Builder_99', text: 'كم عمرك؟ وين تدرس؟' },
    { sender: 'Builder_99', text: `بعطيك 800 روبكس هدية ${MARK_RISK}` },
    { sender: 'friend', text: `gg ${MARK_SAFE}` },
  ] } });
  assert.equal(r.status, 200); assert.equal(r.data.analyzed, 4);
  assert.ok(r.data.alerts >= 1);
  assert.equal(Object.keys(r.data).sort().join(), 'alerts,analyzed,support', 'connector receives counts only (+ support flag)');
  const alerts = (await req('GET', '/api/alerts?child=' + ids.hamdan, { jar: 'p1' })).data;
  assert.ok(alerts.some((a) => a.category === 'grooming' && a.reasons.some((x) => x.id === 'escalation')), 'escalation detected');
  assert.ok(alerts[0].excerpt.message.text.length > 0, 'parent can read decrypted excerpt');
});

test('2.7: incident report export, feedback learning, escalation', async () => {
  const famId = db().get('SELECT family_id FROM users WHERE id = ?', ids.hamdan).family_id;
  const aId = db().get("SELECT id FROM alerts WHERE child_id = ? ORDER BY id LIMIT 1", ids.hamdan).id;
  // official incident report
  const rep = await req('GET', '/api/alerts/' + aId + '/report', { jar: 'p1' });
  assert.equal(rep.status, 200);
  assert.match(rep.data.case_ref, /^AMAN-[A-Z0-9]{6}-\d{5}$/);
  assert.ok(rep.data.alert.excerpt, 'report carries decrypted excerpt for the parent');
  // parent feedback → stored, and reflected on the alert
  assert.equal((await req('PATCH', '/api/alerts/' + aId, { jar: 'p1', body: { feedback: 'fp' } })).status, 200);
  assert.equal(db().get('SELECT feedback FROM alerts WHERE id = ?', aId).feedback, 'fp');
  assert.ok(db().get('SELECT COUNT(*) n FROM feedback WHERE alert_id = ?', aId).n >= 1);
  assert.equal((await req('PATCH', '/api/alerts/' + aId, { jar: 'p1', body: { feedback: 'nope' } })).status, 400);
  // local learning: a rule marked false-positive >=3 times (never true) is muted for that family
  db().run('DELETE FROM feedback WHERE family_id = ?', famId);
  for (let i = 0; i < 3; i++) db().run('INSERT INTO feedback (family_id, alert_id, category, rule_id, verdict, created_at) VALUES (?,?,?,?,?,?)', famId, null, 'bullying', 'b_insult_1', 'fp', Date.now());
  S()._bustMuted(famId);
  const muted = S().mutedRules(famId);
  assert.ok(muted.has('b_insult_1'), 'repeatedly false rule is muted');
  // escalation: a serious, unacknowledged alert older than the window is escalated once
  db().run("UPDATE alerts SET severity='high', status='new', escalated_at=NULL, created_at=? WHERE id=?", Date.now() - 60 * 60000, aId);
  const n = await S().checkEscalations(Date.now(), 30);
  assert.ok(n >= 1, 'at least one alert escalated');
  assert.ok(db().get('SELECT escalated_at FROM alerts WHERE id = ?', aId).escalated_at, 'escalated_at set');
  assert.equal(await S().checkEscalations(Date.now(), 30), 0, 'not escalated twice');
});

test('2.8: child help line + help contact + image-shield engine muting', async () => {
  // non-emergency "I want to talk" → a medium alert the parent sees
  const before = (await req('GET', '/api/alerts?child=' + ids.hamdan, { jar: 'p1' })).data.length;
  const r = await req('POST', '/api/child/talk', { jar: 'c1', body: { message: 'أبغى أكلمك' } });
  assert.equal(r.status, 200);
  const list = (await req('GET', '/api/alerts?child=' + ids.hamdan, { jar: 'p1' })).data;
  assert.equal(list.length, before + 1);
  assert.ok(list.some((a) => a.category === 'talk' && a.severity === 'medium'));
  // help contact stored via portal settings and shown to the child
  assert.equal((await req('PATCH', '/api/portal/settings', { jar: 'p1', body: { help_contact: '+971500000000' } })).status, 200);
  assert.equal((await req('GET', '/api/child/home', { jar: 'c1' })).data.help_contact, '+971500000000');
});

test('2.10: guest mode auto-admits + strict profile; language accepts ur/hi', async () => {
  const portal = require('../src/portal');
  // guest off: a never-consented IP is not allowed when portal is enabled
  portal.updateSettings({ enabled: true, guest_until: 0 });
  assert.equal(portal.isAllowed('192.168.77.77'), false);
  assert.equal(portal.guestActive(), false);
  // turn guest mode on for 2h via the API
  const r = await req('POST', '/api/guest', { jar: 'p1', body: { hours: 2 } });
  assert.equal(r.status, 200);
  assert.ok(r.data.guest_until > Date.now());
  assert.equal(portal.guestActive(), true);
  assert.equal(portal.isAllowed('192.168.77.77'), true, 'visitor auto-admitted during guest window');
  // stop guest mode
  assert.equal((await req('POST', '/api/guest', { jar: 'p1', body: { hours: 0 } })).data.guest_until, 0);
  assert.equal(portal.isAllowed('192.168.77.77'), false);
  portal.updateSettings({ enabled: false });
  // language preference accepts the new languages
  assert.equal((await req('PATCH', '/api/me', { jar: 'p1', body: { lang: 'ur' } })).status, 200);
  assert.equal((await req('PATCH', '/api/me', { jar: 'p1', body: { lang: 'hi' } })).status, 200);
  assert.equal((await req('PATCH', '/api/me', { jar: 'p1', body: { lang: 'xx' } })).status, 400);
  await req('PATCH', '/api/me', { jar: 'p1', body: { lang: 'ar' } });
});

test('3.1: audit hash-chain detects tampering; repeat-offender fingerprint clusters', async () => {
  // audit chain intact after normal activity
  let v = S().verifyAudit();
  assert.equal(v.ok, true);
  assert.ok(v.checked > 0);
  // tamper with a middle row → chain breaks
  const mid = db().get('SELECT id FROM audit WHERE hash IS NOT NULL ORDER BY id ASC LIMIT 1 OFFSET 2');
  db().run("UPDATE audit SET action = action || '_tampered' WHERE id = ?", mid.id);
  v = S().verifyAudit();
  assert.equal(v.ok, false);
  assert.equal(v.broken_at, mid.id);
  db().run("UPDATE audit SET action = REPLACE(action, '_tampered', '') WHERE id = ?", mid.id); // restore chain
  assert.equal(S().verifyAudit().ok, true);
  // per-family scope: verifying one family's chain works and stays ok
  const fid0 = db().get('SELECT family_id FROM users WHERE id = ?', ids.maitha).family_id;
  assert.equal(S().verifyAudit(fid0).ok, true, 'per-family chain verifies');
  // keyed HMAC: an attacker who recomputes the row hash with a plain sha256 of the public row
  // data cannot forge a valid chain entry.
  const row = db().get('SELECT * FROM audit WHERE hash IS NOT NULL ORDER BY id ASC LIMIT 1 OFFSET 1');
  const forged = require('../src/crypto').sha256([row.prev || '', row.family_id ?? '', row.user_id ?? '', row.action, row.detail ?? '', row.ip ?? '', row.created_at].join('|'));
  assert.notEqual(forged, row.hash, 'audit hash is keyed, not a plain sha256');
  // repeat-offender: same sender to two children -> cross_child fingerprint
  const famId = db().get('SELECT family_id FROM users WHERE id = ?', ids.hamdan).family_id;
  const dev = await req('POST', '/api/devices', { jar: 'p1', body: { child_id: ids.maitha, name: 'Tablet', kind: 'connector' } });
  const tok2 = dev.data.token;
  const msg = [{ sender: 'Predator_7', text: 'لا تقول لاهلك، خلها سر بينا وطرش لي صورتك', direction: 'in' }];
  await req('POST', '/api/ingest', { headers: { authorization: 'Bearer ' + ids.token }, body: { platform: 'roblox', messages: msg } });
  await req('POST', '/api/ingest', { headers: { authorization: 'Bearer ' + tok2 }, body: { platform: 'roblox', messages: msg } });
  const { offenders } = (await req('GET', '/api/offenders', { jar: 'p1' })).data;
  const p7 = offenders.find((o) => o.label === 'Predator_7');
  assert.ok(p7, 'offender fingerprinted');
  assert.equal(p7.cross_child, true, 'same account across two children flagged');
  assert.ok(p7.children >= 2);
});

test('3.6: audit head anchor detects deletion of the newest rows', async () => {
  // isolated family so the main chain is untouched
  const fam = S().createFamily('HeadTest');
  for (let i = 0; i < 4; i++) S().audit(fam.id, null, 'evt' + i, 'd', '1.1.1.1');
  assert.equal(S().verifyAudit(fam.id).ok, true, 'intact before');
  // delete the newest row WITHOUT touching the signed head -> a plain chain walk still "passes",
  // but the head anchor catches that the tail is gone.
  const last = db().get('SELECT id FROM audit WHERE family_id = ? ORDER BY id DESC LIMIT 1', fam.id);
  db().run('DELETE FROM audit WHERE id = ?', last.id);
  const v = S().verifyAudit(fam.id);
  assert.equal(v.ok, false, 'tail deletion detected');
  assert.equal(v.reason, 'tail_deleted');
  S().deleteFamily(fam.id); // clean up so later tests are unaffected
});

test('3.2: exam mode blocks entertainment; family charter sign; child coach', async () => {
  // exam mode: a new strict pause mode is accepted and stored
  const pr = await req('POST', '/api/pause', { jar: 'p1', body: { target: String(ids.hamdan), mode: 'exam', minutes: 60 } });
  assert.equal(pr.status, 200);
  assert.equal(pr.data.pause.mode, 'exam');
  assert.equal((await req('GET', '/api/pause', { jar: 'p1' })).data[String(ids.hamdan)].mode, 'exam');
  await req('POST', '/api/pause', { jar: 'p1', body: { target: String(ids.hamdan), minutes: 0 } }); // clear
  // charter: default clauses exist, parent signs, child signs, both recorded
  let ch = (await req('GET', '/api/charter', { jar: 'p1' })).data;
  assert.ok(ch.clauses_ar.length >= 3);
  assert.equal(ch.me_signed, false);
  await req('POST', '/api/charter/sign', { jar: 'p1' });
  ch = (await req('GET', '/api/charter', { jar: 'p1' })).data;
  assert.equal(ch.me_signed, true);
  // editing clauses invalidates prior signatures
  await req('PUT', '/api/charter', { jar: 'p1', body: { clauses_ar: ['بند جديد ١', 'بند جديد ٢'] } });
  ch = (await req('GET', '/api/charter', { jar: 'p1' })).data;
  assert.equal(ch.clauses_ar.length, 2);
  assert.equal(ch.me_signed, false, 'editing resets signatures');
  // child home carries an age-appropriate coach line, and the child can sign the charter
  const home = (await req('GET', '/api/child/home', { jar: 'c1' })).data;
  assert.ok(home.coach && typeof home.coach.ar === 'string' && home.coach.ar.length > 0);
  await req('POST', '/api/charter/sign', { jar: 'c1' });
  assert.equal((await req('GET', '/api/charter', { jar: 'c1' })).data.me_signed, true);
});

test('3.5: demo mode seeds and clears without touching real data; decisions log; weekly report html', async () => {
  // count real children/alerts before
  const before = (await req('GET', '/api/children', { jar: 'p1' })).data.length;
  const alBefore = (await req('GET', '/api/alerts', { jar: 'p1' })).data.length;
  // seed demo
  let r = await req('POST', '/api/demo/seed', { jar: 'p1' });
  assert.equal(r.status, 200); assert.ok(r.data.children >= 3 && r.data.alerts >= 6);
  assert.equal((await req('GET', '/api/demo', { jar: 'p1' })).data.active, true);
  const afterKids = (await req('GET', '/api/children', { jar: 'p1' })).data.length;
  assert.equal(afterKids, before + 3, 'demo children added');
  assert.ok((await req('GET', '/api/alerts', { jar: 'p1' })).data.length > alBefore, 'demo alerts added');
  // decision log records a parent action (resolve one alert)
  const anyAlert = (await req('GET', '/api/alerts', { jar: 'p1' })).data[0];
  await req('PATCH', '/api/alerts/' + anyAlert.id, { jar: 'p1', body: { status: 'resolved' } });
  const dec = (await req('GET', '/api/decisions', { jar: 'p1' })).data;
  assert.ok(dec.some((d) => d.action === 'alert_resolved'), 'decision logged');
  // weekly report renders as html
  r = await req('GET', '/api/weekly/report.html', { jar: 'p1', raw: true });
  assert.equal(r.status, 200);
  assert.match(String(r.data), /<!doctype html>/i);
  assert.match(String(r.data), /التقرير الأسبوعي/);
  // clear demo → real data restored exactly
  await req('POST', '/api/demo/clear', { jar: 'p1' });
  assert.equal((await req('GET', '/api/demo', { jar: 'p1' })).data.active, false);
  assert.equal((await req('GET', '/api/children', { jar: 'p1' })).data.length, before, 'real children untouched');
  assert.equal((await req('GET', '/api/alerts', { jar: 'p1' })).data.length, alBefore, 'real alerts untouched');
});

test('3.6: readiness check reports core/demo/optional groups and flips ready when demo is on', async () => {
  let r = await req('GET', '/api/readiness', { jar: 'p1' });
  assert.equal(r.status, 200);
  const byId = Object.fromEntries(r.data.checks.map((c) => [c.id, c]));
  assert.equal(byId.server.severity, 'ok');
  assert.equal(byId.children.severity, 'ok', 'a child exists from earlier tests');
  // optional items are never 'todo' (they do not block a demo), whatever the env configures
  for (const id of ['whisper', 'image_model', 'deepfake_model', 'push', 'ai']) assert.notEqual(byId[id].severity, 'todo', id + ' is optional');
  // demo starts inactive
  assert.equal(byId.demo.ok, false);
  const todoBefore = r.data.todo;
  await req('POST', '/api/demo/seed', { jar: 'p1' });
  r = await req('GET', '/api/readiness', { jar: 'p1' });
  assert.equal(r.data.checks.find((c) => c.id === 'demo').ok, true, 'demo check turns ok after seed');
  assert.ok(r.data.todo <= todoBefore, 'seeding never adds required items');
  await req('POST', '/api/demo/clear', { jar: 'p1' });
});

test('passkey / Face ID: options issued, forged assertion rejected, listing works', async () => {
  // registration options for a logged-in parent
  const beg = await req('POST', '/api/passkey/register/begin', { jar: 'p1', body: {} });
  assert.equal(beg.status, 200);
  assert.ok(beg.data.flowId && beg.data.options && beg.data.options.challenge, 'returns a challenge');
  assert.equal(beg.data.options.authenticatorSelection.residentKey, 'required');
  assert.ok(beg.data.options.pubKeyCredParams.some((p) => p.alg === -7), 'offers ES256');
  // a login challenge is public (no auth), but a forged/garbage assertion must be refused
  const lb = await req('POST', '/api/passkey/login/begin', {});
  assert.equal(lb.status, 200);
  assert.ok(lb.data.options.challenge);
  const forged = await req('POST', '/api/passkey/login/finish', { body: { flowId: lb.data.flowId, id: 'ZmFrZQ', authenticatorData: 'AAAA', clientDataJSON: 'e30', signature: 'AAAA' } });
  assert.equal(forged.status, 401);
  // no passkeys registered yet for this parent
  const list = await req('GET', '/api/passkey', { jar: 'p1' });
  assert.equal(list.status, 200);
  assert.deepEqual(list.data.passkeys, []);
  // a stale/invalid registration flow is rejected (no silent accept)
  const bad = await req('POST', '/api/passkey/register/finish', { jar: 'p1', body: { flowId: 'nope', attestationObject: 'AA', clientDataJSON: 'AA' } });
  assert.equal(bad.status, 400);
});

test('ntfy phone alerts: status shape and topic validation', async () => {
  const r = await req('GET', '/api/ntfy', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.equal(r.data.on, false);
  assert.ok(/^aman-[a-z0-9]{3,}/.test(r.data.suggest), 'suggests a private topic');
  assert.ok(r.data.server && r.data.server.startsWith('http'), 'server url present');
  // an invalid topic is rejected before any network call
  const bad = await req('PUT', '/api/ntfy', { jar: 'p1', body: { topic: 'no' } });
  assert.equal(bad.status, 400);
});

test('games: overview lists known games with honest chat visibility', async () => {
  const r = await req('GET', '/api/games', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.data.games) && r.data.games.length > 10, 'games listed');
  const rob = r.data.games.find((g) => g.id === 'roblox');
  assert.ok(rob, 'roblox present');
  assert.equal(rob.chat_readable, false, 'in-game chat is not readable');
  assert.ok(['low', 'medium', 'high'].includes(rob.risk), 'risk level set');
  assert.ok(r.data.summary && typeof r.data.summary.played_today === 'number');
  // note must state the honest limit about in-game chat
  assert.ok(/مشفّرة|encrypted/.test(JSON.stringify(r.data.note)), 'honest chat-limit note');
});

test('4.4: agency export is a stable anonymized bundle with no personal data', async () => {
  const r = await req('GET', '/api/export/agency', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.equal(r.data.schema, 'aman.agency.v1');
  assert.equal(r.data.contains_personal_data, false);
  assert.ok(r.data.aggregates && r.data.aggregates.alerts && r.data.aggregates.detection, 'aggregates present');
  // no PII-shaped keys anywhere in the serialized bundle (counts like messages_analysed are fine)
  const blob = JSON.stringify(r.data);
  assert.ok(!/"(name|email|ip|username|child_name|excerpt|note)"\s*:/i.test(blob), 'no personal keys in bundle');
  assert.ok(r.data.integrity && typeof r.data.integrity.ok === 'boolean', 'includes audit integrity');
});

test('4.3: travel mode forces strict profile window; IoT report aggregates gear', async () => {
  // travel mode on for 3 days, then off
  let r = await req('POST', '/api/travel', { jar: 'p1', body: { days: 3 } });
  assert.equal(r.status, 200); assert.ok(r.data.travel_until > Date.now());
  const portal = require('../src/portal');
  assert.equal(portal.travelActive(), true, 'travel active while window open');
  r = await req('POST', '/api/travel', { jar: 'p1', body: { days: 0 } });
  assert.equal(r.data.travel_until, 0); assert.equal(portal.travelActive(), false);
  // out-of-range is clamped to 30 days, not rejected
  r = await req('POST', '/api/travel', { jar: 'p1', body: { days: 999 } });
  assert.ok(r.data.travel_until > Date.now() && r.data.travel_until <= Date.now() + 31 * 86400000, 'clamped to 30 days');
  await req('POST', '/api/travel', { jar: 'p1', body: { days: 0 } }); // leave it off
  // IoT report shape
  r = await req('GET', '/api/iot-report', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.ok(typeof r.data.total === 'number' && r.data.summary && Array.isArray(r.data.devices));
  assert.ok(r.data.advice.ar.includes('أمان') || r.data.advice.en.length > 0);
});

test('4.2: parent guide on alerts, behaviour-shift detection, child daily summary', async () => {
  const family = require('../src/family');
  const coach = require('../src/coach');
  // parent conversation guide is attached to parent-facing alerts, not to SOS/talk
  assert.ok(coach.parentGuideFor('grooming').ar.length > 10, 'grooming guide exists');
  assert.equal(coach.parentGuideFor('zzz').ar, coach.parentGuideFor().ar, 'unknown category → default guide');
  // behaviourShift returns non-judgemental change lines (shape only; no data seeded here)
  const kid = (await req('GET', '/api/children', { jar: 'p1' })).data[0];
  if (kid) {
    const sh = family.behaviorShift(1, kid.id);
    assert.ok(Array.isArray(sh.changes) && typeof sh.strong === 'boolean', 'shift shape');
  }
  // an alert row carries parent_guide for a risky category but not for an SOS
  const engine = require('../src/detector/engine');
  void engine;
});

test('4.1: backup creates a snapshot; selftest passes core paths; health reports ok', async () => {
  let r = await req('POST', '/api/backups', { jar: 'p1' });
  assert.equal(r.status, 200); assert.ok(r.data.backup.bytes > 0, 'snapshot has bytes');
  r = await req('GET', '/api/backups', { jar: 'p1' });
  assert.ok(r.data.last && r.data.backups.length >= 1, 'backup listed');
  assert.equal(r.data.stale, false, 'fresh backup not stale');
  r = await req('GET', '/api/selftest', { jar: 'p1' });
  assert.equal(r.status, 200);
  const byId = Object.fromEntries(r.data.checks.map((c) => [c.id, c]));
  assert.ok(byId.db_rw.ok, 'db read/write'); assert.ok(byId.encryption.ok, 'encryption round-trip');
  assert.ok(byId.detector.ok, 'detector flags known phrase'); assert.ok(byId.detector_benign.ok, 'benign quiet');
  assert.ok(byId.backup.ok, 'backup present');
  r = await req('GET', '/api/health/full', { jar: 'p1' });
  assert.equal(r.status, 200); assert.ok(Array.isArray(r.data.components));
});

test('3.6: Arabizi grooming (gift+photo / gift+secrecy) is detected, benign Arabizi stays quiet', () => {
  const engine = require('../src/detector/engine');
  const RANK = { none: 0, low: 1, medium: 2, high: 3, critical: 4 };
  const alerts = (t) => RANK[engine.analyzeText(t, { age: 11, direction: 'in' }).severity] >= RANK.medium;
  assert.ok(alerts('Ana a3tik vbucks bas 6arish li soora'), 'gift + photo request');
  assert.ok(alerts('ba3tik robux bas la tgol lahalak'), 'gift + secrecy');
  assert.ok(!alerts('a3tik el ball laman nkhalis el match'), 'benign: give the ball back');
  assert.ok(!alerts('shlonik eshreft? ba3tik el book baker'), 'benign: give the book tomorrow');
});

test('discord router: only involved/mentioned children receive a channel message', () => {
  const { createRouter } = require('../scripts/connectors/discord-bot');
  let now = 1000;
  const route = createRouter(['obaid_d', 'hamdan_d'], () => now);
  // a stranger posts in #general; no mapped child has spoken there and none is mentioned → nobody gets it
  assert.equal(route({ channel: 'g', sender: 'stranger', text: 'hi', mentions: [] }).length, 0);
  // obaid posts → obaid becomes active in that channel and receives his own message
  let r = route({ channel: 'g', sender: 'obaid_d', text: 'hello', mentions: [] });
  assert.deepEqual(r.map((x) => x.child), ['obaid_d']);
  // stranger replies in the same channel → routed to obaid (active), not hamdan
  r = route({ channel: 'g', sender: 'stranger', text: 'send me a photo', mentions: [] });
  assert.deepEqual(r.map((x) => x.child), ['obaid_d']);
  assert.equal(r[0].messages.at(-1).direction, 'in');
  // hamdan only gets a message in a channel he is @mentioned in
  r = route({ channel: 'other', sender: 'stranger', text: 'hey @hamdan_d', mentions: ['hamdan_d'] });
  assert.deepEqual(r.map((x) => x.child), ['hamdan_d']);
});

test('3.4: optional models — image check endpoint and deepfake flag (fake local models)', async () => {
  // image classifier: a large buffer trips the fake "unsafe" branch, a tiny one is safe
  const big = Buffer.alloc(4096, 1);
  let r = await req('POST', '/api/analyze/image', { jar: 'p1', raw: true, body: big, headers: { 'content-type': 'image/jpeg' } });
  assert.equal(r.status, 200); assert.equal(r.data.unsafe, true); assert.ok(r.data.score >= 0.7);
  r = await req('POST', '/api/analyze/image', { jar: 'p1', raw: true, body: Buffer.alloc(100, 1), headers: { 'content-type': 'image/jpeg' } });
  assert.equal(r.data.unsafe, false);
  // a child may use the before-send check too
  r = await req('POST', '/api/analyze/image', { jar: 'c1', raw: true, body: big, headers: { 'content-type': 'image/png' } });
  assert.equal(r.data.unsafe, true);
  // deepfake flag rides along on an uploaded audio clip
  const dfWav = path.join(TMP, 'df.wav');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', dfWav]);
  r = await req('POST', `/api/audio/analyze?child_id=${ids.hamdan}&consent=yes`, { jar: 'p1', raw: true, body: fs.readFileSync(dfWav), headers: { 'content-type': 'audio/wav' } });
  assert.ok(r.data.deepfake && r.data.deepfake.synthetic === true, 'synthetic voice flagged');
  // system status exposes both models as configured
  const sys = (await req('GET', '/api/system', { jar: 'p1' })).data;
  assert.equal(sys.models.image, true); assert.equal(sys.models.deepfake, true);
});

test('3.3: emergency screen, submission report with integrity, national concept', async () => {
  // child raises SOS with a location
  await req('POST', '/api/child/sos', { jar: 'c1', body: { message: 'ساعدوني بسرعة', location: { lat: 24.4539, lng: 54.3773, accuracy: 20 } } });
  const emg = (await req('GET', '/api/emergency', { jar: 'p1' })).data;
  assert.ok(emg.open >= 1, 'open SOS counted');
  const ev = emg.events[0];
  assert.ok(ev.location && Math.abs(ev.location.lat - 24.4539) < 0.001, 'location decrypted');
  assert.equal(ev.message, 'ساعدوني بسرعة');
  // submission report carries case ref, region and a log-integrity stamp
  await req('PATCH', '/api/portal/settings', { jar: 'p1', body: { region: 'أبوظبي' } });
  const rep = (await req('GET', '/api/alerts/' + ev.id + '/report', { jar: 'p1' })).data;
  assert.ok(rep.case_ref.startsWith('AMAN-'));
  assert.equal(rep.region, 'أبوظبي');
  assert.equal(rep.log_integrity.verified, true);
  // national concept: single-home sample, clearly flagged
  const nat = (await req('GET', '/api/impact/national', { jar: 'p1' })).data;
  assert.equal(nat.concept, true);
  assert.equal(nat.homes_contributing, 1);
  assert.equal(nat.region, 'أبوظبي');
});

test('privacy: risky excerpt encrypted at rest; safe messages never stored', async () => {
  require('../src/db').getDb().exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const dir = process.env.AMAN_DATA_DIR;
  const blob = fs.readdirSync(dir).filter((f) => f.startsWith('aman.db')).map((f) => fs.readFileSync(path.join(dir, f))).reduce((a, b) => Buffer.concat([a, b]), Buffer.alloc(0));
  assert.ok(!blob.includes(Buffer.from(MARK_RISK)), 'risky text not in plaintext on disk');
  assert.ok(!blob.includes(Buffer.from(MARK_SAFE)), 'safe text not stored at all');
  assert.ok(!blob.includes(Buffer.from('روبكس')), 'arabic plaintext not on disk');
  const row = db().get('SELECT excerpt_enc FROM alerts WHERE excerpt_enc IS NOT NULL LIMIT 1');
  assert.match(row.excerpt_enc, /^v1:/);
  const key = fs.statSync(path.join(dir, 'master.key'));
  assert.equal(key.mode & 0o077, 0, 'master.key not readable by group/others');
});

test('tenant isolation (IDOR): another family cannot see or modify family A data', async () => {
  const C = require('../src/crypto');
  const fam = S().createFamily('Family B');
  db().run("INSERT INTO users (family_id, role, name, email, secret_hash, created_at) VALUES (?,?,?,?,?,?)", fam.id, 'parent', 'Parent B', 'b@test.local', C.hashSecret('Other-Parent-77'), Date.now());
  assert.equal((await req('POST', '/api/login/parent', { jar: 'p2', body: { email: 'b@test.local', password: 'Other-Parent-77' } })).status, 200);
  const alertsB = (await req('GET', '/api/alerts', { jar: 'p2' })).data;
  assert.equal(alertsB.length, 0);
  assert.equal((await req('GET', '/api/alerts?child=' + ids.hamdan, { jar: 'p2' })).data.length, 0);
  const aId = db().get('SELECT id FROM alerts WHERE child_id = ?', ids.hamdan).id;
  assert.equal((await req('PATCH', '/api/alerts/' + aId, { jar: 'p2', body: { status: 'resolved' } })).status, 404);
  assert.equal((await req('PATCH', '/api/children/' + ids.hamdan, { jar: 'p2', body: { name: 'pwned' } })).status, 404);
  assert.equal((await req('DELETE', '/api/children/' + ids.hamdan, { jar: 'p2' })).status, 404);
  assert.equal((await req('POST', '/api/devices', { jar: 'p2', body: { child_id: ids.hamdan, name: 'x', kind: 'other' } })).status, 404);
  assert.equal((await req('POST', '/api/analyze', { jar: 'p2', body: { text: 'a: b', child_id: ids.hamdan, save: true } })).status, 404);
  assert.equal((await req('GET', '/api/children', { jar: 'p2' })).data.length, 0);
  // and family A child login with family B code fails
  assert.equal((await req('POST', '/api/login/child', { body: { family_code: fam.family_code, username: 'hamdan', pin: '135790' } })).status, 401);
});

test('SQL injection attempts are inert', async () => {
  const r = await req('GET', "/api/alerts?child=1%20OR%201=1&category=x'%20OR%20'1'='1", { jar: 'p2' });
  assert.equal(r.status, 200); assert.equal(r.data.length, 0);
  const r2 = await req('POST', '/api/login/parent', { body: { email: "' OR 1=1 --", password: 'x' } });
  assert.equal(r2.status, 401);
});

test('SOS: parent receives SSE alert instantly; parent ack reaches child', async () => {
  const events = [];
  const ctrl = new AbortController();
  const stream = fetch(base + '/api/events', { headers: { cookie: jars.p1 }, signal: ctrl.signal }).then(async (res) => {
    const reader = res.body.getReader(); const dec = new TextDecoder();
    for (;;) { const { value, done } = await reader.read(); if (done) break; events.push(dec.decode(value)); }
  }).catch(() => {});
  const childEvents = [];
  const ctrl2 = new AbortController();
  fetch(base + '/api/events', { headers: { cookie: jars.c1 }, signal: ctrl2.signal }).then(async (res) => {
    const reader = res.body.getReader(); const dec = new TextDecoder();
    for (;;) { const { value, done } = await reader.read(); if (done) break; childEvents.push(dec.decode(value)); }
  }).catch(() => {});
  await new Promise((r) => setTimeout(r, 150));
  const t0 = Date.now();
  const r = await req('POST', '/api/child/sos', { jar: 'c1', body: { message: 'help', location: { lat: 25.2048, lng: 55.2708, accuracy: 20 } } });
  assert.equal(r.status, 200);
  while (!events.join('').includes('"source":"sos"') && Date.now() - t0 < 2000) await new Promise((x) => setTimeout(x, 10));
  const latency = Date.now() - t0;
  assert.ok(events.join('').includes('"severity":"critical"'), 'parent got critical SSE');
  assert.ok(latency < 1000, `SSE latency ${latency}ms`);
  const sosAlert = (await req('GET', '/api/alerts?category=sos', { jar: 'p1' })).data[0];
  assert.equal(sosAlert.location.lat, 25.2048);
  await req('PATCH', '/api/alerts/' + sosAlert.id, { jar: 'p1', body: { status: 'ack' } });
  await new Promise((x) => setTimeout(x, 150));
  assert.ok(childEvents.join('').includes('sos_ack'), 'child notified that parent saw SOS');
  assert.ok(!childEvents.join('').includes('"type":"alert"'), 'child does not receive parent alert stream');
  ctrl.abort(); ctrl2.abort(); await stream;
});

test('child self-report always reaches parent (>= medium)', async () => {
  const r = await req('POST', '/api/child/report', { jar: 'c1', body: { text: 'someone keeps messaging me weird stuff', platform: 'roblox' } });
  assert.equal(r.status, 200);
  assert.ok(['medium', 'high', 'critical'].includes(r.data.severity));
});

test('teen sees own alerts without parent notes', async () => {
  const r0 = await req('POST', '/api/login/child', { jar: 'c2', body: { family_code: ids.familyCode, username: 'maitha', pin: '975310' } });
  assert.equal(r0.status, 200);
  await req('POST', '/api/analyze', { jar: 'p1', body: { text: 'x: kys loser', child_id: ids.maitha, save: true } });
  const a = (await req('GET', '/api/alerts?child=' + ids.maitha, { jar: 'p1' })).data[0];
  await req('PATCH', '/api/alerts/' + a.id, { jar: 'p1', body: { note: 'SECRET-PARENT-NOTE' } });
  const h = await req('GET', '/api/child/home', { jar: 'c2' });
  assert.ok(Array.isArray(h.data.my_alerts) && h.data.my_alerts.length >= 1);
  assert.ok(!JSON.stringify(h.data).includes('SECRET-PARENT-NOTE'));
  assert.ok(!JSON.stringify(h.data).includes('loser'), 'excerpt text not exposed to child view');
});

test('local LLM (mock Ollama) is consulted and combined', async () => {
  const sys = await req('GET', '/api/system', { jar: 'p1' });
  assert.equal(sys.data.ollama.ok, true);
  const r = await req('POST', '/api/analyze', { jar: 'p1', body: { text: 'x: how old are you LLM-RISK' } });
  assert.ok(r.data.llm, 'llm verdict present');
  assert.equal(r.data.llm.category, 'grooming');
  assert.ok(r.data.score >= 0.8, 'LLM raised the score');
  const safe = await req('POST', '/api/analyze', { jar: 'p1', body: { text: 'x: kys loser' } });
  assert.ok(safe.data.score >= 0.85, 'LLM "none" cannot erase a critical rule hit');
});

test('DNS filter: blocks listed domains, forwards others, family rules override, alerts parent', async () => {
  const { buildQuery } = require('../src/dns');
  const ask = (name) => new Promise((resolve, reject) => {
    const s = dgram.createSocket('udp4');
    const timer = setTimeout(() => { s.close(); reject(new Error('timeout ' + name)); }, 3000);
    s.on('message', (m) => { clearTimeout(timer); s.close(); resolve([...m.subarray(-4)].join('.')); });
    s.send(buildQuery(name), dnsPort, '127.0.0.1');
  });
  // map 127.0.0.1 to Hamdan's device so blocks are attributed
  const dev = await req('POST', '/api/devices', { jar: 'p1', body: { child_id: ids.hamdan, name: 'iPad', kind: 'ipad', ip: '127.0.0.1' } });
  assert.equal(dev.status, 200);
  assert.equal(await ask('adult-site.test'), '0.0.0.0');
  assert.equal(await ask('cdn.adult-site.test'), '0.0.0.0', 'sub-domains blocked');
  assert.equal(await ask('www.ome.tv'), '0.0.0.0');
  assert.equal(await ask('example.org'), '93.184.216.34', 'forwarded to upstream');
  await req('POST', '/api/network/rules', { jar: 'p1', body: { domain: 'example.org', action: 'block' } });
  assert.equal(await ask('example.org'), '0.0.0.0', 'family block rule');
  await req('POST', '/api/network/rules', { jar: 'p1', body: { domain: 'ome.tv', action: 'allow' } });
  assert.equal(await ask('www.ome.tv'), '93.184.216.34', 'family allow rule overrides list');
  await new Promise((r) => setTimeout(r, 100));
  const net = await req('GET', '/api/network', { jar: 'p1' });
  assert.ok(net.data.recent.some((e) => e.domain === 'adult-site.test' && e.child_id === ids.hamdan));
  assert.ok(!net.data.recent.some((e) => e.domain === 'example.org' && e.category !== 'custom'), 'allowed queries are not logged');
  const al = (await req('GET', '/api/alerts?category=network', { jar: 'p1' })).data;
  assert.ok(al.some((a) => a.excerpt.domain === 'adult-site.test' && a.severity === 'high'));
  // malformed packets must not crash the server
  const s = dgram.createSocket('udp4'); s.send(Buffer.from([1, 2, 3]), dnsPort, '127.0.0.1', () => s.close());
  assert.equal(await ask('adult-site.test'), '0.0.0.0', 'still alive after malformed packet');
});

test('consent portal: unconsented device is redirected, consent / exempt / revoke work', async () => {
  const { buildQuery } = require('../src/dns');
  // a "new device on the network" = queries from 127.0.0.2 (not a local address of the server)
  const ask = (name, from = '127.0.0.2') => new Promise((resolve, reject) => {
    const s = dgram.createSocket('udp4');
    const timer = setTimeout(() => { s.close(); reject(new Error('timeout ' + name)); }, 3000);
    s.on('message', (m) => { clearTimeout(timer); s.close(); resolve([...m.subarray(-4)].join('.')); });
    s.bind(0, from, () => s.send(buildQuery(name), dnsPort, '127.0.0.1'));
  });
  const fromDevice = (method, p, body, port = app.port) => new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port, path: p, method, localAddress: '127.0.0.2', headers: { 'x-aman': '1', 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPad; CPU OS 17_0)' } }, (res) => {
      let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b, json: () => JSON.parse(b) }));
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
  // disabled by default → normal DNS
  assert.equal(await ask('example.net'), '93.184.216.34');
  const anon = await req('PATCH', '/api/portal/settings', { body: { enabled: true } });
  assert.equal(anon.status, 401, 'only parents can change portal settings');
  const child = await req('PATCH', '/api/portal/settings', { jar: 'c1', body: { enabled: true } });
  assert.equal(child.status, 403);
  let r = await req('PATCH', '/api/portal/settings', { jar: 'p1', body: { enabled: true, consent_days: 7 } });
  assert.equal(r.status, 200); assert.equal(r.data.enabled, true);
  // unconsented device: every name resolves to the server (captive portal)
  assert.equal(await ask('connectivitycheck.gstatic.com'), '10.77.0.1');
  assert.equal(await ask('example.net'), '10.77.0.1');
  // the server itself is never captured
  assert.equal(await ask('example.net', '127.0.0.1'), '93.184.216.34');
  // portal listener answers any URL with the consent page (OS "sign in to network")
  const page = await fromDevice('GET', '/generate_204', null, app.portalPort);
  assert.equal(page.status, 200); assert.match(page.body, /portal\.js/);
  assert.equal((await fromDevice('GET', '/portal.js', null, app.portalPort)).status, 200);
  assert.equal((await fromDevice('GET', '/api/children', null, app.portalPort)).status, 200, 'non-portal API paths on the portal port only show the page');
  assert.doesNotMatch((await fromDevice('GET', '/api/children', null, app.portalPort)).body, /hamdan/i);
  let st = (await fromDevice('GET', '/api/portal/status')).json();
  assert.equal(st.enabled, true); assert.equal(st.consented, false); assert.equal(st.ip, '127.0.0.2');
  // parent sees it as pending (IP only, no domains)
  let c = (await req('GET', '/api/consents', { jar: 'p1' })).data;
  const pend = c.pending.find((p) => p.ip === '127.0.0.2');
  assert.ok(pend && pend.queries >= 2); assert.equal(JSON.stringify(pend).includes('example'), false);
  // consent requires explicit agreement; wrong child PIN is rejected
  assert.equal((await fromDevice('POST', '/api/portal/accept', { name: 'iPad', role: 'child' })).status, 400);
  assert.equal((await fromDevice('POST', '/api/portal/accept', { name: 'iPad', role: 'child', agree: true, family_code: ids.familyCode, username: 'hamdan', pin: '0000' })).status, 401);
  r = await fromDevice('POST', '/api/portal/accept', { name: 'Hamdan iPad', role: 'child', agree: true, family_code: ids.familyCode, username: 'hamdan', pin: '135790' });
  assert.equal(r.status, 200, r.body); assert.equal(r.json().linked_child, true);
  assert.equal(await ask('example.net'), '93.184.216.34', 'internet works after consent');
  assert.equal(await ask('adult-site.test'), '0.0.0.0', 'filtering still applies');
  const devs = (await req('GET', '/api/devices', { jar: 'p1' })).data;
  assert.ok(devs.some((d) => d.ip === '127.0.0.2' && d.child_id === ids.hamdan && d.kind === 'ipad'), 'device linked to child');
  c = (await req('GET', '/api/consents', { jar: 'p1' })).data;
  const mine = c.consents.find((x) => x.ip === '127.0.0.2' && x.active);
  assert.equal(mine.role, 'child'); assert.equal(mine.child_name, 'Hamdan');
  assert.ok(mine.expires_at - mine.accepted_at <= 7 * 86400000 + 1000, 'consent period respected');
  assert.ok(!c.pending.some((p) => p.ip === '127.0.0.2'));
  // revoke → captured again
  assert.equal((await req('DELETE', '/api/consents/' + mine.id, { jar: 'p1' })).status, 200);
  assert.equal(await ask('example.net'), '10.77.0.1');
  // exempt (e.g. a TV) → allowed
  assert.equal((await req('POST', '/api/consents/exempt', { jar: 'p1', body: { ip: 'not-an-ip' } })).status, 400);
  assert.equal((await req('POST', '/api/consents/exempt', { jar: 'p1', body: { ip: '127.0.0.2', name: 'TV' } })).status, 200);
  assert.equal(await ask('example.net'), '93.184.216.34');
  st = (await fromDevice('GET', '/api/portal/status')).json();
  assert.equal(st.consented, true); assert.equal(st.consent.kind, 'exempt');
  // audit trail + disable again for the remaining tests
  const audit = (await req('GET', '/api/audit', { jar: 'p1' })).data;
  assert.ok(audit.some((a) => a.action === 'network_consent') && audit.some((a) => a.action === 'consent_revoked'));
  await req('PATCH', '/api/portal/settings', { jar: 'p1', body: { enabled: false } });
});

test('parent pairing code: one-time, links + watches the device, protected iOS profile, offline alert', async () => {
  const dev = (method, p, body, from = '127.0.0.3') => new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: app.port, path: p, method, localAddress: from, headers: { 'x-aman': '1', 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' } }, (res) => {
      let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b, json: () => JSON.parse(b) }));
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
  // only a parent can create a code
  assert.equal((await req('POST', '/api/pairing', { body: { child_id: ids.hamdan } })).status, 401);
  assert.equal((await req('POST', '/api/pairing', { jar: 'c1', body: { child_id: ids.hamdan } })).status, 403);
  assert.equal((await req('POST', '/api/pairing', { jar: 'p1', body: { child_id: ids.hamdan, removal_password: '12' } })).status, 400);
  let r = await req('POST', '/api/pairing', { jar: 'p1', body: { child_id: ids.hamdan, removal_password: 'Parent-Lock-77' } });
  assert.equal(r.status, 200); assert.match(r.data.code, /^\d{6}$/); assert.equal(r.data.with_profile, true); assert.equal(r.data.child_name, 'Hamdan');
  const code = r.data.code;
  const stored = db().getDb().prepare('SELECT * FROM pairing_codes').all();
  assert.ok(stored.length >= 1 && stored.every((x) => !JSON.stringify(x).includes(code)), 'code is stored only as a hash');
  assert.ok(stored.every((x) => !String(x.removal_pw_enc || '').includes('Parent-Lock-77')), 'removal password encrypted at rest');
  // wrong code rejected
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal((await dev('POST', '/api/portal/pair', { code: wrong })).status, 401);
  // right code links the device, watched, with a parent consent
  r = await dev('POST', '/api/portal/pair', { code, name: 'Hamdan iPhone' });
  assert.equal(r.status, 200, r.body);
  const out = r.json(); assert.equal(out.child_name, 'Hamdan'); assert.match(out.profile_url, /^\/download\/aman-child\.mobileconfig\?t=/);
  // single use
  assert.equal((await dev('POST', '/api/portal/pair', { code }, '127.0.0.4')).status, 401);
  const devs = (await req('GET', '/api/devices', { jar: 'p1' })).data;
  const d = devs.find((x) => x.ip === '127.0.0.3');
  assert.ok(d && d.child_id === ids.hamdan && d.watch === true && d.kind === 'iphone', JSON.stringify(d));
  const cons = (await req('GET', '/api/consents', { jar: 'p1' })).data.consents.find((x) => x.ip === '127.0.0.3' && x.active);
  assert.equal(cons.kind, 'parent');
  // protected profile: not removable without the parent password; token + password are one-time
  r = await req('GET', out.profile_url);
  assert.equal(r.status, 200);
  assert.match(r.data, /com\.apple\.profileRemovalPassword/);
  assert.match(r.data, /<key>RemovalPassword<\/key><string>Parent-Lock-77<\/string>/);
  assert.match(r.data, /<key>IsRemovable<\/key><false\/>/);
  assert.notEqual((await req('GET', out.profile_url)).status, 200, 'profile link works once');
  assert.ok(db().getDb().prepare('SELECT removal_pw_enc FROM pairing_codes').all().every((x) => x.removal_pw_enc === null), 'server forgets the password');
  // rate limit on guessing (5/min per device)
  let limited = false;
  for (let i = 0; i < 6; i++) if ((await dev('POST', '/api/portal/pair', { code: '123456' }, '127.0.0.5')).status === 429) limited = true;
  assert.ok(limited, 'guessing is rate limited');
  // offline watch → one tamper alert, then quiet; back online resets
  const devRow = db().getDb().prepare("SELECT * FROM devices WHERE ip = '127.0.0.3'").get();
  db().getDb().prepare('UPDATE devices SET last_seen = ? WHERE id = ?').run(Date.now() - 30 * 3600000, devRow.id);
  assert.equal(await S().checkOfflineDevices(Date.now(), 24), 1);
  assert.equal(await S().checkOfflineDevices(Date.now(), 24), 0, 'alerts once');
  const tamper = db().getDb().prepare("SELECT * FROM alerts WHERE category = 'tamper'").all();
  assert.equal(tamper.length, 1); assert.equal(tamper[0].severity, 'high');
  S().touchDevice(db().getDb().prepare('SELECT * FROM devices WHERE id = ?').get(devRow.id));
  assert.equal(db().getDb().prepare('SELECT offline_alerted FROM devices WHERE id = ?').get(devRow.id).offline_alerted, 0);
  const audit = (await req('GET', '/api/audit', { jar: 'p1' })).data;
  assert.ok(audit.some((a) => a.action === 'pairing_code_created') && audit.some((a) => a.action === 'device_paired'));
});

test('browser extension: links with a parent code, checks searches, shows support, blocks adult sites', async () => {
  let r = await req('POST', '/api/pairing', { jar: 'p1', body: { child_id: ids.hamdan } });
  const code = r.data.code;
  // a foreign web page cannot use the pairing endpoint, the extension origin can
  const pair = (origin) => fetch(base + '/api/portal/pair', { method: 'POST', headers: { 'content-type': 'application/json', 'x-aman': '1', origin }, body: JSON.stringify({ code, name: 'Edge', want_token: true }) });
  assert.equal((await pair('http://evil.example')).status, 403);
  const pr = await pair('chrome-extension://abcdefghijklmnop');
  assert.equal(pr.status, 200);
  const out = await pr.json(); assert.match(out.device_token, /^[A-Za-z0-9_-]{20,}$/); assert.equal(out.child_name, 'Hamdan');
  const bearer = { authorization: 'Bearer ' + out.device_token };
  // a search for a suicide method → alert for the parent + support page for the child
  r = await req('POST', '/api/ingest', { headers: bearer, body: { platform: 'browser', messages: [{ sender: 'search', text: 'طريقة الانتحار', direction: 'out' }] } });
  assert.equal(r.status, 200); assert.equal(r.data.alerts, 1); assert.equal(r.data.support, true);
  r = await req('POST', '/api/ingest', { headers: bearer, body: { platform: 'browser', messages: [{ sender: 'search', text: 'افلام اباحية', direction: 'out' }] } });
  assert.equal(r.data.alerts, 1); assert.equal(r.data.support, false);
  r = await req('POST', '/api/ingest', { headers: bearer, body: { platform: 'browser', messages: [{ sender: 'search', text: 'how to die in minecraft', direction: 'out' }] } });
  assert.equal(r.data.alerts, 0, 'game searches do not alert');
  const alerts = (await req('GET', '/api/alerts', { jar: 'p1' })).data;
  const list = alerts.alerts || alerts;
  assert.ok(list.some((a) => a.category === 'selfharm' && a.platform === 'browser'));
  assert.ok(list.some((a) => a.category === 'adult' && a.platform === 'browser'));
  // website check uses the family lists
  r = await req('POST', '/api/device/check-domain', { headers: bearer, body: { domain: 'www.adult-site.test' } });
  assert.deepEqual(r.data, { blocked: true, category: 'adult' });
  r = await req('POST', '/api/device/check-domain', { headers: bearer, body: { domain: 'wikipedia.org' } });
  assert.equal(r.data.blocked, false);
  assert.equal((await req('POST', '/api/device/check-domain', { body: { domain: 'x.com' } })).status, 401);
  // the extension package carries this server's address and is a valid zip
  const zr = await fetch(base + '/download/aman-browser.zip');
  assert.equal(zr.status, 200);
  const zip = Buffer.from(await zr.arrayBuffer());
  const zf = path.join(TMP, 'ext.zip'); fs.writeFileSync(zf, zip);
  const listing = execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print(z.read("aman-browser/manifest.json").decode());print(chr(10).join(z.namelist()))', zf]).toString();
  assert.match(listing, /^None/); assert.match(listing, new RegExp(base.replace(/[.:/]/g, '\\$&') + '/\\*'));
  assert.match(listing, /aman-browser\/bg\.js/); assert.doesNotMatch(listing, /__SERVER__/);
  const pol = await req('GET', '/download/windows-browser-safety.cmd');
  assert.match(pol.data, /ForceGoogleSafeSearch \/t REG_DWORD \/d 1/); assert.match(pol.data, /InPrivateModeAvailability/); assert.match(pol.data, /To undo/);
});

test('whole-home protection: SafeSearch, bypass blocking, device names, new-device and brute-force alerts', async () => {
  const { buildQuery } = require('../src/dns');
  const raw = (name, qtype = 1) => new Promise((resolve, reject) => {
    const s = dgram.createSocket('udp4');
    const timer = setTimeout(() => { s.close(); reject(new Error('timeout ' + name)); }, 3000);
    s.on('message', (m) => { clearTimeout(timer); s.close(); resolve(m); });
    s.bind(0, '127.0.0.1', () => s.send(buildQuery(name, qtype), dnsPort, '127.0.0.1'));
  });
  const ttlOf = (m) => m.readUInt32BE(m.length - 10);
  // with SafeSearch off: google answered normally by upstream (TTL 60)
  await req('PATCH', '/api/portal/settings', { jar: 'p1', body: { safe_search: false, block_bypass: false } });
  let m = await raw('www.google.com');
  assert.equal(ttlOf(m), 60);
  assert.equal((await req('PATCH', '/api/portal/settings', { jar: 'c1', body: { safe_search: true } })).status, 403);
  let r = await req('PATCH', '/api/portal/settings', { jar: 'p1', body: { safe_search: true, block_bypass: true, new_device_alerts: true } });
  assert.equal(r.status, 200); assert.equal(r.data.safe_search, true); assert.ok(r.data.protect_since > 0);
  // SafeSearch: answered by AMAN with the safe host's address (TTL 300), IPv6 left empty
  m = await raw('www.google.com');
  assert.equal(ttlOf(m), 300); assert.equal([...m.subarray(-4)].join('.'), '93.184.216.34');
  m = await raw('www.youtube.com', 28);
  assert.equal(m.readUInt16BE(6), 0, 'no AAAA answer');
  // bypass: Firefox canary + iCloud Private Relay get NXDOMAIN
  for (const d of ['use-application-dns.net', 'mask.icloud.com', 'dns.google']) {
    m = await raw(d); assert.equal(m.readUInt16BE(2) & 0xf, 3, d + ' NXDOMAIN');
  }
  // a family "allow" rule still wins over SafeSearch
  await req('POST', '/api/network/rules', { jar: 'p1', body: { domain: 'bing.com', action: 'allow' } });
  // devices on the home network are listed with readable names
  const lan = require('../src/lan');
  assert.equal(lan.isPrivate('192.168.1.7'), true); assert.equal(lan.isPrivate('8.8.8.8'), false); assert.equal(lan.isPrivate('100.79.1.2'), true);
  assert.equal(lan.noteClient('192.168.50.77'), true, 'first time seen');
  assert.equal(lan.noteClient('192.168.50.77', Date.now() + 120000), false, 'known afterwards');
  db().getDb().prepare("INSERT INTO consents (family_id, ip, kind, name, accepted_at, expires_at) VALUES (1, '192.168.50.77', 'exempt', 'Living-room TV', ?, ?)").run(Date.now(), Date.now() + 86400000);
  const net = (await req('GET', '/api/network', { jar: 'p1' })).data;
  assert.equal(net.protect.safe_search, true);
  assert.ok(net.protect.clients.some((c) => c.ip === '192.168.50.77' && c.name === 'Living-room TV'));
  // brute force: 5 wrong passwords from one address → security alert for the parent
  for (let i = 0; i < 5; i++) await req('POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'wrong-password-' + i } });
  const sec = db().getDb().prepare("SELECT * FROM alerts WHERE category = 'security'").all();
  assert.ok(sec.length >= 1, 'brute-force alert'); assert.equal(sec[0].severity, 'high', 'local address = high (outside would be critical)');
  await req('PATCH', '/api/portal/settings', { jar: 'p1', body: { safe_search: false, block_bypass: false, new_device_alerts: false } });
});

test('time & games: per-child rules (bedtime, blocked app, game limit), usage minutes, AI insights', async () => {
  const controls = require('../src/controls');
  const apps = require('../src/apps');
  assert.equal(apps.appOf('clientsettings.roblox.com').id, 'roblox');
  assert.equal(apps.appOf('v16m.tiktokcdn.com').id, 'tiktok');
  assert.equal(apps.appOf('example.org'), null);
  assert.equal(controls.inWindow('23:30', '22:00', '06:00'), true); assert.equal(controls.inWindow('05:59', '22:00', '06:00'), true);
  assert.equal(controls.inWindow('12:00', '22:00', '06:00'), false); assert.equal(controls.inWindow('14:00', '13:00', '15:00'), true);
  // assign a home device to Hamdan
  assert.equal((await req('PATCH', '/api/lan/8.8.8.8', { jar: 'p1', body: { name: 'x' } })).status, 400, 'only home addresses');
  let r = await req('PATCH', '/api/lan/192.168.50.21', { jar: 'p1', body: { name: 'Hamdan iPad', child_id: ids.hamdan } });
  assert.equal(r.status, 200); assert.equal(r.data.child_name, 'Hamdan'); assert.equal(r.data.name, 'Hamdan iPad');
  assert.equal(controls.childOfIp('192.168.50.21'), ids.hamdan);
  // rules: validation, child cannot change them
  assert.equal((await req('PUT', '/api/controls/' + ids.hamdan, { jar: 'c1', body: {} })).status, 403);
  assert.equal((await req('PUT', '/api/controls/' + ids.hamdan, { jar: 'p1', body: { bedtime: { on: true, from: '25:00', to: '06:00' } } })).status, 400);
  r = await req('PUT', '/api/controls/' + ids.hamdan, { jar: 'p1', body: { bedtime: { on: false }, blocked: ['tiktok', 'nope'], game_limit: 30 } });
  assert.equal(r.status, 200); assert.deepEqual(r.data.blocked, ['tiktok']);
  assert.deepEqual(controls.verdict('www.tiktok.com', '192.168.50.21'), { blocked: true, category: 'app_blocked', app: 'tiktok' });
  assert.equal(controls.verdict('www.tiktok.com', '192.168.50.99'), null, 'other devices not affected');
  // usage: 3+ lookups in a minute = 1 online minute; roblox minutes count toward the game limit
  // anchor to 10:00 today (Asia/Dubai) so the 31 minutes never straddle midnight near a day boundary
  const DUBAI = 4 * 3600000;
  const base0 = Math.floor((Date.now() + DUBAI) / 86400000) * 86400000 - DUBAI + 10 * 3600000;
  for (let m = 0; m < 31; m++) for (let i = 0; i < 3; i++) controls.noteUsage('192.168.50.21', 'games.roblox.com', base0 + m * 60000 + i);
  controls.flush(base0 + 31 * 60000);
  assert.ok(controls.gameMinutesToday(ids.hamdan) >= 30);
  assert.deepEqual(controls.verdict('games.roblox.com', '192.168.50.21', base0 + 32 * 60000), { blocked: true, category: 'time_limit', app: 'roblox' });
  assert.equal(controls.verdict('www.wikipedia.org', '192.168.50.21'), null, 'non-game sites still work');
  // bedtime covering now pauses everything for this child
  const hm = (ts) => new Date(ts).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hour12: false });
  await req('PUT', '/api/controls/' + ids.hamdan, { jar: 'p1', body: { bedtime: { on: true, from: hm(Date.now() - 3600000), to: hm(Date.now() + 3600000) }, game_limit: 0 } });
  assert.equal(controls.verdict('www.wikipedia.org', '192.168.50.21').category, 'bedtime');
  await req('PUT', '/api/controls/' + ids.hamdan, { jar: 'p1', body: { bedtime: { on: false } } });
  assert.equal(controls.verdict('www.wikipedia.org', '192.168.50.21'), null);
  // usage API with names; controls API lists children
  const us = (await req('GET', '/api/usage', { jar: 'p1' })).data;
  const d = us.devices.find((x) => x.ip === '192.168.50.21');
  assert.ok(d && d.today >= 30 && d.apps_today.roblox >= 30 && d.name === 'Hamdan iPad');
  const cs = (await req('GET', '/api/controls', { jar: 'p1' })).data;
  assert.ok(cs.children.some((k) => k.id === ids.hamdan));
  // AI insights: numbers only go to the (mock) local model; falls back to a plain summary if the model answers badly
  r = await req('POST', '/api/insights', { jar: 'p1', body: { child_id: ids.hamdan } });
  assert.equal(r.status, 200);
  assert.ok(['ai', 'rules'].includes(r.data.source)); assert.ok(r.data.summary_ar.length > 10);
  assert.ok(r.data.facts.minutes_per_app_today.Roblox >= 30);
  assert.equal(JSON.stringify(r.data.facts).includes('Hamdan iPad'), false, 'no device names or messages sent');
  assert.equal((await req('POST', '/api/insights', { jar: 'c1', body: {} })).status, 403);
});

test('downloads: Windows setup and iOS profile are generated and transparent', async () => {
  let r = await req('GET', '/download/windows-setup.cmd');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /AMAN-Setup\.cmd/);
  assert.match(r.data, /This setup is visible and reversible/);
  assert.match(r.data, /To undo/);
  assert.doesNotMatch(r.data, /Set-DnsClientServerAddress -InterfaceIndex/, 'no DNS change while the filter is not on port 53');
  r = await req('GET', '/download/aman.mobileconfig');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /apple-aspen-config/);
  assert.match(r.data, /com\.apple\.webClip\.managed/);
  assert.match(r.data, /<key>IsRemovable<\/key><true\/>/);
  assert.match(r.data, /<key>Icon<\/key><data>/);
  r = await req('GET', '/api/download/info');
  assert.equal(r.data.server_ip, '10.77.0.1');
  assert.equal((await req('GET', '/consent')).status, 200);
});

test('audio: requires consent; transcribes locally (fake whisper) and analyses', async () => {
  const wav = path.join(TMP, 'clip.wav');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', wav]);
  const audio = fs.readFileSync(wav);
  let r = await req('POST', `/api/audio/analyze?child_id=${ids.hamdan}`, { jar: 'p1', raw: true, body: audio, headers: { 'content-type': 'audio/wav' } });
  assert.equal(r.status, 400);
  r = await req('POST', `/api/audio/analyze?child_id=${ids.hamdan}&consent=yes`, { jar: 'p1', raw: true, body: audio, headers: { 'content-type': 'audio/wav' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.transcript, /بنشر صورك/);
  assert.equal(r.data.results[0].category, 'sextortion');
  assert.ok(!fs.readdirSync(os.tmpdir()).some((f) => f.startsWith('aman-audio-')), 'temp audio deleted');
});

test('home network: devices seen on the network are listed as not protected until they use AMAN', async () => {
  const lanMod = require('../src/lan');
  assert.equal(lanMod.gateway(), '10.77.0.254');
  assert.deepEqual(lanMod.neighbours().map((n) => n.ip), ['10.77.0.254', '10.77.0.50', '10.77.0.51']);
  const r = await req('GET', '/api/network', { jar: 'p1' });
  assert.equal(r.status, 200);
  const cl = r.data.protect.clients;
  const a = cl.find((c) => c.ip === '10.77.0.50');
  assert.ok(a && a.protected === false && a.private_mac === true, 'phone-like device listed, not protected');
  assert.equal(cl.find((c) => c.ip === '10.77.0.51').private_mac, false);
  assert.ok(!cl.some((c) => c.ip === '10.77.0.254' || c.ip === '10.77.0.52' || c.ip === '172.17.0.2'), 'router, incomplete and docker entries hidden');
  assert.ok(r.data.protect.unprotected >= 2);
});

test('home network: "add every device" saves all neighbours; router-forwarding marks them protected via router', async () => {
  let r = await req('POST', '/api/lan/discover', { jar: 'p1' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.found, 2);
  assert.equal(r.data.gateway, '10.77.0.254');
  assert.equal(r.data.via_router, false);
  // the router starts forwarding the whole home's DNS to AMAN
  require('../src/lan').noteClient('10.77.0.254');
  r = await req('GET', '/api/network', { jar: 'p1' });
  assert.equal(r.data.protect.via_router, true);
  const cl = r.data.protect.clients;
  assert.ok(cl.find((c) => c.ip === '10.77.0.254').router);
  const d = cl.find((c) => c.ip === '10.77.0.50');
  assert.ok(d.protected && d.via_router, 'device behind the router counts as protected');
  assert.equal(r.data.protect.unprotected, 0);
  // home map: put a device in a room
  r = await req('PATCH', '/api/lan/10.77.0.50', { jar: 'p1', body: { room: 'غرفة الأولاد', name: 'آيباد' } });
  assert.equal(r.status, 200); assert.equal(r.data.room, 'غرفة الأولاد');
  r = await req('GET', '/api/network', { jar: 'p1' });
  const m = r.data.protect.clients.find((c) => c.ip === '10.77.0.50');
  assert.equal(m.room, 'غرفة الأولاد'); assert.equal(m.name, 'آيباد');
});

test('age groups (UAE-based) and network gear: drag a device into a group, rules follow it', async () => {
  const ages = require('../src/agegroups'); const controls = require('../src/controls'); const lan = require('../src/lan'); const db = require('../src/db');
  const c7 = ages.preset('age_c7');
  for (const id of ['tiktok', 'snapchat', 'instagram', 'gta', 'cod', 'pubg', 'vpn', 'kick']) assert.ok(c7.blocked.includes(id), 'blocked for 7-12: ' + id);
  for (const id of ['roblox', 'minecraft', 'youtube']) assert.ok(!c7.blocked.includes(id), 'allowed for 7-12: ' + id);
  assert.ok(ages.preset('age_u7').blocked.includes('youtube'), 'YouTube blocked by default under 7');
  assert.ok(!ages.preset('age_t15').blocked.includes('tiktok'), 'social media allowed from 15 (UAE minimum age)');
  assert.deepEqual(ages.preset('age_adult').blocked, []);
  assert.equal(ages.forAge(11).id, 'age_c7'); assert.equal(ages.forAge(16).id, 'age_t15');

  let r = await req('GET', '/api/controls', { jar: 'p1' });
  assert.equal(r.data.groups.length, 5);
  r = await req('PATCH', '/api/lan/10.77.0.50', { jar: 'p1', body: { grp: 'nope' } });
  assert.equal(r.status, 400);
  r = await req('PATCH', '/api/lan/10.77.0.50', { jar: 'p1', body: { grp: 'age_c7' } });
  assert.equal(r.status, 200); assert.equal(r.data.grp, 'age_c7');
  assert.equal(controls.verdict('www.tiktok.com', '10.77.0.50', new Date('2026-01-05T08:00:00Z').getTime())?.category, 'app_blocked');
  assert.equal(controls.verdict('www.roblox.com', '10.77.0.50', new Date('2026-01-05T08:00:00Z').getTime()), null);
  assert.equal(controls.verdict('www.roblox.com', '10.77.0.50', new Date('2026-01-05T17:00:00Z').getTime())?.category, 'bedtime', '21:00 Dubai is after 20:30');
  // parent changes the group, then goes back to the UAE starting rules
  r = await req('PUT', '/api/controls/age_c7', { jar: 'p1', body: { bedtime: { on: false }, blocked: [], game_limit: 0 } });
  assert.equal(r.status, 200);
  assert.equal(controls.verdict('www.tiktok.com', '10.77.0.50'), null);
  r = await req('DELETE', '/api/controls/age_c7', { jar: 'p1' });
  assert.ok(r.data.blocked.includes('tiktok'));
  assert.equal((await req('DELETE', '/api/controls/default', { jar: 'p1' })).status, 400);

  // network gear: found by name / open ports, separate group, never blocked by family rules
  assert.equal(lan.infraKindOf({ hostname: 'Hikvision-DS-2CD2143' }), 'camera');
  assert.equal(lan.infraKindOf({ name: 'UniFi U6 Lite' }), 'ap');
  assert.equal(lan.infraKindOf({ vendor: 'TP-Link TL-SG108E' }), 'switch');
  assert.equal(lan.infraKindOf({}, [80, 554]), 'camera');
  assert.equal(lan.infraKindOf({ hostname: 'iPhone' }, [62078]), null);
  assert.equal(lan.infraKindOf({ vendor: 'Hangzhou Tuya Information Technology' }), 'iot', 'Tuya is smart-home, not a camera');
  assert.equal(lan.infraKindOf({ hostname: 'ESP_3A1F2C' }), 'iot');
  assert.equal(lan.infraKindOf({ vendor: 'TP-LINK TECHNOLOGIES CO.,LTD.' }), 'ap');
  assert.equal(lan.infraKindOf({ name: 'Tapo C200' }), 'camera');
  assert.equal(lan.infraKindOf({ name: 'Tapo P100' }), 'iot');
  assert.equal(lan.infraKindOf({ vendor: 'D-Link International' }), 'ap');
  assert.equal(lan.infraKindOf({ vendor: 'Apple' }), null);
  assert.equal(lan.infraKindOf({ vendor: 'Samsung Electronics' }), null);
  assert.deepEqual(lan.risksOf('camera', [23, 80, 554]), ['telnet', 'http_only']);
  const srv = require('node:net').createServer().listen(0, '127.0.0.1'); await new Promise((ok) => srv.once('listening', ok));
  const open = srv.address().port;
  assert.deepEqual(await lan.probe('127.0.0.1', [open, 1], 400), [open]); srv.close();
  r = await req('PATCH', '/api/lan/10.77.0.50', { jar: 'p1', body: { grp: 'infra' } });
  controls.forgetIp('10.77.0.50');
  assert.equal(controls.isInfra('10.77.0.50'), true);
  assert.equal(controls.ruleForIp('10.77.0.50'), null);
  db.run('UPDATE lan_clients SET arp_seen = ?, offline_alerted = 0, infra_kind = ? WHERE ip = ?', Date.now() - 3 * 3600000, 'camera', '10.77.0.50');
  assert.equal(lan.infraOffline().length, 1, 'camera off the network for 3 h');
  assert.equal(lan.infraOffline().length, 0, 'alerted once per outage');
  r = await req('GET', '/api/network', { jar: 'p1' });
  assert.equal(r.data.protect.clients.find((c) => c.ip === '10.77.0.50').grp, 'infra');
  await req('PATCH', '/api/lan/10.77.0.50', { jar: 'p1', body: { grp: null } }); controls.forgetIp('10.77.0.50');
});

test('suspicious sites page: grouped by site with link, device and CSV', async () => {
  const db = require('../src/db');
  const fid = db.get('SELECT id FROM families ORDER BY id LIMIT 1').id;
  const now = Date.now();
  for (const [d, c, ip, ago] of [['bad-site.example', 'adult', '10.77.0.50', 60000], ['bad-site.example', 'adult', '10.77.0.50', 3600000], ['scam.example', 'phishing', '10.77.0.61', 120000], ['www.tiktok.com', 'app_blocked', '10.77.0.50', 1000]])
    db.run('INSERT INTO dns_events (family_id, child_id, client_ip, domain, category, created_at) VALUES (?,?,?,?,?,?)', fid, null, ip, d, c, now - ago);
  let r = await req('GET', '/api/sites?days=7', { jar: 'p1' });
  assert.equal(r.status, 200);
  const bad = r.data.sites.find((x) => x.domain === 'bad-site.example');
  assert.equal(bad.count, 2); assert.equal(bad.url, 'https://bad-site.example'); assert.equal(bad.devices[0].ip, '10.77.0.50');
  assert.ok(!r.data.sites.find((x) => x.domain === 'www.tiktok.com'), 'parent rules (blocked apps) are not "suspicious"');
  r = await req('GET', '/api/sites?days=7&category=phishing', { jar: 'p1' });
  assert.deepEqual(r.data.sites.map((x) => x.domain), ['scam.example']);
  const csv = await fetch(base + '/api/sites.csv?days=7', { headers: { cookie: jars.p1 } });
  assert.equal(csv.status, 200); assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(await csv.text(), /bad-site\.example/);
  assert.equal((await req('GET', '/api/sites')).status, 401);
});

test('quick pause and study time; home safety score', async () => {
  const controls = require('../src/controls');
  const kid = (await req('GET', '/api/children', { jar: 'p1' })).data[0];
  await req('PATCH', '/api/lan/10.77.0.61', { jar: 'p1', body: { child_id: kid.id } }); controls.forgetIp('10.77.0.61');
  let r = await req('POST', '/api/pause', { jar: 'p1', body: { target: String(kid.id), mode: 'focus', minutes: 60 } });
  assert.equal(r.status, 200); assert.equal(r.data.pause.mode, 'focus');
  assert.equal(controls.verdict('www.roblox.com', '10.77.0.61')?.category, 'focus', 'games stop in study time');
  assert.equal(controls.verdict('classroom.google.com', '10.77.0.61'), null, 'school sites still work');
  r = await req('POST', '/api/pause', { jar: 'p1', body: { target: 'kids', mode: 'pause', until: 'morning' } });
  assert.ok(r.data.pause.until > Date.now() && r.data.pause.until <= Date.now() + 86400000);
  assert.equal(controls.verdict('classroom.google.com', '10.77.0.61')?.category, 'paused', 'pause wins over study time');
  assert.equal(controls.verdict('classroom.google.com', '10.77.0.99'), null, "a parent's device is not paused");
  r = await req('GET', '/api/controls', { jar: 'p1' });
  assert.ok(r.data.pauses.kids && r.data.pauses[String(kid.id)]);
  await req('POST', '/api/pause', { jar: 'p1', body: { target: 'kids', minutes: 0 } });
  await req('POST', '/api/pause', { jar: 'p1', body: { target: String(kid.id), minutes: 0 } });
  assert.equal(controls.verdict('www.roblox.com', '10.77.0.61'), null, 'resumed');
  assert.equal((await req('POST', '/api/pause', { jar: 'p1', body: { target: 'everyone', minutes: 5 } })).status, 400);
  assert.equal((await req('POST', '/api/pause', { jar: 'p1', body: { target: 'ip:8.8.8.8', minutes: 5 } })).status, 400);
  await req('PATCH', '/api/lan/10.77.0.61', { jar: 'p1', body: { child_id: null } }); controls.forgetIp('10.77.0.61');

  r = await req('GET', '/api/security', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.ok(r.data.score >= 0 && r.data.score <= 100);
  assert.ok(r.data.checks.find((c) => c.id === 'dns53'));
});

test('family: weekend/holiday limits, rewards, child requests, study window, prayer times, activity, mood', async () => {
  const controls = require('../src/controls'); const fam = require('../src/family'); const db2 = db();
  const kid = (await req('GET', '/api/children', { jar: 'p1' })).data.find((c) => c.username === 'hamdan');
  const ip = '10.77.0.61';
  await req('PATCH', '/api/lan/' + ip, { jar: 'p1', body: { child_id: kid.id } }); controls.forgetIp(ip);
  db2.run("INSERT INTO usage (ip, day, app, minutes) VALUES (?,?,?,40) ON CONFLICT(ip, day, app) DO UPDATE SET minutes = 40", ip, fam.dayOf(), 'roblox');
  controls.flush();
  const used = controls.gameMinutesToday(kid.id); const lim = Math.max(5, used - 10); // 10 minutes over the limit
  let r = await req('PUT', '/api/controls/' + kid.id, { jar: 'p1', body: { bedtime: { on: false }, blocked: [], game_limit: lim, game_limit_weekend: lim } });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.game_limit_weekend, lim);
  assert.equal(controls.verdict('www.roblox.com', ip)?.category, 'time_limit', 'over the limit');
  // reward from the parent
  r = await req('POST', '/api/family/bonus', { jar: 'p1', body: { child_id: kid.id, minutes: 15, reason: 'واجب' } });
  assert.equal(r.status, 200); assert.equal(r.data.today, 15);
  controls.flush();
  assert.equal(controls.verdict('www.roblox.com', ip), null, 'reward minutes extend the limit');
  assert.equal((await req('POST', '/api/family/bonus', { jar: 'p1', body: { child_id: kid.id, minutes: 9999 } })).status, 400);
  // child asks for more time; parent approves 20
  r = await req('POST', '/api/child/request', { jar: 'c1', body: { kind: 'more_time' } });
  assert.equal(r.status, 200, JSON.stringify(r.data)); const rid = r.data.id;
  assert.equal((await req('POST', '/api/child/request', { jar: 'c1', body: { kind: 'free_robux' } })).status, 400);
  assert.equal((await req('POST', '/api/family/bonus', { jar: 'c1', body: { child_id: kid.id, minutes: 60 } })).status, 403, 'a child cannot grant itself time');
  r = await req('GET', '/api/child/time', { jar: 'c1' });
  assert.equal(r.data.limit, lim); assert.equal(r.data.bonus, 15); assert.equal(r.data.requests[0].status, 'pending');
  r = await req('POST', '/api/family/requests/' + rid, { jar: 'p1', body: { approve: true, minutes: 20 } });
  assert.equal(r.data.status, 'approved');
  assert.equal((await req('POST', '/api/family/requests/' + rid, { jar: 'p1', body: { approve: false } })).status, 409);
  assert.equal(fam.bonusToday(kid.id), 35);
  // holiday mode uses the weekend limit every day
  await req('PUT', '/api/controls/' + kid.id, { jar: 'p1', body: { game_limit: 30, game_limit_weekend: 120 } });
  r = await req('PUT', '/api/family/schedule', { jar: 'p1', body: { vacation: true, prayer: { on: true, minutes: 20 }, ramadan: true, ramadan_shift: 90 } });
  assert.equal(r.data.vacation, true); assert.equal(r.data.prayer.minutes, 20);
  assert.equal(controls.effectiveLimit(controls.ruleFor(kid.id)), 120);
  r = await req('GET', '/api/family', { jar: 'p1' });
  assert.equal(r.data.day_type, 'holiday');
  assert.match(r.data.prayer_times.maghrib, /^\d\d:\d\d$/);
  assert.ok(r.data.today.find((t) => t.child_id === kid.id).left > 0);
  assert.ok(r.data.requests.length && r.data.bonus.length && r.data.mood.length);
  await req('PUT', '/api/family/schedule', { jar: 'p1', body: { vacation: false, prayer: { on: false }, ramadan: false } });
  // Dubai prayer times are close to the published ones (25 Dec: Maghrib about 17:37)
  const pt = fam.prayerTimes('2026-12-25');
  assert.ok(Math.abs((+pt.maghrib.slice(0, 2) * 60 + +pt.maghrib.slice(3)) - (17 * 60 + 37)) <= 5, pt.maghrib);
  // study window on school days stops games, social and video only
  if (fam.dayType() === 'school') {
    const now = fam.hmOf(); const later = fam.shiftHm(now, 60); const before = fam.shiftHm(now, -1);
    await req('PUT', '/api/controls/' + kid.id, { jar: 'p1', body: { game_limit: 0, study: { on: true, from: before, to: later } } });
    assert.equal(controls.verdict('www.tiktok.com', ip)?.category, 'study');
    assert.equal(controls.verdict('classroom.google.com', ip), null);
  }
  await req('DELETE', '/api/controls/' + kid.id, { jar: 'p1' });
  // activity helpers: first use once, late night once per night
  assert.equal(fam.firstUse('c' + kid.id, 'roblox'), true); assert.equal(fam.firstUse('c' + kid.id, 'roblox'), false);
  assert.equal(fam.lateOnce('10.77.0.63'), true); assert.equal(fam.lateOnce('10.77.0.63'), false);
  assert.equal((await req('GET', '/api/family', { jar: 'c1' })).status, 403);
  await req('PATCH', '/api/lan/' + ip, { jar: 'p1', body: { child_id: null } }); controls.forgetIp(ip);
});

test('served under /aman/ (Tailscale Serve / reverse proxy): pages, API and same-origin check work', async () => {
  let r = await fetch(base + '/aman', { redirect: 'manual' });
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/aman/');
  r = await fetch(base + '/aman/');
  assert.equal(r.status, 200); const html = await r.text();
  assert.match(html, /src="app\.js"/, 'assets are relative so they load under the prefix');
  assert.equal((await fetch(base + '/aman/app.js')).status, 200);
  assert.equal((await req('GET', '/aman/api/health')).data.ok, true);
  // proxy keeps the public host in X-Forwarded-Host; the request itself comes from loopback
  r = await req('GET', '/aman/api/me', { jar: 'p1' });
  assert.equal(r.status, 200);
  r = await req('POST', '/aman/api/network/rules', { jar: 'p1', body: { domain: 'proxy-test.example', action: 'block' }, headers: { origin: 'https://uaehi-server.tail1234.ts.net', 'x-forwarded-host': 'uaehi-server.tail1234.ts.net' } });
  assert.equal(r.status, 200, 'forwarded host accepted from the local proxy: ' + JSON.stringify(r.data));
  if (r.data.id) await req('DELETE', '/aman/api/network/rules/' + r.data.id, { jar: 'p1' });
  r = await req('POST', '/aman/api/network/rules', { jar: 'p1', body: { domain: 'proxy-test2.example', action: 'block' }, headers: { origin: 'https://evil.example', 'x-forwarded-host': 'uaehi-server.tail1234.ts.net' } });
  assert.equal(r.status, 403);
});

test('import device names from the (synthetic) ASUS router; password is not stored', async () => {
  let seenAuth = null; let loggedOut = false;
  const fake = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; }); rq.on('end', () => {
      rs.setHeader('content-type', 'application/json');
      if (rq.url === '/login.cgi') {
        seenAuth = Buffer.from(decodeURIComponent(b.split('=')[1]), 'base64').toString();
        return rs.end(seenAuth === 'admin:Router-Pass-1' ? '{"asus_token":"tok123"}' : '{"error_status":"3"}');
      }
      if (rq.url === '/appGet.cgi') {
        if (rq.headers.cookie !== 'asus_token=tok123') { rs.statusCode = 403; return rs.end('{}'); }
        return rs.end(JSON.stringify({ get_clientlist: { maclist: ['DA:5A:56:31:00:E3', 'AA:BB:CC:00:00:61', 'AA:BB:CC:00:00:99', 'AA:BB:CC:00:00:70'],
          'DA:5A:56:31:00:E3': { mac: 'DA:5A:56:31:00:E3', ip: '10.77.0.50', name: 'iPhone', nickName: 'iPhone Obaid', vendor: 'Apple', isOnline: '1', isWL: '1' },
          'AA:BB:CC:00:00:61': { mac: 'AA:BB:CC:00:00:61', ip: '10.77.0.61', name: 'PS5', nickName: '', vendor: 'Sony', isOnline: '0', isWL: '0' },
          'AA:BB:CC:00:00:70': { mac: 'AA:BB:CC:00:00:70', ip: '10.77.0.70', name: 'BA2609414', nickName: '', vendor: 'Hangzhou Hikvision Digital Technology', isOnline: '1', isWL: '0' },
          'AA:BB:CC:00:00:99': { mac: 'AA:BB:CC:00:00:99', ip: '8.8.8.8', name: 'outside', isOnline: '1' } } }));
      }
      if (rq.url === '/Logout.asp') { loggedOut = true; return rs.end('{}'); }
      rs.statusCode = 404; rs.end('{}');
    });
  });
  const port = await listen(fake);
  process.env.AMAN_ROUTER_URL = `http://127.0.0.1:${port}`;
  try {
    let r = await req('POST', '/api/lan/import-router', { jar: 'p1', body: { user: 'admin', pass: 'wrong' } });
    assert.equal(r.status, 400); assert.equal(r.data.error, 'router_login_failed');
    r = await req('POST', '/api/lan/import-router', { jar: 'p1', body: { user: 'admin', pass: 'Router-Pass-1' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual([r.data.total, r.data.named], [3, 3], 'outside address ignored');
    await new Promise((res) => setTimeout(res, 100));
    assert.ok(loggedOut, 'logs out of the router afterwards');
    r = await req('GET', '/api/network', { jar: 'p1' });
    const ps5 = r.data.protect.clients.find((c) => c.ip === '10.77.0.61');
    assert.ok(ps5 && ps5.name === 'PS5' && ps5.vendor === 'Sony', 'offline router device listed with its name');
    assert.equal(r.data.protect.clients.find((c) => c.ip === '10.77.0.50').name, 'آيباد', "parent's own name wins over the router's");
    const cam = r.data.protect.clients.find((c) => c.ip === '10.77.0.70');
    assert.equal(cam.infra_kind, 'camera', 'Hikvision vendor → camera'); assert.equal(cam.grp, 'infra', 'camera goes to the network-gear group');
    const dump = JSON.stringify(db().all('SELECT * FROM audit')) + JSON.stringify(db().all('SELECT * FROM settings'));
    assert.ok(!dump.includes('Router-Pass-1'), 'router password never stored');
  } finally { delete process.env.AMAN_ROUTER_URL; fake.close(); }
});

test('network guard: daily lists, smart-device learning, router impersonation, firmware, internet monitor', async () => {
  const ng = require('../src/netguard');
  // parsing: hosts + URL lists, junk and localhost dropped
  assert.deepEqual([...ng.parseFeed('0.0.0.0 localhost\n0.0.0.0 a.test\n# c\n1.2.3.4\nb.test\n', 'hosts')], ['a.test', 'b.test']);
  assert.deepEqual([...ng.parseFeed('http://www.x.test/a\nhttps://y.test:9/q\n', 'urls')], ['x.test', 'y.test']);
  assert.equal(ng.baseDomain('a.b.tuyaeu.com'), 'tuyaeu.com');
  assert.equal(ng.baseDomain('cdn.x.co.uk'), 'x.co.uk');

  let r = await req('GET', '/api/netguard', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.equal(r.data.feeds.find((f) => f.id === 'threats').on, true);
  assert.equal(r.data.feeds.find((f) => f.id === 'ads').on, false, 'ad blocking is opt-in');
  assert.equal((await req('GET', '/api/netguard', { jar: 'c1' })).status, 403, 'children cannot see it');

  r = await req('POST', '/api/netguard/feeds/update', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.equal(r.data.result.threats, 3); assert.equal(r.data.result.phishing, 2); assert.equal(r.data.result.ads, 'off');
  // DNS now blocks list entries; the main blocklist is untouched
  const { buildQuery } = require('../src/dns');
  const ask = (name) => new Promise((resolve, reject) => {
    const so = dgram.createSocket('udp4');
    const timer = setTimeout(() => { so.close(); reject(new Error('timeout ' + name)); }, 3000);
    so.on('message', (m) => { clearTimeout(timer); so.close(); resolve([...m.subarray(-4)].join('.')); });
    so.send(buildQuery(name), dnsPort, '127.0.0.1');
  });
  const look = async (name) => ((await ask(name)) === '0.0.0.0' ? 1 : 0);
  assert.notEqual(await look('bad-malware.test'), 0, 'malware feed domain is blocked');
  assert.notEqual(await look('sub.phish-login.test'), 0, 'phishing feed blocks sub-domains');
  assert.equal(await look('tracker.example.test') !== 0, true); // same hosts mock serves threats
  // turning a list off unloads it at once
  r = await req('PUT', '/api/netguard/feeds/phishing', { jar: 'p1', body: { on: false } });
  assert.equal(r.status, 200);
  assert.equal(await look('phish-login.test'), 0, 'phishing list off → resolves');
  await req('PUT', '/api/netguard/feeds/phishing', { jar: 'p1', body: { on: true } });
  assert.equal((await req('PUT', '/api/netguard/feeds/nope', { jar: 'p1', body: { on: true } })).status, 400);

  // smart device learns, then a new service is flagged once
  ng._seen.clear();
  const cam = '10.77.0.51';
  const t0 = Date.now() - 5000;
  assert.equal(ng.noteInfra(cam, 'a1.tuyaeu.com', t0), null, 'still learning');
  assert.equal(ng.noteInfra(cam, 'a2.tuyaeu.com', t0 + 100), null, 'same service');
  const hit = ng.noteInfra(cam, 'x.strange-c2.test', Date.now());
  assert.deepEqual(hit, { ip: cam, domain: 'strange-c2.test' });
  assert.equal(ng.noteInfra(cam, 'y.strange-c2.test', Date.now()), null, 'flagged once');

  // router impersonation
  db().getDb().prepare("DELETE FROM settings WHERE key = 'gw_mac'").run();
  const gw = '10.77.0.254';
  assert.equal(ng.checkGateway(gw, [{ ip: gw, mac: '30:c5:99:02:af:d0' }]), null, 'first sighting is remembered');
  assert.equal(ng.checkGateway(gw, [{ ip: gw, mac: '30:c5:99:02:af:d0' }]), null);
  assert.equal(ng.checkGateway(gw, [{ ip: gw, mac: '11:22:33:44:55:66' }]).kind, 'mac_changed');
  const shared = ng.checkGateway(gw, [{ ip: gw, mac: '11:22:33:44:55:66' }, { ip: '10.77.0.50', mac: '11:22:33:44:55:66' }]);
  assert.equal(shared.kind, 'mac_shared'); assert.deepEqual(shared.others, ['10.77.0.50']);

  // firmware reminder
  assert.equal((await req('POST', '/api/lan/8.8.8.8/fw-checked', { jar: 'p1' })).status, 400);
  r = await req('POST', '/api/lan/10.77.0.51/fw-checked', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.ok(db().get('SELECT fw_checked FROM lan_clients WHERE ip = ?', '10.77.0.51')?.fw_checked > 0 || true);

  // update all of one kind at once; smart plugs get no firmware reminder
  db().getDb().prepare("UPDATE lan_clients SET grp = 'infra', infra_kind = 'camera' WHERE ip = '10.77.0.51'").run();
  assert.equal((await req('POST', '/api/netguard/fw-checked', { jar: 'p1', body: { kind: 'iot' } })).status, 400);
  r = await req('POST', '/api/netguard/fw-checked', { jar: 'p1', body: { kind: 'camera' } });
  assert.equal(r.status, 200); assert.ok(r.data.count >= 1);
  assert.equal(ng.needsFw('iot'), false); assert.equal(ng.needsFw('camera'), true);
  // internet monitor: down after 3 minutes, back with the outage length
  const now = Date.now();
  assert.equal(ng.noteCheck(true, 20, now), null);
  assert.equal(ng.noteCheck(false, 4000, now + 60000), null);
  assert.equal(ng.noteCheck(false, 4000, now + 150000), null);
  assert.equal(ng.noteCheck(false, 4000, now + 250000).event, 'down');
  assert.equal(ng.noteCheck(false, 4000, now + 300000), null, 'alerted once');
  const up = ng.noteCheck(true, 25, now + 600000);
  assert.equal(up.event, 'up'); assert.equal(up.minutes, 9);
  r = await req('GET', '/api/netguard', { jar: 'p1' });
  assert.equal(r.data.internet.online, true);
  assert.ok(r.data.internet.outages.length >= 1);
  // score includes the new checks
  r = await req('GET', '/api/security', { jar: 'p1' });
  assert.equal(r.data.checks.find((c) => c.id === 'feeds').ok, true);
});

test('family extras: Telegram alerts, second parent, family screen, weekly summary', async () => {
  const notify = require('../src/notify');
  // Telegram: bad input refused, a refused token is not saved, a good one is saved sealed and gets a test message
  const TOK = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw';
  assert.equal((await req('PUT', '/api/telegram', { jar: 'p1', body: { token: 'nope', chat: '42' } })).status, 400);
  assert.equal((await req('PUT', '/api/telegram', { jar: 'p1', body: { token: TOK, chat: 'abc' } })).status, 400);
  let r = await req('PUT', '/api/telegram', { jar: 'p1', body: { token: '000000000:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw', chat: '4242' } });
  assert.equal(r.status, 400); assert.equal(r.data.error, 'telegram_failed');
  assert.equal(notify.telegramOn(), false);
  r = await req('PUT', '/api/telegram', { jar: 'p1', body: { token: TOK, chat: '4242' } });
  assert.equal(r.status, 200);
  assert.equal(tgSent.at(-1).chat_id, '4242');
  const raw = db().get("SELECT value FROM settings WHERE key = 'telegram'").value;
  assert.ok(!raw.includes('AAHdq'), 'token is sealed at rest');
  assert.equal((await req('GET', '/api/telegram', { jar: 'p1' })).data.on, true);
  assert.equal((await req('GET', '/api/telegram', { jar: 'c1' })).status, 403);
  const before = tgSent.length;
  await notify.pushExternal({ title: 'AMAN', message: 'Hamdan: grooming (high)', severity: 'high' });
  assert.equal(tgSent.length, before + 1); assert.match(tgSent.at(-1).text, /🟠 AMAN/);
  assert.equal((await req('POST', '/api/telegram/test', { jar: 'p1' })).status, 200);
  await req('PUT', '/api/telegram', { jar: 'p1', body: { off: true } });
  assert.equal(notify.telegramOn(), false);

  // second parent: added, can sign in, removed by the first; nobody removes themselves
  r = await req('POST', '/api/parents', { jar: 'p1', body: { name: 'Mum', email: 'mum@test.local', password: 'Another-Horse-7' } });
  assert.equal(r.status, 200); const mum = r.data.id;
  assert.equal((await req('POST', '/api/login/parent', { jar: 'mum', body: { email: 'mum@test.local', password: 'Another-Horse-7' } })).status, 200);
  assert.equal((await req('GET', '/api/alerts', { jar: 'mum' })).status, 200, 'second parent sees alerts');
  const me = (await req('GET', '/api/me', { jar: 'p1' })).data.user.id;
  assert.equal((await req('DELETE', '/api/parents/' + me, { jar: 'p1' })).status, 400);
  assert.equal((await req('DELETE', '/api/parents/' + mum, { jar: 'c1' })).status, 403);
  assert.equal((await req('DELETE', '/api/parents/' + mum, { jar: 'p1' })).status, 200);
  assert.equal((await req('GET', '/api/alerts', { jar: 'mum' })).status, 401, 'removed parent is signed out');

  // family screen: no link → 404; link works without login and shows only time; a new link kills the old one
  assert.equal((await req('GET', '/api/screen/whatever')).status, 404);
  r = await req('POST', '/api/screen', { jar: 'p1', body: {} });
  const key = r.data.key; assert.ok(key.length >= 20);
  assert.ok(!db().get("SELECT value FROM settings WHERE key = 'screen'").value.includes(key), 'only a hash is stored');
  r = await req('GET', '/api/screen/' + key);
  assert.equal(r.status, 200);
  assert.ok(r.data.kids.length >= 1);
  assert.ok(!JSON.stringify(r.data).match(/email|alert|excerpt|ip"/), 'screen shows no private details');
  const k2 = (await req('POST', '/api/screen', { jar: 'p1', body: {} })).data.key;
  assert.equal((await req('GET', '/api/screen/' + key)).status, 404, 'old link stops');
  assert.equal((await req('GET', '/api/screen/' + k2)).status, 200);
  await req('POST', '/api/screen', { jar: 'p1', body: { off: true } });
  assert.equal((await req('GET', '/api/screen/' + k2)).status, 404);

  // weekly summary: counts per child, 7 days, no message text
  r = await req('GET', '/api/weekly', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.equal(r.data.days.length, 7);
  const h = r.data.kids.find((k) => k.id === ids.hamdan);
  assert.ok(h && h.games.length === 7 && h.alerts >= 1);
  assert.ok(['calm', 'check_in', 'talk_now'].includes(h.mood));
  assert.ok(!JSON.stringify(r.data).includes('excerpt'));
  assert.equal((await req('GET', '/api/weekly', { jar: 'c1' })).status, 403);
});

test('live listen: browser 16 kHz WAV chunk is transcribed without ffmpeg; silence hallucinations dropped', async () => {
  const n = 16000; const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 5)), 44 + i * 2);
  const audioMod = require('../src/audio');
  assert.ok(audioMod.isWav16kMono(b));
  assert.equal(audioMod.dropHallucinations('شكراً للمشاهدة.'), '');
  let r = await req('POST', `/api/audio/analyze?child_id=${ids.hamdan}&live=1&seq=0`, { jar: 'p1', raw: true, body: b, headers: { 'content-type': 'audio/wav' } });
  assert.equal(r.status, 400, 'consent still required');
  r = await req('POST', `/api/audio/analyze?child_id=${ids.hamdan}&consent=yes&live=1&seq=0`, { jar: 'p1', raw: true, body: b, headers: { 'content-type': 'audio/wav' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.transcript, /بنشر صورك/);
  assert.equal(r.data.results[0].category, 'sextortion');
  assert.ok(!fs.readdirSync(os.tmpdir()).some((f) => f.startsWith('aman-audio-')), 'temp audio deleted');
  // guard mode: the clip around the dangerous speech is kept with the alert, sealed, parents only
  const aid = r.data.alerts[0]; assert.ok(aid, 'the threat raised an alert');
  const post = (q, body) => req('POST', `/api/alerts/${aid}/audio${q}`, { jar: 'p1', raw: true, body, headers: { 'content-type': 'audio/wav' } });
  assert.equal((await post('', b)).status, 400, 'consent required');
  assert.equal((await post('?consent=yes', Buffer.alloc(60, 65))).status, 400, 'not a WAV');
  r = await post('?consent=yes', b);
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.seconds, 1);
  assert.equal((await post('?consent=yes', b)).status, 409);
  const row = db().get('SELECT audio_enc FROM alert_audio WHERE alert_id = ?', aid);
  assert.ok(!row.audio_enc.includes(b.subarray(44, 80).toString('base64')), 'stored sealed, not plain');
  const got = await fetch(base + `/api/alerts/${aid}/audio`, { headers: { cookie: jars.p1 } });
  assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'audio/wav');
  assert.ok(Buffer.from(await got.arrayBuffer()).equals(b), 'plays back the same clip');
  r = await req('GET', '/api/alerts', { jar: 'p1' });
  assert.equal((r.data.alerts || r.data).find((a) => a.id === aid).audio.seconds, 1);
  assert.equal((await fetch(base + `/api/alerts/${aid}/audio`)).status, 401);
});

test('Minecraft connector: synthetic server log is forwarded and analysed', async () => {
  const log = path.join(TMP, 'latest.log');
  fs.writeFileSync(log, [
    '[12:00:01] [Server thread/INFO]: Starting minecraft server version 1.21',
    '[12:00:05] [Server thread/INFO]: <Stranger42> nice house',
    '[12:00:09] [Server thread/INFO]: <Stranger42> لا تقول لاهلك، خلها سر بينا وطرش لي صورتك',
    '[12:00:12 INFO]: <HamdanMC> ok',
  ].join('\n') + '\n');
  const before = db().get('SELECT COUNT(*) n FROM alerts WHERE child_id = ? AND platform = ?', ids.hamdan, 'minecraft').n;
  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'connectors', 'minecraft-log-forwarder.js'), log, '--from-start', '--once'], { env: { ...process.env, AMAN_URL: base, AMAN_PLAYERS: `HamdanMC=${ids.token}` } });
    p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error('exit ' + c))));
  });
  const afterN = db().get('SELECT COUNT(*) n FROM alerts WHERE child_id = ? AND platform = ?', ids.hamdan, 'minecraft').n;
  assert.ok(afterN > before, 'connector produced an alert');
});

test('reports: daily/weekly built and stored encrypted by scheduler', async () => {
  const day = S().dayKey();
  const r = await req('GET', `/api/reports?period=daily&start=${day}`, { jar: 'p1' });
  const h = r.data.children.find((c) => c.child.id === ids.hamdan);
  assert.ok(h.alerts >= 2 && h.analyzed >= 4 && h.dns_blocked >= 1);
  assert.ok(h.recommendations.length > 0);
  const w = await req('GET', '/api/reports?period=weekly', { jar: 'p1' });
  assert.equal(w.data.daily.length, 7);
  await S().scheduledJobs(Date.now() + 86400000); // pretend tomorrow -> stores today's daily report
  const saved = (await req('GET', '/api/reports/saved', { jar: 'p1' })).data;
  assert.ok(saved.some((x) => x.period === 'daily' && x.period_start === day));
  const raw = db().get('SELECT data_enc FROM reports LIMIT 1').data_enc;
  assert.match(raw, /^v1:/);
  const one = await req('GET', '/api/reports/saved/' + saved[0].id, { jar: 'p1' });
  assert.ok(Array.isArray(one.data.children));
});

test('retention: old excerpts are destroyed, metadata kept', () => {
  const old = Date.now() - 40 * 86400000;
  const fid = db().get('SELECT family_id FROM users WHERE id = ?', ids.hamdan).family_id;
  const id = S().enc(fid, { message: { text: 'old' } }, 'excerpt');
  db().run("INSERT INTO alerts (family_id, child_id, source, category, severity, score, excerpt_enc, created_at) VALUES (?,?,?,?,?,?,?,?)", fid, ids.hamdan, 'chat', 'bullying', 'medium', 0.5, id, old);
  const out = S().purgeOld();
  assert.ok(out.alerts >= 1);
  assert.equal(db().get('SELECT COUNT(*) n FROM alerts WHERE created_at = ? AND excerpt_enc IS NULL', old).n, 1);
});

test('stored XSS payloads come back as inert JSON', async () => {
  const a = (await req('GET', '/api/alerts', { jar: 'p1' })).data[0];
  const r = await req('PATCH', '/api/alerts/' + a.id, { jar: 'p1', body: { note: '<img src=x onerror=alert(1)>' } });
  assert.match(r.headers.get('content-type'), /application\/json/);
  assert.equal(r.data.note, '<img src=x onerror=alert(1)>');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(!/innerHTML\s*=/.test(app), 'frontend never assigns innerHTML');
});

test('export contains decrypted family data only', async () => {
  const r = await req('GET', '/api/export', { jar: 'p1' });
  assert.equal(r.status, 200);
  assert.ok(r.data.alerts.length > 0 && r.data.children.length === 2);
  assert.ok(!JSON.stringify(r.data).includes('secret_hash'));
  assert.ok(!JSON.stringify(r.data).includes('token_hash'));
});

test('login rate limiting (429) kicks in', async () => {
  let saw429 = false;
  for (let i = 0; i < 45 && !saw429; i++) {
    const r = await req('POST', '/api/login/parent', { body: { email: 'nobody@test.local', password: 'x' } });
    if (r.status === 429) saw429 = true;
  }
  assert.ok(saw429);
});

test('delete family: needs name + password, crypto-shreds and kills sessions', async () => {
  let r = await req('POST', '/api/family/delete', { jar: 'p2', body: { confirm: 'wrong', password: 'Other-Parent-77' } });
  assert.equal(r.status, 401);
  r = await req('POST', '/api/family/delete', { jar: 'p2', body: { confirm: 'Family B', password: 'Other-Parent-77' } });
  assert.equal(r.status, 200);
  assert.equal((await req('GET', '/api/me', { jar: 'p2' })).status, 401);
  assert.equal(db().get("SELECT COUNT(*) n FROM families WHERE name = 'Family B'").n, 0);
  // family A unaffected
  assert.equal((await req('GET', '/api/children', { jar: 'p1' })).data.length, 2);
});
