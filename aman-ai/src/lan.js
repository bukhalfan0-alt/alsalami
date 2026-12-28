'use strict';
// Whole-home protection helpers: SafeSearch / filter-bypass rules for the DNS filter,
// the list of devices using the home network (with readable names) and new-device alerts.
const db = require('./db');
const net = require('node:net');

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
  'mask.icloud.com', 'mask-h2.icloud.com', 'mask-api.icloud.com', // iCloud Private Relay (Apple documents NXDOMAIN to turn it off on a network)
  // Google / Cloudflare / Quad9 / OpenDNS encrypted-DNS endpoints
  'dns.google', 'dns.google.com', 'dns64.dns.google',
  'cloudflare-dns.com', 'mozilla.cloudflare-dns.com', 'chrome.cloudflare-dns.com', 'security.cloudflare-dns.com', 'family.cloudflare-dns.com', 'one.one.one.one', '1dot1dot1dot1.cloudflare-dns.com',
  'dns.quad9.net', 'dns9.quad9.net', 'dns10.quad9.net', 'dns11.quad9.net', 'doh.quad9.net',
  'doh.opendns.com', 'doh.familyshield.opendns.com', 'doh.sandbox.opendns.com',
  // NextDNS / AdGuard / CleanBrowsing / Mullvad / ControlD / dns.sb / LibreDNS / DNS0 / Quad101 / Comcast / Google Fi
  'dns.nextdns.io', 'anycast.dns.nextdns.io', 'dns.adguard-dns.com', 'dns.adguard.com', 'dns-family.adguard.com', 'dns-unfiltered.adguard.com',
  'doh.cleanbrowsing.org', 'doh.mullvad.net', 'dns.mullvad.net', 'base.dns.mullvad.net', 'family.dns.mullvad.net',
  'dns.controld.com', 'freedns.controld.com', 'doh.sb', 'dns.sb', 'doh.libredns.gr', 'dns0.eu', 'zero.dns0.eu', 'kids.dns0.eu',
  'dns.quad101.tw', 'doh.pub', 'dns.alidns.com', 'doh-fi.blahdns.com', 'doh.tiar.app', 'doh.42l.fr',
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
  const l = db.get('SELECT l.name, l.hostname, l.child_id, u.name AS child_name FROM lan_clients l LEFT JOIN users u ON u.id = l.child_id WHERE l.ip = ?', ip);
  const d = db.get('SELECT d.name, d.child_id, u.name AS child_name FROM devices d LEFT JOIN users u ON u.id = d.child_id WHERE d.ip = ? ORDER BY d.last_seen DESC LIMIT 1', ip);
  if (l?.name || d) return { name: l?.name || d.name, child_name: d?.child_name || l?.child_name || null, child_id: d?.child_id ?? l?.child_id ?? null };
  if (l?.child_id) return { name: null, child_name: l.child_name, child_id: l.child_id };
  const c = db.get('SELECT name, kind FROM consents WHERE ip = ? AND revoked_at IS NULL ORDER BY accepted_at DESC LIMIT 1', ip);
  if (c) return { name: c.name, child_name: null, child_id: null };
  return { name: l?.hostname || null, child_name: null, child_id: null };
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

// The router forwards the whole home's lookups to AMAN (router WAN DNS = this server):
// every device behind it is filtered, even though AMAN only sees the router's address.
function viaRouter(gw = gateway(), now = Date.now()) {
  if (!gw) return false;
  const r = db.get('SELECT last_seen, queries FROM lan_clients WHERE ip = ?', gw);
  return Boolean(r && r.queries > 0 && now - r.last_seen < 3600000);
}

function clients(sinceMs = 7 * 86400000) {
  const gw = gateway();
  const routed = viaRouter(gw);
  const near = new Map(neighbours().map((n) => [n.ip, n.mac]));
  const out = db.all('SELECT ip, first_seen, last_seen, queries, mac AS saved_mac, hostname, vendor, room, grp, infra_kind, ports, arp_seen, (queries > 0) AS direct FROM lan_clients WHERE last_seen > ? OR name IS NOT NULL OR child_id IS NOT NULL OR hostname IS NOT NULL OR room IS NOT NULL OR grp IS NOT NULL ORDER BY last_seen DESC LIMIT 300', Date.now() - sinceMs)
    .map(({ saved_mac, direct, ports, ...c }) => {
      const pl = ports ? JSON.parse(ports) : [];
      const own = Boolean(direct) && Date.now() - c.last_seen < 86400000;
      const via = !own && routed && c.ip !== gw;
      return { ...c, ...nameOf(c.ip), mac: near.get(c.ip) || saved_mac || null, router: c.ip === gw, protected: own || via, via_router: via, ports: pl, risks: risksOf(c.infra_kind, pl), online: near.has(c.ip) };
    });
  const known = new Set(out.map((c) => c.ip));
  for (const [ip, mac] of near) {
    if (known.has(ip) || ip === gw) continue;
    out.push({ ip, mac, first_seen: null, last_seen: null, queries: 0, hostname: null, vendor: null, room: null, grp: null, infra_kind: null, ports: [], risks: [], online: true, ...nameOf(ip), router: false, protected: routed, via_router: routed });
  }
  return out.map((c) => ({ ...c, private_mac: randomMac(c.mac) }))
    .sort((a, b) => (b.protected - a.protected) || ((b.last_seen || 0) - (a.last_seen || 0)) || a.ip.localeCompare(b.ip, undefined, { numeric: true }));
}

