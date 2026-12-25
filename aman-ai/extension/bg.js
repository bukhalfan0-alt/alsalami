'use strict';
// AMAN search safety (visible, parent-installed). Reads ONLY the search words of known search
// engines from the address bar, sends them to the family's own AMAN server on the home network,
// and nothing else: no page contents, messages, passwords or browsing history.
const SERVER = '__SERVER__';
const ENGINES = [
  { host: /(^|\.)google\.[a-z.]+$/, path: /^\/search/, param: 'q' },
  { host: /(^|\.)bing\.com$/, path: /^\/(search|videos|images)/, param: 'q' },
  { host: /(^|\.)youtube\.com$/, path: /^\/results/, param: 'search_query' },
  { host: /(^|\.)duckduckgo\.com$/, path: /^\/$/, param: 'q' },
  { host: /(^|\.)search\.yahoo\.com$/, path: /^\/search/, param: 'p' },
  { host: /(^|\.)tiktok\.com$/, path: /^\/search/, param: 'q' },
];
const last = new Map(); // tabId → last query (avoid duplicates)

function queryOf(url) {
  try {
    const u = new URL(url);
    const e = ENGINES.find((x) => x.host.test(u.hostname) && x.path.test(u.pathname));
    const q = e && u.searchParams.get(e.param);
    return q ? q.trim().slice(0, 300) : null;
  } catch { return null; }
}

async function check(tabId, url) {
  const q = queryOf(url);
  if (!q || last.get(tabId) === q) return;
  last.set(tabId, q);
  const { token } = await chrome.storage.local.get('token');
  if (!token) return;
  try {
    const r = await fetch(SERVER + '/api/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({ platform: 'browser', messages: [{ sender: 'search', text: q, direction: 'out' }] }),
    });
    if (r.status === 401) { await chrome.storage.local.set({ status: 'unlinked' }); return; }
    const out = await r.json();
    await chrome.storage.local.set({ status: 'ok', checked_at: Date.now() });
    // a search about self-harm: show the child a kind support page (they can go back)
    if (out.support) chrome.tabs.update(tabId, { url: chrome.runtime.getURL('support.html') });
  } catch { await chrome.storage.local.set({ status: 'offline' }); }
}

// Safe search: Google / Bing results always in strict mode
function safeUrl(url) {
  try {
    const u = new URL(url);
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith('/search') && u.searchParams.get('safe') !== 'active') { u.searchParams.set('safe', 'active'); return u.href; }
    if (/(^|\.)bing\.com$/.test(u.hostname) && /^\/(search|images|videos)/.test(u.pathname) && u.searchParams.get('adlt') !== 'strict') { u.searchParams.set('adlt', 'strict'); return u.href; }
  } catch { /* ignore */ }
  return null;
}

// Website check against the family's AMAN lists (adult, gambling, phishing …); answers cached 10 min
const verdicts = new Map();
async function siteCheck(tabId, url) {
  let host;
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return; host = u.hostname.replace(/^www\./, ''); } catch { return; }
  if (/^(\d+\.){3}\d+$/.test(host) || SERVER.includes('//' + host)) return;
  let v = verdicts.get(host);
  if (!v || Date.now() - v.at > 600000) {
    const { token } = await chrome.storage.local.get('token');
    if (!token) return;
    try {
      const r = await fetch(SERVER + '/api/device/check-domain', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ domain: host }) });
      if (!r.ok) return;
      v = { ...(await r.json()), at: Date.now() }; verdicts.set(host, v);
      if (verdicts.size > 5000) verdicts.clear();
    } catch { return; }
  }
  if (v.blocked) chrome.tabs.update(tabId, { url: chrome.runtime.getURL(`blocked.html?site=${encodeURIComponent(host)}&cat=${encodeURIComponent(v.category || '')}`) });
}
chrome.webNavigation.onBeforeNavigate.addListener((d) => {
  if (d.frameId !== 0) return;
  const safe = safeUrl(d.url);
  if (safe) { chrome.tabs.update(d.tabId, { url: safe }); return; }
  siteCheck(d.tabId, d.url);
});

// Image shield (opt-in, off by default): on image-search / social sites, blur images and videos
// until the child taps/holds them. This injects ONLY a stylesheet — it never reads the page's
// contents, DOM, text or any media. Scoped to the image-heavy hosts listed in the manifest.
const IMG_HOSTS = /(^|\.)(pinterest\.com|reddit\.com|tumblr\.com|giphy\.com|tenor\.com)$/;
const IMG_SEARCH = [
  { host: /(^|\.)google\.[a-z.]+$/, q: (u) => u.searchParams.get('tbm') === 'isch' },
  { host: /(^|\.)bing\.com$/, q: (u) => u.pathname.startsWith('/images') },
  { host: /(^|\.)duckduckgo\.com$/, q: (u) => u.searchParams.get('ia') === 'images' || u.searchParams.get('iax') === 'images' },
  { host: /(^|\.)search\.yahoo\.com$/, q: (u) => u.pathname.startsWith('/search/images') },
];
const SHIELD_CSS = `
  img, picture, video, [style*="background-image"] { filter: blur(22px) grayscale(.2) !important; transition: filter .15s; }
  img:hover, img:active, img:focus, picture:hover, video:hover, video:active, [style*="background-image"]:hover { filter: none !important; }
  html::before { content: "🛡️ أمان — المس الصورة لإظهارها / AMAN — tap an image to reveal"; position: fixed; inset-inline: 0; top: 0; z-index: 2147483647;
    background: #0F2A3F; color: #fff; font: 600 13px/1.6 system-ui, sans-serif; text-align: center; padding: 6px 8px; }
  body { margin-top: 2.2em !important; }`;
async function shield(tabId, url) {
  try {
    const { imageShield } = await chrome.storage.local.get('imageShield');
    if (!imageShield) return;
    const u = new URL(url);
    const on = IMG_HOSTS.test(u.hostname) || IMG_SEARCH.some((e) => e.host.test(u.hostname) && e.q(u));
    if (!on) return;
    await chrome.scripting.insertCSS({ target: { tabId }, css: SHIELD_CSS });
  } catch { /* host not granted or tab gone */ }
}

const filter = { url: [{ schemes: ['https', 'http'] }] };
chrome.webNavigation.onCommitted.addListener((d) => { if (d.frameId === 0) { check(d.tabId, d.url); shield(d.tabId, d.url); } }, filter);
chrome.webNavigation.onHistoryStateUpdated.addListener((d) => { if (d.frameId === 0) check(d.tabId, d.url); }, filter);
chrome.tabs?.onRemoved?.addListener((id) => last.delete(id));

// heartbeat: lets the parent see the protection is still installed
async function beat() {
  const { token } = await chrome.storage.local.get('token');
  if (!token) return;
  fetch(SERVER + '/api/device/heartbeat', { method: 'POST', headers: { authorization: 'Bearer ' + token } }).catch(() => {});
}
chrome.alarms.create('beat', { periodInMinutes: 30 });
chrome.alarms.onAlarm.addListener(beat);
chrome.runtime.onInstalled.addListener((d) => { if (d.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?welcome=1') }); });
