const fs = require('fs'), path = require('path'); const T = __dirname;
fs.rmSync(path.join(T, 'data4'), { recursive: true, force: true });
Object.assign(process.env, { AMAN_DATA_DIR: path.join(T, 'data4'), OLLAMA_URL: 'http://127.0.0.1:9', AMAN_DNS_PORT: '25357', AMAN_DNS_HOST: '127.0.0.1', AMAN_SERVER_IP: '192.168.50.198', AMAN_ARP_FILE: path.join(T, 'arp'), AMAN_ROUTE_FILE: path.join(T, 'route'), AMAN_PROBE: '0', AMAN_FEEDS_AUTO: '0', AMAN_NET_MONITOR: '0' }); 
(async () => {
  const app = await require('/home/user/alsalami/aman-ai/server.js').start({ port: 4796, host: '127.0.0.1', portalPort: 0 });
  const pw = require('playwright'); const b = await pw.chromium.launch();
  const c0 = await b.newContext({ locale: 'ar' }); const p0 = await c0.newPage();
  await p0.goto('http://localhost:4796/aman/');
  await p0.evaluate(async () => { const h = { 'content-type': 'application/json', 'x-aman': '1' };
    await fetch('/api/setup', { method: 'POST', headers: h, body: JSON.stringify({ family_name: 'T', name: 'P', email: 'p@t.local', password: 'Correct-Horse-9' }) });
    await fetch('/api/children', { method: 'POST', headers: h, body: JSON.stringify({ name: 'عبيد', username: 'obaid', pin: '1234', age: 11 }) });
    await fetch('/api/lan/discover', { method: 'POST', headers: h });
    const kids = await (await fetch('/api/children')).json();
    const P = (ip, b) => fetch('/api/lan/' + ip, { method: 'PATCH', headers: h, body: JSON.stringify(b) });
    await P('192.168.50.10', { name: 'آيباد عبيد', child_id: kids[0].id, grp: 'age_c7', room: 'غرفة الأولاد' });
    await P('192.168.50.11', { name: 'PS5', child_id: kids[0].id, grp: 'age_c7', room: 'الصالة' });
    await P('192.168.50.12', { name: 'Hikvision Cam Gate', room: 'الحوش' });
    await P('192.168.50.13', { name: 'UniFi U6 Lite' }); await P('192.168.50.15', { name: 'BA2609414' }); await fetch('/api/lan/192.168.50.15', { method: 'GET' });
    await P('192.168.50.14', { name: 'iPhone Mama', grp: 'age_adult' });
  });
  const cookies = await c0.cookies();
  const errs = [];
  const shot = async (name, opts, hash, more) => {
    const c = await b.newContext({ locale: 'ar', ...opts }); await c.addCookies(cookies); await c.addInitScript(() => localStorage.setItem('aman_map_group', 'child')); const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(name + ': ' + e.message)); p.on('response', (r) => r.status() === 404 && errs.push(name + ' 404 ' + r.url()));
    await p.goto('http://localhost:4796/aman/' + hash); await p.waitForTimeout(2500);
    if (more) { await p.locator('.nav-more').click(); await p.waitForTimeout(200); }
    await p.screenshot({ path: path.join(T, name + '.png') });
    const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (w > 0) errs.push(name + ' horizontal overflow ' + w);
    await c.close();
  };
  require('/home/user/alsalami/aman-ai/src/db.js').run("UPDATE lan_clients SET vendor = 'Hangzhou Hikvision Digital Technology' WHERE ip = '192.168.50.15'"); await require('/home/user/alsalami/aman-ai/src/lan.js').classify(require('/home/user/alsalami/aman-ai/src/lan.js').neighbours());
  { const db = require('/home/user/alsalami/aman-ai/src/db.js'); const f = db.get('SELECT id FROM families LIMIT 1').id; const n = Date.now();
    for (const [d, c, ip, a] of [['xvideos-example.com', 'adult', '192.168.50.10', 300000], ['xvideos-example.com', 'adult', '192.168.50.10', 900000], ['free-robux-gift.example', 'phishing', '192.168.50.11', 3600000], ['omegle-like.example', 'anonchat', '192.168.50.14', 7200000]])
      db.run('INSERT INTO dns_events (family_id, child_id, client_ip, domain, category, created_at) VALUES (?,?,?,?,?,?)', f, null, ip, d, c, n - a); }
  { const S = require('/home/user/alsalami/aman-ai/src/service.js'); const db = require('/home/user/alsalami/aman-ai/src/db.js'); const f = db.get('SELECT id FROM families LIMIT 1').id; const kid = db.get("SELECT id FROM users WHERE role = 'child' LIMIT 1");
    await S.processMessages({ familyId: f, child: kid, platform: 'roblox', source: 'connector', messages: [{ sender: 'Stranger42', text: 'لا تقول لاهلك، خلها سر بينا وطرش لي صورتك', direction: 'in' }] });
    await S.processMessages({ familyId: f, child: kid, platform: 'discord', source: 'connector', messages: [{ sender: 'x_boy', text: 'انت غبي وما احد يحبك، بنضربك بكرة في المدرسة', direction: 'in' }] }); }
  { const db = require('/home/user/alsalami/aman-ai/src/db.js'); const fam = require('/home/user/alsalami/aman-ai/src/family.js'); const f = db.get('SELECT id FROM families LIMIT 1').id; const kid = db.get("SELECT id FROM users WHERE role = 'child' LIMIT 1").id;
    require('/home/user/alsalami/aman-ai/src/controls.js').setRule(kid, { bedtime: { on: true, from: '21:30', to: '06:00' }, blocked: [], game_limit: 90, game_limit_weekend: 150, study: { on: true, from: '16:00', to: '19:00' } });
    db.run("INSERT INTO usage (ip, day, app, minutes) VALUES ('192.168.50.10', ?, 'roblox', 55)", fam.dayOf());
    fam.request(f, kid, 'homework'); fam.grant(f, kid, 15, 'reading');
    fam.note(f, kid, 'new_app', 'discord', '192.168.50.10'); fam.note(f, kid, 'late_night', 'آيباد عبيد', '192.168.50.10'); fam.note(f, kid, 'bonus', '15|reading');
    fam.setSchedule({ prayer: { on: true, minutes: 15 } });
    const ng = require('/home/user/alsalami/aman-ai/src/netguard.js'); const fs2 = require('fs'); const fd = path.join(T, 'data4', 'feeds'); fs2.mkdirSync(fd, { recursive: true });
    fs2.writeFileSync(path.join(fd, 'threats.txt'), Array.from({ length: 2400 }, (_, i) => `m${i}.test`).join('\n')); fs2.writeFileSync(path.join(fd, 'phishing.txt'), Array.from({ length: 610 }, (_, i) => `p${i}.test`).join('\n'));
    db.run("INSERT INTO settings (key, value) VALUES ('feeds', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify({ threats: { on: true, updated_at: Date.now() - 3 * 3600000, count: 2400 }, phishing: { on: true, updated_at: Date.now() - 3 * 3600000, count: 610 }, ads: { on: false } }));
    for (let i = 0; i < 30; i++) ng.noteCheck(true, 18 + (i % 7));
    db.run("INSERT INTO outages (started_at, ended_at) VALUES (?, ?)", Date.now() - 86400000, Date.now() - 86400000 + 9 * 60000);
    for (let i = 0; i < 14; i++) db.run("INSERT INTO lan_clients (ip, first_seen, last_seen, queries, hostname, vendor, grp, infra_kind) VALUES (?,?,?,0,?,?,'infra',?) ON CONFLICT(ip) DO UPDATE SET grp='infra', infra_kind=excluded.infra_kind, vendor=excluded.vendor", '192.168.50.' + (100 + i), Date.now(), Date.now(), null, i % 3 ? 'Tuya Smart Inc' : 'Hangzhou Hikvision Digital Tech', i % 3 ? 'iot' : 'camera');
    const cam = db.get("SELECT ip FROM lan_clients WHERE grp = 'infra' LIMIT 1"); if (cam) db.run('UPDATE lan_clients SET fw_checked = ? WHERE ip = ?', Date.now() - 20 * 86400000, cam.ip);
    db.run("INSERT INTO settings (key, value) VALUES ('gw_mac', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify({ ip: '192.168.50.1', mac: 'aa:bb:cc:00:11:22', at: Date.now() })); }
  { const demo = require('/home/user/alsalami/aman-ai/src/demo.js'); const db = require('/home/user/alsalami/aman-ai/src/db.js'); const f = db.get('SELECT id FROM families LIMIT 1').id; await demo.seed(f);
    // a couple of reviewed alerts so the decision log has entries
    const al = db.all("SELECT id FROM alerts WHERE family_id = ? ORDER BY id DESC LIMIT 2", f); for (const a of al) db.run("UPDATE alerts SET status='resolved', acked_at=? WHERE id=?", Date.now(), a.id);
    const S = require('/home/user/alsalami/aman-ai/src/service.js'); const u = db.get("SELECT id FROM users WHERE role='parent' LIMIT 1").id; S.audit(f, u, 'alert_resolved', String(al[0]?.id || 1)); S.audit(f, u, 'dns_rule', 'block tiktok.com'); }
  const which = (process.argv[2] || 'all').split(',');
  const want = (n) => which.includes('all') || which.includes(n);
  if (want('dash')) await shot('dash', { viewport: { width: 1440, height: 1100 } }, '#/');
  if (want('dark')) await shot('dash-dark', { viewport: { width: 1440, height: 1100 }, colorScheme: 'dark' }, '#/');
  if (want('phone')) await shot('dash-phone', pw.devices['iPhone 13'], '#/');
  if (want('alerts')) await shot('alerts', { viewport: { width: 1440, height: 1000 } }, '#/alerts');
  if (want('map')) await shot('map', { viewport: { width: 1440, height: 1000 } }, '#/map');
  if (want('time')) await shot('time', { viewport: { width: 1440, height: 1300 } }, '#/time');
  if (want('games')) await shot('games', { viewport: { width: 1440, height: 1500 } }, '#/games');
  if (want('dashfull')) { const c = await b.newContext({ locale: 'ar', viewport: { width: 1440, height: 1000 } }); await c.addCookies(cookies); const p = await c.newPage(); p.on('pageerror', (e) => errs.push('dashfull: ' + e.message)); await p.goto('http://localhost:4796/aman/#/'); await p.waitForTimeout(2500); await p.screenshot({ path: path.join(T, 'dash-full.png'), fullPage: true }); await c.close(); }
  if (want('network')) { const c = await b.newContext({ locale: 'ar', viewport: { width: 1440, height: 1000 } }); await c.addCookies(cookies); const p = await c.newPage(); p.on('pageerror', (e) => errs.push('network: ' + e.message)); p.on('console', (m) => m.type() === 'error' && console.log('console', m.text())); await p.goto('http://localhost:4796/aman/#/network'); await p.waitForTimeout(2500); const n = await p.locator('h2', { hasText: 'حارس الشبكة' }).count(); console.log('ng cards', n, await p.evaluate(() => [...document.querySelectorAll('h2')].map((h) => h.textContent).join(' / ') + ' ## ' + (document.querySelector('.error, .err, .toast')?.textContent || ''))); const card = p.locator('section', { has: p.locator('h2', { hasText: 'حارس الشبكة' }) }).first(); if (n) await card.screenshot({ path: path.join(T, 'netguard.png') }); else await p.screenshot({ path: path.join(T, 'netguard.png'), fullPage: true }); await c.close(); }
  if (want('weekly')) await shot('weekly', { viewport: { width: 1280, height: 1000 } }, '#/weekly');
  if (want('screen')) { const c0b = await b.newContext({ locale: 'ar', viewport: { width: 1400, height: 1000 } }); await c0b.addCookies(cookies); const pp = await c0b.newPage(); await pp.goto('http://localhost:4796/aman/#/'); await pp.waitForTimeout(800); const key = await pp.evaluate(async () => (await (await fetch('/aman/api/screen', { method: 'POST', headers: { 'content-type': 'application/json', 'x-aman': '1' }, body: '{}' })).json()).key); await c0b.close();
    const c = await b.newContext({ locale: 'ar', viewport: { width: 1600, height: 900 } }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push('screen: ' + e.message)); await p.goto('http://localhost:4796/aman/#/screen/' + key); await p.waitForTimeout(2500); await p.screenshot({ path: path.join(T, 'screen.png') }); await c.close(); }
  if (want('dashmood')) { const c = await b.newContext({ locale: 'ar', viewport: { width: 1440, height: 1000 } }); await c.addCookies(cookies); const p = await c.newPage(); await p.goto('http://localhost:4796/aman/#/'); await p.waitForTimeout(2500); const m = p.locator('section', { has: p.locator('h2', { hasText: 'كيف كان أسبوع' }) }).first(); await m.screenshot({ path: path.join(T, 'mood.png') }); await c.close(); }
  if (want('charter')) await shot('charter', { viewport: { width: 1200, height: 1100 } }, '#/charter');
  if (want('emergency')) await shot('emergency', { viewport: { width: 1200, height: 1100 } }, '#/emergency');
  if (want('pitch')) await shot('pitch', { viewport: { width: 1400, height: 1500 } }, '#/pitch');
  if (want('pitchdark')) await shot('pitch-dark', { viewport: { width: 1400, height: 1500 }, colorScheme: 'dark' }, '#/pitch');
  if (want('incident')) await shot('incident', { viewport: { width: 1100, height: 1400 } }, '#/incident/1');
  if (want('settings')) await shot('settings', { viewport: { width: 1400, height: 1700 } }, '#/settings');
  if (want('sites')) await shot('sites', { viewport: { width: 1400, height: 800 } }, '#/sites');
  if (want('analyze')) await shot('analyze', { viewport: { width: 1200, height: 1800 } }, '#/analyze');
  if (want('present')) await shot('present', { viewport: { width: 1400, height: 900 } }, '#/present');
  if (want('decisions')) await shot('decisions', { viewport: { width: 1100, height: 1000 } }, '#/decisions');
  if (want('school')) await shot('school', { viewport: { width: 1100, height: 1100 } }, '#/school');
  if (want('kid')) { const c = await b.newContext({ locale: 'ar', ...pw.devices['iPhone 13'] }); const p = await c.newPage(); await p.goto('http://localhost:4796/aman/#/login'); await p.waitForTimeout(500); const fc = require('/home/user/alsalami/aman-ai/src/db.js').get('SELECT family_code FROM families LIMIT 1').family_code;
    const st = await p.evaluate(async (fc) => (await fetch('/api/login/child', { method: 'POST', headers: { 'content-type': 'application/json', 'x-aman': '1' }, body: JSON.stringify({ family_code: fc, username: 'obaid', pin: '1234' }) })).status, fc); console.log('child login', st);
    await p.goto('http://localhost:4796/aman/#/'); await p.reload(); await p.waitForTimeout(2000); await p.screenshot({ path: path.join(T, 'kid.png') }); await c.close(); }
  if (want('login')) { const c = await b.newContext({ locale: 'ar', viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto('http://localhost:4796/aman/#/login'); await p.waitForTimeout(1000); await p.screenshot({ path: path.join(T, 'login.png') }); await c.close(); }
  if (want('loginphone')) { const c = await b.newContext({ locale: 'ar', ...pw.devices['iPhone 13'] }); const p = await c.newPage(); await p.goto('http://localhost:4796/aman/#/login'); await p.waitForTimeout(1000); await p.screenshot({ path: path.join(T, 'login-phone.png') }); await c.close(); }
  await shot('sites-phone', pw.devices['iPhone 13'], '#/sites');
  if (want('age')) await shot('age-wide', { viewport: { width: 1500, height: 1500 } }, '#/map');
  if (want('age')) await shot('age-phone', pw.devices['iPhone 13'], '#/map');
  console.log('issues', errs);
  await b.close(); app.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