// "Add every device at home": wake up the neighbour table for the whole /24 (one tiny UDP
// packet to the discard port of each address — no scanning of services), then save every
// device found, with the name the router's DHCP gave it (reverse lookup at the router).
const dgram = require('node:dgram');
const dnsP = require('node:dns').promises;
async function discover({ wait = 2500 } = {}) {
  const self = process.env.AMAN_SERVER_IP || '';
  const m = self.match(/^(\d+\.\d+\.\d+)\.\d+$/);
  if (m && isPrivate(self) && !process.env.AMAN_ARP_FILE) {
    const sock = dgram.createSocket('udp4');
    sock.on('error', () => {});
    const ping = Buffer.from([0]);
    for (let i = 1; i < 255; i++) sock.send(ping, 9, `${m[1]}.${i}`, () => {});
    await new Promise((r) => setTimeout(r, wait));
    sock.close();
  }
  const gw = gateway();
  const list = neighbours().filter((n) => n.ip !== gw);
  let resolver = null;
  if (gw) { resolver = new dnsP.Resolver({ timeout: 1200, tries: 1 }); resolver.setServers([gw]); }
  const now = Date.now();
  let added = 0, named = 0;
  for (const n of list) {
    let host = null;
    if (resolver) {
      try {
        const names = await resolver.reverse(n.ip);
        host = (names[0] || '').replace(/\.(lan|local|home|router\.asus\.com|asus\.com)\.?$/i, '').replace(/\.$/, '').slice(0, 60) || null;
      } catch {}
    }
    const r = db.run('INSERT INTO lan_clients (ip, first_seen, last_seen, queries, mac, hostname) VALUES (?,?,?,0,?,?) ON CONFLICT(ip) DO NOTHING', n.ip, now, now, n.mac, host);
    if (r.changes) added++;
    else db.run('UPDATE lan_clients SET mac = ?, hostname = COALESCE(?, hostname) WHERE ip = ?', n.mac, host, n.ip);
    db.run('UPDATE lan_clients SET arp_seen = ?, offline_alerted = 0 WHERE ip = ?', now, n.ip);
    if (host) named++;
  }
  await classify(list, now);
  return { found: list.length, added, named, via_router: viaRouter(gw), gateway: gw };
}

// Save the router's own client list (names, nicknames from the ASUS app, vendor) into the home devices.
function importRouterList(list, now = Date.now()) {
  const self = process.env.AMAN_SERVER_IP || '';
  const net = self.split('.').slice(0, 3).join('.') + '.';
  let added = 0, named = 0, total = 0;
  for (const d of list) {
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(d.ip) || !isPrivate(d.ip) || d.ip === self || (self && !d.ip.startsWith(net))) continue;
    total++;
    const seen = d.online ? now : null;
    const r = db.run('INSERT INTO lan_clients (ip, first_seen, last_seen, queries, mac, hostname, vendor) VALUES (?,?,?,0,?,?,?) ON CONFLICT(ip) DO NOTHING', d.ip, now, seen || now - 6 * 86400000, d.mac, d.name, d.vendor);
    if (r.changes) added++;
    else db.run('UPDATE lan_clients SET mac = ?, hostname = COALESCE(?, hostname), vendor = COALESCE(?, vendor) WHERE ip = ?', d.mac, d.name, d.vendor, d.ip);
    if (d.name) named++;
  }
  return { total, added, named };
}


