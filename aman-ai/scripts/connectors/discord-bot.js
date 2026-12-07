#!/usr/bin/env node
'use strict';
// Discord connector: an OFFICIAL bot (Discord Bot API) in a server the family/school owns.
// - It sees only channels it was invited to; it cannot read private DMs between users.
// - Messages go only to the local AMAN server (AMAN_URL); nothing is stored by the bot.
// - Members should be told (e.g. in #rules) that an AMAN safety bot is present.
//
// Setup (once): discord.com/developers/applications → New Application → Bot →
//   Reset Token (copy it) and enable "MESSAGE CONTENT INTENT". Then:
//     node scripts/connectors/discord-bot.js --check     → verifies the token, prints the invite link
//
// Config (env, e.g. in a mode-600 file used by systemd):
//   DISCORD_BOT_TOKEN=...                          bot token (secret)
//   AMAN_URL=http://127.0.0.1:4710                 local AMAN server
//   AMAN_DISCORD_MAP=hamdan_d=<device-token>,...   Discord username → AMAN connector token of that child
//   DISCORD_GUILD_ID=123...                        optional: only this server
//
// Routing: a channel's messages are analysed for a child only when that child takes part in
// the channel (posted there in the last 24 h) or is @mentioned — not every child gets every message.
// Requires Node 22+ (global WebSocket / fetch).

const ACTIVE_MS = 24 * 3600000;
const CONTEXT = 6; // earlier channel messages sent with a child's first message, for escalation context

/** Pure routing: decides which mapped children receive which messages. Exported for tests. */
function createRouter(children, now = () => Date.now()) {
  const active = new Map(); // channel → Map(username → last post time)
  const history = new Map(); // channel → recent messages (context)
  return function route(msg) {
    const out = [];
    const ch = msg.channel;
    if (!active.has(ch)) active.set(ch, new Map());
    const seen = active.get(ch);
    if (children.includes(msg.sender)) seen.set(msg.sender, now());
    const hist = history.get(ch) || [];
    for (const child of children) {
      const mentioned = msg.mentions?.includes(child);
      const isActive = seen.has(child) && now() - seen.get(child) < ACTIVE_MS;
      if (!isActive && !mentioned) continue;
      const entry = (m) => ({ sender: m.sender, text: m.text, direction: m.sender === child ? 'out' : 'in' });
      const firstTime = !msg._sentTo?.has(child) && !hist.some((h) => h._sentTo?.has(child));
      const batch = firstTime ? hist.slice(-CONTEXT).map(entry) : [];
      batch.push(entry(msg));
      (msg._sentTo ||= new Set()).add(child);
      out.push({ child, messages: batch });
    }
    hist.push(msg); if (hist.length > 50) hist.shift();
    history.set(ch, hist);
    return out;
  };
}

const FATAL = {
  4004: 'Bot token is wrong (4004). Copy a fresh token: Developer Portal → Bot → Reset Token.',
  4013: 'Invalid intents (4013).',
  4014: 'MESSAGE CONTENT INTENT is not enabled (4014). Developer Portal → Bot → Privileged Gateway Intents → Message Content Intent → Save.',
};

async function check(token, api) {
  const h = { authorization: 'Bot ' + token };
  const me = await fetch(api + '/users/@me', { headers: h });
  if (me.status === 401) { console.error(FATAL[4004]); process.exit(3); }
  if (!me.ok) { console.error('Discord API error', me.status); process.exit(3); }
  const u = await me.json();
  const app = await (await fetch(api + '/oauth2/applications/@me', { headers: h })).json().catch(() => ({}));
  const guilds = await (await fetch(api + '/users/@me/guilds', { headers: h })).json().catch(() => []);
  const contentIntent = app.flags === undefined ? 'unknown' : Boolean(app.flags & ((1 << 18) | (1 << 19)));
  console.log(`Bot: ${u.username} (id ${u.id})`);
  console.log(`Message Content Intent enabled: ${contentIntent}`);
  console.log(`Servers it is in: ${Array.isArray(guilds) && guilds.length ? guilds.map((g) => `${g.name} (${g.id})`).join(', ') : 'none yet'}`);
  // permissions: View Channels (1024) + Read Message History (65536) — read only, cannot post or moderate
  console.log(`Invite link (read-only): https://discord.com/oauth2/authorize?client_id=${u.id}&scope=bot&permissions=66560`);
}

