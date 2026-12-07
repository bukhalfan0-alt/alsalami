#!/usr/bin/env node
'use strict';
// Minecraft (Java) family-server connector.
// Official & transparent: the parent OWNS the server, and server logs are the owner's data.
// Tails logs/latest.log, extracts chat lines and forwards them to AMAN /api/ingest.
//
// Usage:
//   AMAN_URL=http://127.0.0.1:4710 \
//   AMAN_PLAYERS="HamdanMC=<device-token-of-hamdan>,SalmaMC=<device-token-of-salma>" \
//   node scripts/connectors/minecraft-log-forwarder.js /opt/minecraft/logs/latest.log
//
// Each child is mapped to their in-game name and a "connector" device token created in AMAN.
// Every public chat line is sent to each mapped child's account; their own lines count as "out".
// Tell players on the server (e.g. in the MOTD) that chat is safety-checked.
const fs = require('node:fs');

const file = process.argv[2];
const base = process.env.AMAN_URL || 'http://127.0.0.1:4710';
const players = Object.fromEntries(String(process.env.AMAN_PLAYERS || '').split(',').filter(Boolean).map((p) => p.split('=').map((s) => s.trim())));
const fromStart = process.argv.includes('--from-start');
if (!file || !Object.keys(players).length) {
  console.error('usage: AMAN_PLAYERS="Player=token,..." node minecraft-log-forwarder.js <path/to/latest.log> [--from-start]');
  process.exit(2);
}

// Vanilla:  [12:34:56] [Server thread/INFO]: <Steve> hello
// Paper:    [12:34:56 INFO]: <Steve> hello      Also handles "[Not Secure] <Steve> hi"
const CHAT = /\]:\s+(?:\[Not Secure\]\s+)?<([A-Za-z0-9_]{1,16})>\s(.+)$/;
const WHISPER = /\]:\s+([A-Za-z0-9_]{1,16}) whispers to ([A-Za-z0-9_]{1,16}): (.+)$/;

function parseLine(line) {
  let m = line.match(CHAT);
  if (m) return { sender: m[1], text: m[2] };
  m = line.match(WHISPER);
  if (m) return { sender: m[1], to: m[2], text: m[3] };
  return null;
}

let offset = 0; let partial = ''; let queue = [];
function readNew() {
  let st;
  try { st = fs.statSync(file); } catch { return; }
  if (st.size < offset) { offset = 0; partial = ''; } // log rotated
  if (st.size === offset) return;
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(st.size - offset);
  fs.readSync(fd, buf, 0, buf.length, offset);
  fs.closeSync(fd);
  offset = st.size;
  const lines = (partial + buf.toString('utf8')).split(/\r?\n/);
  partial = lines.pop();
  for (const l of lines) { const c = parseLine(l); if (c) queue.push(c); }
}

async function flush() {
  if (!queue.length) return;
  const batch = queue.splice(0, 100);
  for (const [player, token] of Object.entries(players)) {
    // whispers are only relevant to the two players involved
    const msgs = batch.filter((m) => !m.to || m.to === player || m.sender === player)
      .map((m) => ({ sender: m.sender, text: m.text, direction: m.sender === player ? 'out' : 'in' }));
    if (!msgs.length) continue;
    try {
      const res = await fetch(base + '/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ platform: 'minecraft', messages: msgs }) });
      const out = await res.json();
      if (!res.ok) console.error(`[mc] ${player}: ${res.status} ${out.error}`);
      else if (out.alerts) console.log(`[mc] ${player}: ${out.analyzed} analysed, ${out.alerts} alert(s)`);
    } catch (e) { console.error('[mc] AMAN unreachable:', e.message); queue.unshift(...batch); return; }
  }
}

if (!fromStart) { try { offset = fs.statSync(file).size; } catch { /* file may appear later */ } }
readNew();
setInterval(readNew, 1000);
setInterval(() => flush().catch(() => {}), 3000);
if (process.argv.includes('--once')) setTimeout(() => flush().then(() => process.exit(0)), 1500);
console.log(`[mc] watching ${file} for ${Object.keys(players).join(', ')} → ${base}`);
module.exports = { parseLine };
