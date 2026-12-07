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
async function pushExternal({ title, message, severity, tags = [] }) {
  const tasks = [];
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

module.exports = { subscribe, publish, pushExternal, heartbeat, _clients: clients };
