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

  // ───────── guided video tour ─────────
  const VW = 1440, VH = 900;
  const vdir = path.join(T, 'video');
  fs.rmSync(vdir, { recursive: true, force: true }); fs.mkdirSync(vdir, { recursive: true });
  const ctx = await b.newContext({ locale: 'ar', viewport: { width: VW, height: VH }, deviceScaleFactor: 1, recordVideo: { dir: vdir, size: { width: VW, height: VH } } });
  await ctx.addCookies(cookies);
  await ctx.addInitScript(() => { localStorage.setItem('aman_map_group', 'child'); localStorage.setItem('aman_skin', 'flag'); });
  const pg = await ctx.newPage();
  const cap = async (t, s) => { await pg.evaluate(([t, s]) => {
      window.__capHTML = '<div style="font-size:30px!important;font-weight:700!important;line-height:1.3!important;color:#fff!important">' + t + '</div>' + (s ? '<div style="font-size:18px!important;color:#A7F3D0!important;margin-top:6px!important">' + s + '</div>' : '');
      const paint = () => { let b = document.getElementById('vcap'); if (!b) { b = document.createElement('div'); b.id = 'vcap'; document.body.appendChild(b); } b.style.cssText = 'position:fixed!important;left:0!important;right:0!important;bottom:0!important;width:100%!important;min-height:86px!important;z-index:2147483647!important;background:#0F4E4A!important;color:#fff!important;padding:18px 30px!important;font-family:Arial,sans-serif!important;direction:rtl!important;text-align:center!important;box-sizing:border-box!important;box-shadow:0 -8px 24px rgba(0,0,0,.18)!important'; if (b.innerHTML !== window.__capHTML) b.innerHTML = window.__capHTML; };
      paint(); if (!window.__capKeep) window.__capKeep = setInterval(paint, 90);
    }, [t, s || '']); };
  const titleCard = async (t, s) => { await pg.evaluate(([t, s]) => {
      window.__titleHTML = '<div style="font-size:70px!important">🛡️</div><div style="font-size:54px!important;font-weight:700!important;margin-top:10px!important;color:#fff!important">' + t + '</div><div style="font-size:24px!important;color:#A7F3D0!important;margin-top:12px!important">' + s + '</div>';
      const paint = () => { let o = document.getElementById('vtitle'); if (!o) { o = document.createElement('div'); o.id = 'vtitle'; document.body.appendChild(o); } o.style.cssText = 'position:fixed!important;inset:0!important;width:100%!important;height:100%!important;z-index:2147483646!important;background:#134E4A!important;color:#fff!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;font-family:Arial,sans-serif!important;direction:rtl!important;text-align:center!important'; if (o.innerHTML !== window.__titleHTML) o.innerHTML = window.__titleHTML; };
      paint(); if (!window.__titleKeep) window.__titleKeep = setInterval(paint, 90);
    }, [t, s || '']); };
  const clearTitle = async () => { await pg.evaluate(() => { if (window.__titleKeep) { clearInterval(window.__titleKeep); window.__titleKeep = null; } const o = document.getElementById('vtitle'); if (o) o.remove(); }); };
  const slowScroll = async (toY, ms) => { const steps = Math.max(1, Math.round(ms / 40)); const cur = await pg.evaluate(() => window.scrollY); for (let i = 1; i <= steps; i++) { await pg.evaluate((y) => window.scrollTo(0, y), cur + (toY - cur) * (i / steps)); await pg.waitForTimeout(40); } };
  const goto = async (hash) => { await pg.goto('http://localhost:4796/aman/' + hash); await pg.waitForTimeout(1400); await pg.evaluate(() => window.scrollTo(0, 0)); };
  const hold = (ms) => pg.waitForTimeout(ms);

  // persistent copyright watermark (self-healing, top-left, survives app re-renders)
  const watermark = async () => { await pg.evaluate(() => {
      window.__wmHTML = '© 2025 محمد خلفان السلامي · جميع الحقوق محفوظة';
      const paint = () => { let w = document.getElementById('vwm'); if (!w) { w = document.createElement('div'); w.id = 'vwm'; document.body.appendChild(w); } w.style.cssText = 'position:fixed!important;top:12px!important;left:14px!important;z-index:2147483647!important;background:rgba(15,78,74,.82)!important;color:#CFF3EC!important;padding:5px 12px!important;border-radius:8px!important;font-family:Arial,sans-serif!important;font-size:12px!important;direction:rtl!important;pointer-events:none!important'; if (w.innerHTML !== window.__wmHTML) w.innerHTML = window.__wmHTML; };
      paint(); if (!window.__wmKeep) window.__wmKeep = setInterval(paint, 90);
    }); };

  // scene 0: title
  await goto('#/'); await titleCard('أمان', 'كيف يعمل البرنامج — جولة في الشاشات والصلاحيات'); await hold(3500); await clearTitle();
  await watermark();
  // scene 1: dashboard
  await cap('الرئيسية — مركز الحماية', 'درجة أمان البيت، عدد الأطفال، والتنبيهات المفتوحة'); await hold(4500); await slowScroll(500, 2500); await hold(1500);
  // scene 2: alerts
  await goto('#/alerts'); await cap('التنبيهات', 'كل خطر مكتشف مرتّب حسب الخطورة: حرج · عالٍ · متوسط'); await hold(5000); await slowScroll(400, 2000); await hold(1200);
  // scene 3: incident
  await goto('#/incident/1'); await cap('تفاصيل التنبيه وتقرير البلاغ', 'نوع الخطر، اسم الحساب المشبوه، وتقرير رسمي جاهز للجهات'); await hold(5000); await slowScroll(600, 2500); await hold(1200);
  // scene 4: map + permissions
  await goto('#/map'); await cap('خريطة البيت وصلاحيات الأجهزة', 'كل جهاز وصاحبه وغرفته وفئته العمرية — والكاميرات في مجموعة محمية'); await hold(5500); await slowScroll(700, 3000); await hold(1500);
  // scene 5: suspicious sites
  await goto('#/sites'); await cap('المواقع المشبوهة', 'المواقع الخطيرة التي حاولت الأجهزة فتحها — مع نوعها والجهاز'); await hold(5000); await hold(500);
  // scene 6: time & rules (permissions/controls)
  await goto('#/time'); await cap('الوقت والقواعد', 'وقت النوم، حدود الألعاب، أوقات الدراسة والصلاة — صلاحيات لكل طفل'); await hold(5000); await slowScroll(800, 3500); await hold(1500);
  // scene 7: games
  await goto('#/games'); await cap('حماية الألعاب', 'مخاطر كل لعبة، ومع من يتحدث الطفل — بصدق عمّا يُقرأ وما لا يُقرأ'); await hold(5000); await slowScroll(700, 3000); await hold(1200);
  // scene 8: network
  await goto('#/network'); await cap('الشبكة وحارسها', 'حماية كل البيت، تحديث قوائم الحظر، وكشف اختراق الشبكة'); await hold(5000); await slowScroll(700, 3000); await hold(1200);
  // scene 9: settings & permissions
  await goto('#/settings'); await cap('الإعدادات والصلاحيات', 'دخول الأجهزة الجديدة، إشعارات الجوال، بصمة الوجه، ووضع العرض'); await hold(5500); await slowScroll(1400, 5000); await hold(1500);
  // scene 10: decisions log
  await goto('#/decisions'); await cap('سجل القرارات', 'كل إجراء يتخذه ولي الأمر موثّق — القرار بشري دائماً، لا آلي'); await hold(5000); await hold(500);
  // scene 11: present / live
  await goto('#/present'); await cap('العرض المباشر', 'لوحة حيّة بالمؤشرات — مناسبة للعرض على شاشة كبيرة'); await hold(4500); await hold(500);
  // outro
  await titleCard('أمان', 'حماية استباقية · خصوصية تامة · قرار بشري<br><br>© 2025 محمد خلفان السلامي · جميع الحقوق محفوظة'); await hold(4000); await clearTitle();

  await ctx.close(); // finalizes the video file
  const files = fs.readdirSync(vdir).filter((f) => f.endsWith('.webm'));
  console.log('VIDEO', files.length ? path.join(vdir, files[0]) : 'NONE');
  console.log('issues', errs);
  await b.close(); app.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