function main() {
  const token = process.env.DISCORD_BOT_TOKEN;
  const base = process.env.AMAN_URL || 'http://127.0.0.1:4710';
  const api = process.env.DISCORD_API_URL || 'https://discord.com/api/v10';
  const gateway = process.env.DISCORD_GATEWAY_URL || 'wss://gateway.discord.gg/?v=10&encoding=json';
  const guildFilter = process.env.DISCORD_GUILD_ID || null;
  if (!token) { console.error('Set DISCORD_BOT_TOKEN'); process.exit(2); }
  if (process.argv.includes('--check')) return check(token, api).catch((e) => { console.error('Cannot reach Discord:', e.message); process.exit(3); });

  const map = Object.fromEntries(String(process.env.AMAN_DISCORD_MAP || '').split(',').filter(Boolean)
    .map((p) => p.split('=').map((s) => s.trim())).map(([u, t]) => [u.toLowerCase(), t]));
  if (!Object.keys(map).length) { console.error('Set AMAN_DISCORD_MAP (discord_username=device_token,...)'); process.exit(2); }
  const route = createRouter(Object.keys(map));
  const INTENTS = (1 << 0) | (1 << 9) | (1 << 15); // GUILDS | GUILD_MESSAGES | MESSAGE_CONTENT
  let seq = null; let hb = null; let queue = []; let delay = 5000;

  function connect() {
    const ws = new WebSocket(gateway);
    ws.onmessage = (ev) => {
      const p = JSON.parse(ev.data);
      if (p.s) seq = p.s;
      if (p.op === 10) {
        clearInterval(hb);
        hb = setInterval(() => ws.send(JSON.stringify({ op: 1, d: seq })), p.d.heartbeat_interval);
        ws.send(JSON.stringify({ op: 2, d: { token, intents: INTENTS, properties: { os: 'linux', browser: 'aman', device: 'aman' } } }));
      } else if (p.op === 1) {
        ws.send(JSON.stringify({ op: 1, d: seq }));
      } else if (p.op === 0 && p.t === 'READY') {
        delay = 5000;
        console.log(`[discord] connected as ${p.d.user.username}; watching for: ${Object.keys(map).join(', ')}`);
      } else if (p.op === 0 && p.t === 'MESSAGE_CREATE') {
        const m = p.d;
        if (m.author?.bot || !m.content || !m.guild_id) return;
        if (guildFilter && m.guild_id !== guildFilter) return;
        const msg = { channel: m.channel_id, sender: String(m.author.username).toLowerCase(), text: m.content.slice(0, 4000), mentions: (m.mentions || []).map((x) => String(x.username).toLowerCase()) };
        for (const r of route(msg)) queue.push(r);
      } else if (p.op === 7 || p.op === 9) {
        ws.close();
      }
    };
    ws.onclose = (ev) => {
      clearInterval(hb);
      if (FATAL[ev.code]) { console.error('[discord] ' + FATAL[ev.code]); process.exit(3); } // systemd stops retrying (see unit)
      console.log(`[discord] disconnected (${ev.code}), retrying in ${delay / 1000}s`);
      setTimeout(connect, delay); delay = Math.min(delay * 2, 300000);
    };
    ws.onerror = () => {};
  }

  async function flush() {
    if (!queue.length) return;
    const items = queue.splice(0, 200);
    const byChild = new Map();
    for (const it of items) byChild.set(it.child, [...(byChild.get(it.child) || []), ...it.messages]);
    for (const [child, messages] of byChild) {
      try {
        const res = await fetch(base + '/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json', 'x-aman': '1', authorization: 'Bearer ' + map[child] }, body: JSON.stringify({ platform: 'discord', messages: messages.slice(-100) }) });
        if (res.status === 401) { console.error(`[discord] AMAN rejected the token for ${child} — create a new connector token in AMAN → Devices`); continue; }
        const out = await res.json();
        if (out.alerts) console.log(`[discord] ${child}: ${out.alerts} alert(s) sent to the parent`);
      } catch (e) { console.error('[discord] AMAN unreachable:', e.message); queue.unshift({ child, messages }); break; }
    }
  }
  setInterval(() => flush().catch(() => {}), 3000);
  connect();
}

if (require.main === module) main();
module.exports = { createRouter };
