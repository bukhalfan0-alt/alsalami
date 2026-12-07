#!/usr/bin/env node
'use strict';
// Seeds a demo family with SYNTHETIC data only (no real children / chats).
// Usage: node scripts/seed-demo.js [baseUrl]   (server must be running and not yet set up)
const base = process.argv[2] || process.env.AMAN_URL || 'http://127.0.0.1:4710';
const PASSWORD = process.env.DEMO_PASSWORD || 'Aman-Demo-2026!';
let cookie = '';

async function call(method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', 'x-aman': '1', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data;
}

(async () => {
  const st = await call('GET', '/api/setup/status');
  if (!st.needsSetup) { console.error('Server already set up; seed only runs on an empty instance.'); process.exit(1); }
  const setup = await call('POST', '/api/setup', { family_name: 'عائلة تجريبية', name: 'ولي الأمر (تجريبي)', email: 'parent@demo.aman', password: PASSWORD, lang: 'ar' });
  const kids = [
    { name: 'سلمى', username: 'salma', pin: '2468', age: 8, avatar: '🦄', sensitivity: 'high' },
    { name: 'حمدان', username: 'hamdan', pin: '1357', age: 11, avatar: '🎮', sensitivity: 'balanced' },
    { name: 'ميثاء', username: 'maitha', pin: '9753', age: 15, avatar: '🌟', sensitivity: 'balanced' },
  ];
  const ids = {};
  for (const k of kids) ids[k.username] = (await call('POST', '/api/children', k)).id;

  // Devices / connectors (tokens returned once)
  const mc = await call('POST', '/api/devices', { child_id: ids.hamdan, name: 'Minecraft family server', kind: 'connector' });
  const dc = await call('POST', '/api/devices', { child_id: ids.maitha, name: 'Discord family server', kind: 'connector' });
  await call('POST', '/api/devices', { child_id: ids.hamdan, name: 'iPad حمدان', kind: 'ipad', ip: '127.0.0.1' });
  await call('POST', '/api/devices', { child_id: ids.salma, name: 'Android سلمى', kind: 'android', ip: '192.168.1.41' });

  const ingest = (token, platform, messages) => call('POST', '/api/ingest', { platform, messages }, { authorization: 'Bearer ' + token, cookie: '' });
  // Synthetic progressive grooming across several messages (Gulf dialect)
  await ingest(mc.token, 'minecraft', [
    { sender: 'Builder_99', text: 'السلام عليكم، بيتك في اللعبة يجنن' },
    { sender: 'Builder_99', text: 'انت ناضج اكبر من عمرك والله' },
    { sender: 'hamdan', text: 'شكرا', direction: 'out' },
    { sender: 'Builder_99', text: 'كم عمرك؟ وين تدرس؟' },
  ]);
  await ingest(mc.token, 'minecraft', [
    { sender: 'Builder_99', text: 'بعطيك 1000 روبكس اذا ضفتني سناب' },
    { sender: 'Builder_99', text: 'بس لا تقول لاهلك، خلها سر بينا' },
  ]);
  await ingest(mc.token, 'minecraft', [{ sender: 'Steve22', text: 'I will kill you next round lol gg' }]);
  await ingest(dc.token, 'discord', [
    { sender: 'anon_7', text: 'i have your pics. send $100 in gift cards or everyone at your school will see' },
    { sender: 'classmate', text: 'يا غبي محد يحبك في الصف' },
    { sender: 'RBX_Admin', text: 'you won free robux! click this link free-robux-claim.test/login and give me your verification code' },
  ]);
  console.log(JSON.stringify({ ok: true, family_code: setup.family_code, parent: { email: 'parent@demo.aman', password: PASSWORD }, children: kids.map((k) => ({ username: k.username, pin: k.pin, age: k.age })), connector_tokens: { minecraft: mc.token, discord: dc.token } }, null, 2));
})().catch((e) => { console.error(e.message); process.exit(1); });
