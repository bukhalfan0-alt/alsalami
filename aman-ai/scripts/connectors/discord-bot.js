#!/usr/bin/env node
'use strict';
// Discord connector: an OFFICIAL bot (Discord Bot API) in a server the family/school owns.
// It can only see channels it was invited to; it cannot read private DMs between users.
// Members should be told (e.g. in #rules) that an AMAN safety bot is present.
//
// Setup: discord.com/developers → New Application → Bot → copy token, enable "Message Content Intent",
//        invite with scopes "bot" and permission "Read Messages/View Channels".
// Usage:
//   DISCORD_BOT_TOKEN=... AMAN_URL=http://127.0.0.1:4710 \
//   AMAN_DISCORD_MAP="hamdan_discord=<device-token>,maitha.d=<device-token>" \
//   [DISCORD_GUILD_ID=123...] node scripts/connectors/discord-bot.js
// Requires Node 22+ (global WebSocket). Status: implemented, not tested against live Discord
// from the build environment (no access) — test with your bot token on the home server.
const token = process.env.DISCORD_BOT_TOKEN;
const base = process.env.AMAN_URL || 'http://127.0.0.1:4710';
const guildFilter = process.env.DISCORD_GUILD_ID || null;
const map = Object.fromEntries(String(process.env.AMAN_DISCORD_MAP || '').split(',').filter(Boolean).map((p) => p.split('=').map((s) => s.trim())));
if (!token || !Object.keys(map).length) { console.error('Set DISCORD_BOT_TOKEN and AMAN_DISCORD_MAP'); process.exit(2); }

const INTENTS = (1 << 0) | (1 << 9) | (1 << 15); // GUILDS | GUILD_MESSAGES | MESSAGE_CONTENT
let seq = null; let hb = null; let queue = [];

function connect() {
  const ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json');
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
      console.log(`[discord] connected as ${p.d.user.username}`);
    } else if (p.op === 0 && p.t === 'MESSAGE_CREATE') {
      const m = p.d;
      if (m.author?.bot || !m.content) return;
      if (guildFilter && m.guild_id !== guildFilter) return;
      queue.push({ sender: m.author.username, text: m.content.slice(0, 4000) });
    } else if (p.op === 7 || p.op === 9) {
      ws.close();
    }
  };
  ws.onclose = () => { clearInterval(hb); console.log('[discord] disconnected, retrying in 5s'); setTimeout(connect, 5000); };
  ws.onerror = () => {};
}

async function flush() {
  if (!queue.length) return;
  const batch = queue.splice(0, 100);
  for (const [user, devToken] of Object.entries(map)) {
    const messages = batch.map((m) => ({ ...m, direction: m.sender === user ? 'out' : 'in' }));
    try {
      const res = await fetch(base + '/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + devToken }, body: JSON.stringify({ platform: 'discord', messages }) });
      const out = await res.json();
      if (out.alerts) console.log(`[discord] ${user}: ${out.alerts} alert(s)`);
    } catch (e) { console.error('[discord] AMAN unreachable:', e.message); }
  }
}
setInterval(() => flush().catch(() => {}), 3000);
connect();
