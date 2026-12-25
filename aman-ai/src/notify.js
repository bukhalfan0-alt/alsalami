'use strict';
// Real-time notifications.
//  - Server-Sent Events to every open parent dashboard (instant, works on phones as a PWA).
//  - Optional self-hosted ntfy topic / webhook for push to phones when the app is closed.
// Push payloads NEVER contain chat text — only child name, category and severity.
const config = require('./config');

const clients = new Map(); // familyId -> Set<{res, role, userId, childId}>

function subscribe(familyId, client) {
  if (!clients.has(familyId)) clients.set(familyId, new Set());
  clients.get(familyId).add(client);
  return () => clients.get(familyId)?.delete(client);
}

function publish(familyId, event, { parentsOnly = true, childId = null } = {}) {
  const set = clients.get(familyId);
  if (!set) return 0;
  const data = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  let n = 0;
  for (const c of set) {
    if (c.role === 'parent' || (!parentsOnly && c.role === 'child' && c.userId === childId)) {
      try { c.res.write(data); n++; } catch { /* closed */ }
    }
  }
  return n;
}

const PRIORITY = { low: 2, medium: 3, high: 4, critical: 5 };
// Telegram: bot token + chat id saved by a parent (sealed in the database) or set in aman.env.
let tgGet = () => null; // set by the server: () => ({ token, chat }) | null
function setTelegramSource(fn) { tgGet = fn; }
const tgApi = () => process.env.AMAN_TELEGRAM_API || 'https://api.telegram.org';
function telegramConf() {
  const env = config.notify.telegramToken && config.notify.telegramChat ? { token: config.notify.telegramToken, chat: config.notify.telegramChat } : null;
  try { return tgGet() || env; } catch { return env; }
}
const telegramOn = () => Boolean(telegramConf());
async function sendTelegram(text, conf = telegramConf()) {
  if (!conf) return { ok: false, error: 'not_set' };
  const r = await fetch(`${tgApi()}/bot${conf.token}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: conf.chat, text: String(text).slice(0, 3500), disable_web_page_preview: true }),
    signal: AbortSignal.timeout(8000),
  }).catch((e) => ({ ok: false, status: 0, json: async () => ({ description: e.message }) }));
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { ok: false, error: String(j.description || 'HTTP ' + r.status).slice(0, 120) };
}
const SEV_ICON = { critical: '🔴', high: '🟠', medium: '🟡', low: '🔵' };

async function pushExternal({ title, message, severity, tags = [] }) {
  const tasks = [];
  if (telegramOn()) tasks.push(sendTelegram(`${SEV_ICON[severity] || '🛡'} ${title}\n${message}`).catch(() => null));
  if (config.notify.ntfyUrl) {
    tasks.push(fetch(config.notify.ntfyUrl, {
      method: 'POST',
      headers: { Title: encodeURIComponent(title), Priority: String(PRIORITY[severity] || 3), Tags: tags.join(','), 'X-Title-Encoding': 'uri' },
      body: message,
      signal: AbortSignal.timeout(5000),
    }).catch(() => null));
  }
  if (config.notify.webhookUrl) {
    tasks.push(fetch(config.notify.webhookUrl, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title, message, severity }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => null));
  }
  await Promise.all(tasks);
}

function heartbeat() {
  for (const set of clients.values()) for (const c of set) { try { c.res.write(': ping\n\n'); } catch { /* ignore */ } }
}

module.exports = { subscribe, publish, pushExternal, heartbeat, sendTelegram, telegramOn, setTelegramSource, _clients: clients };
