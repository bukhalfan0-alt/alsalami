'use strict';
// Read the client list (device names, nicknames set in the ASUS app, vendor, IP, MAC) from an
// ASUS router on the home network, using the parent's router login once. The password is used
// for this request only and is never stored or logged. Only the home router (default gateway)
// can be contacted, never another address.
const http = require('node:http');

const UA = 'asusrouter-Android-DUTUtil-1.0.0.245'; // the ASUS Router app's client id; the router answers JSON to it

function request(base, path, { method = 'GET', body = null, cookie = null, timeout = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(path, base);
    const headers = { 'User-Agent': UA, Referer: new URL('/Main_Login.asp', base).href };
    if (body !== null) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; headers['Content-Length'] = Buffer.byteLength(body); }
    if (cookie) headers.Cookie = cookie;
    const req = http.request(u, { method, headers, timeout }, (res) => {
      const chunks = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > 4 * 1024 * 1024) req.destroy(new Error('too_large')); else chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error('router_timeout')));
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

const fail = (code) => Object.assign(new Error(code), { code });

async function clientList({ base, user, pass }) {
  const auth = Buffer.from(`${user}:${pass}`).toString('base64');
  let r;
  try { r = await request(base, '/login.cgi', { method: 'POST', body: 'login_authorization=' + encodeURIComponent(auth) }); }
  catch { throw fail('router_unreachable'); }
  let j = {};
  try { j = JSON.parse(r.text); } catch {}
  const token = j.asus_token || (String(r.headers['set-cookie'] || '').match(/asus_token=([^;]+)/) || [])[1];
  if (!token) {
    const st = String(j.error_status ?? '');
    throw fail(st === '7' || st === '10' ? 'router_locked' : 'router_login_failed');
  }
  const cookie = `asus_token=${token}`;
  try {
    const c = await request(base, '/appGet.cgi', { method: 'POST', body: 'hook=' + encodeURIComponent('get_clientlist();'), cookie });
    let data;
    try { data = JSON.parse(c.text); } catch { throw fail('router_bad_reply'); }
    const list = data.get_clientlist || {};
    const macs = Array.isArray(list.maclist) ? list.maclist : Object.keys(list).filter((k) => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i.test(k));
    return macs.map((m) => list[m]).filter(Boolean).map((d) => ({
      mac: String(d.mac || '').toLowerCase(),
      ip: String(d.ip || ''),
      name: String(d.nickName || d.name || '').trim().slice(0, 60) || null,
      vendor: String(d.vendor || '').trim().slice(0, 40) || null,
      online: String(d.isOnline) === '1',
      wifi: String(d.isWL || '0') !== '0',
    })).filter((d) => /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(d.mac));
  } finally {
    request(base, '/Logout.asp', { cookie, timeout: 3000 }).catch(() => {});
  }
}

module.exports = { clientList };
