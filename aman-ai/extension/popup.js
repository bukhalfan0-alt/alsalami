'use strict';
const SERVER = '__SERVER__';
const $ = (id) => document.getElementById(id);
async function draw() {
  const s = await chrome.storage.local.get(['token', 'child_name', 'status', 'checked_at', 'imageShield']);
  $('linked').hidden = !s.token; $('setup').hidden = Boolean(s.token);
  if (s.token) $('state').textContent = `مربوط بحساب: ${s.child_name || ''}` + (s.status === 'offline' ? ' · السيرفر غير متاح الآن (خارج البيت؟)' : '');
  const sh = $('shield'); if (sh) sh.checked = Boolean(s.imageShield);
}
$('shield')?.addEventListener('change', (e) => chrome.storage.local.set({ imageShield: e.target.checked }));
$('f').addEventListener('submit', async (e) => {
  e.preventDefault(); $('err').textContent = '';
  try {
    const r = await fetch(SERVER + '/api/portal/pair', { method: 'POST', headers: { 'content-type': 'application/json', 'x-aman': '1' }, body: JSON.stringify({ code: $('code').value, name: 'متصفح · Browser', want_token: true }) });
    const out = await r.json();
    if (!r.ok || !out.device_token) { $('err').textContent = r.status === 429 ? 'محاولات كثيرة، انتظر دقيقة.' : 'الكود غير صحيح أو انتهت صلاحيته.'; return; }
    await chrome.storage.local.set({ token: out.device_token, child_name: out.child_name, status: 'ok' });
    draw();
  } catch { $('err').textContent = 'لا يمكن الوصول لسيرفر أمان. تأكد أن الجهاز على شبكة البيت.'; }
});
draw();
