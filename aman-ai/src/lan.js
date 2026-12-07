'use strict';
// Whole-home protection helpers: SafeSearch / filter-bypass rules for the DNS filter,
// the list of devices using the home network (with readable names) and new-device alerts.
const db = require('./db');

// SafeSearch hosts published by the search engines for network-level enforcement
const SAFE = new Map([
  ...['google.com', 'www.google.com', 'google.ae', 'www.google.ae', 'google.com.sa', 'www.google.com.sa'].map((d) => [d, 'forcesafesearch.google.com']),
  ...['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtubei.googleapis.com', 'youtube.googleapis.com', 'www.youtube-nocookie.com'].map((d) => [d, 'restrictmoderate.youtube.com']),
  ...['bing.com', 'www.bing.com'].map((d) => [d, 'strict.bing.com']),
  ...['duckduckgo.com', 'www.duckduckgo.com'].map((d) => [d, 'safe.duckduckgo.com']),
]);
// Names that make browsers/phones skip the home filter. NXDOMAIN switches these features off.
const BYPASS = new Set([
  'use-application-dns.net', // Firefox canary: disables its automatic DNS-over-HTTPS
  'mask.icloud.com', 'mask-h2.icloud.com', // iCloud Private Relay (Apple documents NXDOMAIN to turn it off on a network)
  'dns.google', 'dns.google.com', 'cloudflare-dns.com', 'mozilla.cloudflare-dns.com', 'chrome.cloudflare-dns.com', 'one.one.one.one',
  '1dot1dot1dot1.cloudflare-dns.com', 'dns.quad9.net', 'dns9.quad9.net', 'doh.opendns.com', 'dns.nextdns.io', 'doh.cleanbrowsing.org', 'dns.adguard-dns.com', 'dns.adguard.com',
]);

function protectVerdict(domain, s) {
  if (s.safe_search && SAFE.has(domain)) return { rewrite: SAFE.get(domain) };
  if (s.block_bypass && (BYPASS.has(domain) || [...BYPASS].some((b) => domain.endsWith('.' + b)))) return { blocked: true, category: 'bypass', empty: true };
  return null;
}

const PRIVATE = [/^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^127\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^169\.254\./, /^::1$/, /^f[cd][0-9a-f]{2}:/i, /^fe80:/i];
const isPrivate = (ip) => PRIVATE.some((r) => r.test(String(ip || '').replace(/^::ffff:/, '')));

const seen = new Map(); // ip → last write (limits DB writes to once a minute per device)
/** Called for every DNS query from the home network. Returns true if this address was never seen before. */
function noteClient(rawIp, now = Date.now()) {
  const ip = String(rawIp || '').replace(/^::ffff:/, '');
  if (!isPrivate(ip) || ip.startsWith('127.')) return false;
  if (now - (seen.get(ip) || 0) < 60000) return false;
  seen.set(ip, now);
  const r = db.run('INSERT INTO lan_clients (ip, first_seen, last_seen, queries) VALUES (?,?,?,1) ON CONFLICT(ip) DO UPDATE SET last_seen = excluded.last_seen, queries = queries + 1', ip, now, now);
  return r.changes === 1 && db.get('SELECT first_seen FROM lan_clients WHERE ip = ?', ip).first_seen === now;
}

/** Readable name for an address: linked device → consent name → unknown. */
function nameOf(ip) {
  const l = db.get('SELECT l.name, l.child_id, u.name AS child_name FROM lan_clients l LEFT JOIN users u ON u.id = l.child_id WHERE l.ip = ?', ip);
  const d = db.get('SELECT d.name, d.child_id, u.name AS child_name FROM devices d LEFT JOIN users u ON u.id = d.child_id WHERE d.ip = ? ORDER BY d.last_seen DESC LIMIT 1', ip);
  if (l?.name || d) return { name: l?.name || d.name, child_name: d?.child_name || l?.child_name || null, child_id: d?.child_id ?? l?.child_id ?? null };
  if (l?.child_id) return { name: null, child_name: l.child_name, child_id: l.child_id };
  const c = db.get('SELECT name, kind FROM consents WHERE ip = ? AND revoked_at IS NULL ORDER BY accepted_at DESC LIMIT 1', ip);
  return c ? { name: c.name, child_name: null, child_id: null } : { name: null, child_name: null, child_id: null };
}

// Devices this computer can see on the home network, from the kernel's neighbour (ARP) table.
// Read-only, no privileges, nothing is sent to the devices.
const fs = require('node:fs');
function gateway() {
  try {
    for (const line of fs.readFileSync(process.env.AMAN_ROUTE_FILE || '/proc/net/route', 'utf8').split('\n').slice(1)) {
      const f = line.trim().split(/\s+/);
      if (f[1] === '00000000' && f[2] && f[2] !== '00000000') return f[2].match(/../g).reverse().map((h) => parseInt(h, 16)).join('.');
    }
  } catch {}
  return null;
}
function neighbours() {
  const self = process.env.AMAN_SERVER_IP || '';
  const net = self.split('.').slice(0, 3).join('.') + '.';
  try {
    return fs.readFileSync(process.env.AMAN_ARP_FILE || '/proc/net/arp', 'utf8').split('\n').slice(1).map((l) => l.trim().split(/\s+/))
      .filter((f) => f.length >= 6 && f[2] !== '0x0' && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(f[3]) && f[3] !== '00:00:00:00:00:00')
      .filter((f) => /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(f[0]) && f[0] !== self && (!self || f[0].startsWith(net)))
      .map((f) => ({ ip: f[0], mac: f[3].toLowerCase() }));
  } catch { return []; }
}
// Phones/tablets/new laptops use a private (random) Wi-Fi address: 2nd hex digit is 2, 6, A or E.
const randomMac = (mac) => /^.[26ae]/i.test(mac || '');

function clients(sinceMs = 7 * 86400000) {
  const gw = gateway();
  const near = new Map(neighbours().map((n) => [n.ip, n.mac]));
  const out = db.all('SELECT ip, first_seen, last_seen, queries FROM lan_clients WHERE last_seen > ? ORDER BY last_seen DESC LIMIT 200', Date.now() - sinceMs)
    .map((c) => ({ ...c, ...nameOf(c.ip), mac: near.get(c.ip) || null, protected: c.queries > 0 && Date.now() - c.last_seen < 86400000 }));
  const known = new Set(out.map((c) => c.ip));
  for (const [ip, mac] of near) {
    if (known.has(ip) || ip === gw) continue;
    out.push({ ip, mac, first_seen: null, last_seen: null, queries: 0, ...nameOf(ip), protected: false });
  }
  return out.map((c) => ({ ...c, private_mac: randomMac(c.mac) }))
    .sort((a, b) => (b.protected - a.protected) || ((b.last_seen || 0) - (a.last_seen || 0)) || a.ip.localeCompare(b.ip, undefined, { numeric: true }));
}

module.exports = { SAFE, BYPASS, protectVerdict, isPrivate, noteClient, nameOf, clients, neighbours, gateway };
