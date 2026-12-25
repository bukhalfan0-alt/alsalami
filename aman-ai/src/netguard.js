'use strict';
// Home network guard:
//  - threat and ad lists downloaded daily from free public sources (kept in the data folder);
//  - smart devices and cameras: learn which services each one talks to, then flag anything new;
//  - router impersonation (ARP spoofing): the router's hardware address changes, or another device claims it;
//  - firmware reminders for network gear;
//  - internet monitor: outages and slow lookups.
// Nothing here sends home data anywhere: lists are only downloaded.
const fs = require('fs');
const path = require('path');
const db = require('./db');
const config = require('./config');

// ── 1. daily lists ──
const FEEDS = {
  threats: { cat: 'malware', url: 'https://urlhaus.abuse.ch/downloads/hostfile/', mirrors: ['https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-hosts.txt', 'https://curbengh.github.io/malware-filter/urlhaus-filter-hosts.txt'], kind: 'hosts', def: true, ar: 'برمجيات خبيثة (URLhaus)', en: 'Malware (URLhaus)' },
  phishing: { cat: 'phishing', url: 'https://openphish.com/feed.txt', kind: 'urls', def: true, ar: 'تصيّد واحتيال (OpenPhish)', en: 'Phishing (OpenPhish)' },
  ads: { cat: 'ads', url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts', kind: 'hosts', def: false, ar: 'إعلانات ومتتبعات (StevenBlack)', en: 'Ads and trackers (StevenBlack)' },
};
const feedUrl = (name) => process.env['AMAN_FEED_' + name.toUpperCase() + '_URL'] || FEEDS[name].url;
const feedDir = () => path.join(config.dataDir, 'feeds');
const NEVER = new Set(['localhost', 'local', 'broadcasthost', 'ip6-localhost', 'ip6-loopback', '0.0.0.0']);

function feedSettings() {
  const row = db.get("SELECT value FROM settings WHERE key = 'feeds'");
  const v = row ? JSON.parse(row.value) : {};
  return Object.fromEntries(Object.keys(FEEDS).map((k) => [k, { on: v[k]?.on ?? FEEDS[k].def, updated_at: v[k]?.updated_at || null, count: v[k]?.count || 0, error: v[k]?.error || null }]));
}
function saveFeedSettings(next) { db.run("INSERT INTO settings (key, value) VALUES ('feeds', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(next)); }
function setFeed(name, on) {
  if (!FEEDS[name]) throw Object.assign(new Error('invalid_feed'), { status: 400, code: 'invalid_feed' });
  const s = feedSettings(); s[name].on = Boolean(on); saveFeedSettings(s); return s;
}
/** Domains from a hosts file or a list of URLs; at most 300k. */
function parseFeed(text, kind) {
  const out = new Set();
  for (let line of String(text).split(/\r?\n/)) {
    line = line.replace(/#.*/, '').trim();
    if (!line) continue;
    let d;
    if (kind === 'urls') { try { d = new URL(line.includes('://') ? line : 'http://' + line).hostname; } catch { continue; } }
    else { const p = line.split(/\s+/); d = p.length > 1 ? p[1] : p[0]; }
    d = String(d).toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
    if (!d || NEVER.has(d) || /^\d+\.\d+\.\d+\.\d+$/.test(d) || !/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(d)) continue;
    out.add(d); if (out.size >= 300000) break;
  }
  return out;
}
/** Load saved lists into the blocklist (as separate layers, so a refresh replaces them cleanly). */
function loadFeeds(blocklist) {
  const s = feedSettings(); let n = 0;
  for (const [name, f] of Object.entries(FEEDS)) {
    const file = path.join(feedDir(), name + '.txt');
    if (!s[name].on || !fs.existsSync(file)) { blocklist.setLayer(name, null); continue; }
    const set = new Set(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean));
    blocklist.setLayer(name, set, f.cat); n += set.size;
  }
  return n;
}
async function updateFeeds(blocklist, { force = false } = {}) {
  const s = feedSettings(); const res = {};
  fs.mkdirSync(feedDir(), { recursive: true });
  for (const [name, f] of Object.entries(FEEDS)) {
    if (!s[name].on) { res[name] = 'off'; continue; }
    if (!force && s[name].updated_at && Date.now() - s[name].updated_at < 20 * 3600000) { res[name] = 'fresh'; continue; }
    try {
      // main source first, then mirrors (a test override replaces all of them)
      const urls = process.env['AMAN_FEED_' + name.toUpperCase() + '_URL'] ? [feedUrl(name)] : [f.url, ...(f.mirrors || [])];
      let set = null; const errs = [];
      for (const u of urls) {
        try {
          const r = await fetch(u, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'Mozilla/5.0 (aman-home)' } });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const got = parseFeed(await r.text(), f.kind);
          if (got.size < 1) throw new Error('empty list');
          set = got; break;
        } catch (e) { errs.push(`${new URL(u).hostname}: ${e.cause?.code || e.message}`); }
      }
      if (!set) throw new Error(errs.join(' | '));
      fs.writeFileSync(path.join(feedDir(), name + '.txt'), [...set].join('\n'));
      s[name] = { ...s[name], updated_at: Date.now(), count: set.size, error: null };
      res[name] = set.size;
    } catch (e) { s[name] = { ...s[name], error: String(e.message || e).slice(0, 300) }; res[name] = 'error'; }
  }
  saveFeedSettings(s);
  loadFeeds(blocklist);
  return res;
}

// ── 2. smart devices: learn the services each one uses, then flag new ones ──
const LEARN_MS = () => Number(process.env.AMAN_IOT_LEARN_MS) || 7 * 86400000;
const baseDomain = (d) => { const p = String(d).toLowerCase().replace(/\.$/, '').split('.'); return p.length <= 2 ? p.join('.') : (/^(co|com|net|org|gov|ac)$/.test(p[p.length - 2]) && p[p.length - 1].length === 2 ? p.slice(-3) : p.slice(-2)).join('.'); };
const seenMem = new Map(); // ip|base → true (avoid a write per lookup)
/** Returns 'new' when a learned smart device talks to a service it never used before. */
function noteInfra(ip, domain, now = Date.now()) {
  const base = baseDomain(domain);
  const k = ip + '|' + base;
  if (seenMem.has(k)) return null;
  seenMem.set(k, true); if (seenMem.size > 20000) seenMem.clear();
  const first = db.get('SELECT MIN(first_seen) AS t FROM infra_domains WHERE ip = ?', ip).t;
  const r = db.run('INSERT INTO infra_domains (ip, domain, first_seen, last_seen) VALUES (?,?,?,?) ON CONFLICT(ip, domain) DO UPDATE SET last_seen = excluded.last_seen', ip, base, now, now);
  if (!first || now - first < LEARN_MS()) return null; // still learning
  const fresh = db.get('SELECT first_seen FROM infra_domains WHERE ip = ? AND domain = ?', ip, base).first_seen === now && r.changes;
  if (!fresh) return null;
  const today = db.get('SELECT COUNT(*) AS n FROM infra_domains WHERE ip = ? AND first_seen > ?', ip, now - 86400000).n;
  return today <= 5 ? { ip, domain: base } : null; // at most 5 notes a day per device
}
function infraProfile(ip) { return db.all('SELECT domain, first_seen, last_seen FROM infra_domains WHERE ip = ? ORDER BY last_seen DESC LIMIT 50', ip); }

// ── 3. router impersonation ──
/** Compare the router's hardware address with the one remembered; returns a finding or null. */
function checkGateway(gwIp, neigh) {
  if (!gwIp) return null;
  const hit = neigh.find((n) => n.ip === gwIp);
  if (!hit) return null;
  const others = neigh.filter((n) => n.mac === hit.mac && n.ip !== gwIp);
  const row = db.get("SELECT value FROM settings WHERE key = 'gw_mac'");
  const known = row ? JSON.parse(row.value) : null;
  let finding = null;
  if (others.length) finding = { kind: 'mac_shared', gw: gwIp, mac: hit.mac, others: others.map((o) => o.ip) };
  else if (known && known.ip === gwIp && known.mac !== hit.mac) finding = { kind: 'mac_changed', gw: gwIp, mac: hit.mac, was: known.mac };
  if (!others.length) db.run("INSERT INTO settings (key, value) VALUES ('gw_mac', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify({ ip: gwIp, mac: hit.mac, at: Date.now() }));
  return finding;
}

// ── 4. firmware reminders ──
function markUpdated(ip) { db.run('UPDATE lan_clients SET fw_checked = ? WHERE ip = ?', Date.now(), ip); }
// Smart plugs/bulbs (Tuya, Shelly, ESP…) update themselves from their app: no firmware reminder for them.
const FW_KINDS = new Set(['router', 'camera', 'ap', 'switch', 'nas']);
const needsFw = (kind) => FW_KINDS.has(kind || '');
function markUpdatedMany(ips) { const now = Date.now(); for (const ip of ips) db.run('UPDATE lan_clients SET fw_checked = ? WHERE ip = ?', now, ip); return ips.length; }
const FW_DAYS = 90;

// ── 5. internet monitor ──
const net = { checks: [], down_since: null, alerted: false, last_ms: null };
/** Record one check (ok + latency). Returns 'down' once after 3 minutes offline, 'up' when it comes back. */
function noteCheck(ok, ms, now = Date.now()) {
  net.checks.push({ t: now, ok, ms }); while (net.checks.length && now - net.checks[0].t > 86400000) net.checks.shift();
  if (ok) {
    net.last_ms = ms;
    if (net.down_since) {
      const from = net.down_since; net.down_since = null;
      db.run('INSERT INTO outages (started_at, ended_at) VALUES (?,?)', from, now);
      const was = net.alerted; net.alerted = false;
      return was ? { event: 'up', minutes: Math.round((now - from) / 60000) } : null;
    }
    return null;
  }
  if (!net.down_since) net.down_since = now;
  if (!net.alerted && now - net.down_since >= 3 * 60000) { net.alerted = true; return { event: 'down', since: net.down_since }; }
  return null;
}
function netStatus(now = Date.now()) {
  const c = net.checks; const ok = c.filter((x) => x.ok);
  const lat = ok.map((x) => x.ms).sort((a, b) => a - b);
  return {
    online: !net.down_since, down_since: net.down_since, checks: c.length,
    uptime: c.length ? Math.round((ok.length / c.length) * 1000) / 10 : null,
    latency_ms: lat.length ? lat[Math.floor(lat.length / 2)] : null, last_ms: net.last_ms,
    slow: lat.length >= 10 && lat[Math.floor(lat.length / 2)] > 300,
    outages: db.all('SELECT started_at, ended_at FROM outages WHERE started_at > ? ORDER BY started_at DESC LIMIT 10', now - 7 * 86400000),
  };
}

module.exports = { FEEDS, feedSettings, setFeed, parseFeed, loadFeeds, updateFeeds, baseDomain, noteInfra, infraProfile, checkGateway, markUpdated, markUpdatedMany, needsFw, FW_KINDS, FW_DAYS, noteCheck, netStatus, _net: net, _seen: seenMem };