// ── network gear (cameras, access points, switches, storage): a separate, protected group ──
// Found by name / vendor and by a light check of a few well-known service ports on the home network only.
const INFRA_RULES = [
  // smart-home gear first: "Hangzhou Tuya" must not be read as a Hangzhou camera maker
  ['iot', /tuya|smart ?life|espressif|\besp[-_]?(32|8266)?[-_]|\besp_|beken|sonoff|itead|shelly|broadlink|aqara|lumi united|yeelight|philips ?hue|signify|meross|wiz ?connected|govee|switchbot|tapo[-_ ]?[pl]\d|\bkasa\b|\bhs1\d\d|\bkp\d{3}|smart ?plug|\bplug\b|smart ?bulb|ewelink|xiaomi.*(plug|bulb|sensor|gateway)|chuangmi|zigbee/i],
  ['camera', /\b(ip-?)?cam(era)?\b|ipc|nvr|dvr|tapo[-_ ]?c\d|\bdcs-|hikvision|hangzhou|ezviz|tiandy|zhejiang dahua|dahua|ezviz|imou|reolink|wyze|arlo|\bring\b|eufy|tapo[-_ ]?c|\byi[-_]|amcrest|uniview|axis|doorbell|foscam|annke|lorex|swann|blink/i],
  ['switch', /switch|\busw|tl-sg|\bgs\d{3}|\bsg\d{3}|catalyst|procurve|\bcrs\d|\bcss\d|edgeswitch|netgear-?gs/i],
  ['ap', /\bap-?\d|access[-_ ]?point|unifi|\buap|u6[-_]|\beap\d|\bdeco\b|aimesh|zenwifi|\bxt[89]\b|\bxd[456]\b|\brp-|repeater|extender|\bmesh\b|aruba|ruckus|omada|mikrotik|cap ?ac|meraki|eero|orbi|velop|rt-[a-z]{1,3}\d|ubiquiti|cambium|tp-?link|d-?link|tenda|mercusys|totolink|h3c|ruijie|reyee|grandstream/i],
  ['nas', /\bnas\b|synology|diskstation|qnap|truenas|wd-?mycloud|terramaster/i],
];
const PROBE_PORTS = [554, 8000, 37777, 8899, 34567, 23, 22, 80, 443, 8443];
function infraKindOf(c = {}, ports = []) {
  const txt = `${c.name || ''} ${c.hostname || ''} ${c.vendor || ''}`;
  for (const [k, re] of INFRA_RULES) if (re.test(txt)) return k;
  const p = new Set(ports);
  // Only the camera/DVR-specific service ports imply a camera. Port 8000 alone is NOT enough —
  // a child's local dev server / web app commonly listens there, and mis-tagging it as infra
  // would strip SafeSearch, bypass-blocking and every parental control from that device.
  if (p.has(554) || p.has(37777) || p.has(8899) || p.has(34567)) return 'camera'; // RTSP / DVR services
  return null;
}
/** Security weak spots that can be seen from the open ports. */
function risksOf(kind, ports = []) {
  const p = new Set(ports); const r = [];
  if (p.has(23)) r.push('telnet');
  if (kind && p.has(80) && !p.has(443) && !p.has(8443)) r.push('http_only');
  if (kind === 'camera' && (p.has(34567) || p.has(37777))) r.push('cloud_p2p');
  return r;
}
function probe(ip, ports = PROBE_PORTS, timeout = 450) {
  return Promise.all(ports.map((port) => new Promise((resolve) => {
    const s = net.connect({ host: ip, port, timeout });
    const done = (ok) => { s.destroy(); resolve(ok ? port : null); };
    s.once('connect', () => done(true)); s.once('timeout', () => done(false)); s.once('error', () => done(false));
  }))).then((r) => r.filter(Boolean));
}
const probeOn = () => process.env.AMAN_PROBE !== '0';
/** Classify the home's devices; network gear goes to the 'infra' group unless the parent chose another. */
async function classify(list, now = Date.now()) {
  const todo = list.filter((n) => n && isPrivate(n.ip));
  for (let i = 0; i < todo.length; i += 16) {
    await Promise.all(todo.slice(i, i + 16).map(async (n) => {
      const row = db.get('SELECT name, hostname, vendor, ports, probed_at, grp, infra_kind, child_id FROM lan_clients WHERE ip = ?', n.ip);
      if (!row) return;
      // A device assigned to a child is never network gear — keep it under full parental control
      // even if its name/ports look infra-like, so it can never silently escape the filter.
      if (row.child_id) {
        if (row.infra_kind || row.grp === 'infra') db.run("UPDATE lan_clients SET infra_kind = NULL, grp = CASE WHEN grp = 'infra' THEN NULL ELSE grp END WHERE ip = ?", n.ip);
        return;
      }
      let ports = row.ports ? JSON.parse(row.ports) : [];
      if (probeOn() && (!row.probed_at || now - row.probed_at > 86400000)) {
        ports = await probe(n.ip);
        db.run('UPDATE lan_clients SET ports = ?, probed_at = ? WHERE ip = ?', JSON.stringify(ports), now, n.ip);
      }
      const kind = infraKindOf(row, ports);
      if (kind !== row.infra_kind) db.run('UPDATE lan_clients SET infra_kind = ? WHERE ip = ?', kind, n.ip);
      if (kind && !row.grp) db.run("UPDATE lan_clients SET grp = 'infra' WHERE ip = ?", n.ip);
    }));
  }
}
/** Network gear missing from the network for 2 h+ (camera unplugged, AP down…): returned once per outage. */
function infraOffline(now = Date.now()) {
  const gone = db.all("SELECT ip, name, hostname, infra_kind, arp_seen FROM lan_clients WHERE grp = 'infra' AND arp_seen IS NOT NULL AND arp_seen < ? AND (offline_alerted IS NULL OR offline_alerted = 0)", now - 2 * 3600000);
  for (const g of gone) db.run('UPDATE lan_clients SET offline_alerted = 1 WHERE ip = ?', g.ip);
  return gone;
}

module.exports = { infraKindOf, risksOf, probe, classify, infraOffline, PROBE_PORTS, SAFE, BYPASS, protectVerdict, isPrivate, noteClient, nameOf, clients, neighbours, gateway, viaRouter, discover, importRouterList };
