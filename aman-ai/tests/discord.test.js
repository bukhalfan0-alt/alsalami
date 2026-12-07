'use strict';
// Discord connector: routing unit tests + end-to-end against a mock Discord gateway (synthetic data only).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createRouter } = require('../scripts/connectors/discord-bot.js');

test('router: only children taking part in a channel (or @mentioned) receive its messages', () => {
  let t = 1000;
  const route = createRouter(['hamdan', 'maitha'], () => t);
  assert.deepEqual(route({ channel: 'c1', sender: 'stranger', text: 'hi all' }), [], 'no child active yet');
  const r1 = route({ channel: 'c1', sender: 'hamdan', text: 'hello' });
  assert.equal(r1.length, 1); assert.equal(r1[0].child, 'hamdan');
  assert.deepEqual(r1[0].messages.map((m) => m.text), ['hi all', 'hello'], 'first message carries earlier context');
  assert.equal(r1[0].messages[1].direction, 'out');
  const r2 = route({ channel: 'c1', sender: 'stranger', text: 'add me on snap' });
  assert.deepEqual(r2.map((x) => x.child), ['hamdan']); assert.equal(r2[0].messages.length, 1); assert.equal(r2[0].messages[0].direction, 'in');
  assert.deepEqual(route({ channel: 'c2', sender: 'stranger', text: 'x' }), [], 'other channel: hamdan not there');
  assert.deepEqual(route({ channel: 'c2', sender: 'stranger', text: '@maitha hey', mentions: ['maitha'] }).map((x) => x.child), ['maitha']);
  t += 25 * 3600000;
  assert.deepEqual(route({ channel: 'c1', sender: 'stranger', text: 'later' }), [], 'inactive after 24 h');
});

// ── minimal WebSocket server (RFC 6455, text frames) acting as the Discord gateway ──
function mockGateway(script) {
  const server = http.createServer();
  const state = { identified: null, sockets: [] };
  server.on('upgrade', (req, sock) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    state.sockets.push(sock);
    const send = (obj) => {
      const data = Buffer.from(JSON.stringify(obj));
      const head = data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 255]);
      sock.write(Buffer.concat([head, data]));
    };
    let buf = Buffer.alloc(0);
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 6) {
        let len = buf[1] & 127; let off = 2;
        if (len === 126) { len = buf.readUInt16BE(2); off = 4; }
        if (buf.length < off + 4 + len) return;
        const mask = buf.subarray(off, off + 4);
        const payload = Buffer.from(buf.subarray(off + 4, off + 4 + len).map((b, i) => b ^ mask[i % 4]));
        const opcode = buf[0] & 15; buf = buf.subarray(off + 4 + len);
        if (opcode !== 1) continue;
        const p = JSON.parse(payload);
        if (p.op === 2) { state.identified = p.d; script(send); }
      }
    });
    sock.on('error', () => {});
    send({ op: 10, d: { heartbeat_interval: 30000 } });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, state, port: server.address().port })));
}

test('end-to-end: mock Discord gateway → bot → AMAN ingest → alert only for the child in the channel', async (t) => {
  // stand-in AMAN /api/ingest: records what each device token receives
  const got = {};
  const aman = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => { b += c; }); rq.on('end', () => {
      const tok = (rq.headers.authorization || '').replace('Bearer ', '');
      (got[tok] ||= []).push(...JSON.parse(b).messages);
      rs.setHeader('content-type', 'application/json'); rs.end(JSON.stringify({ analyzed: 1, alerts: 1 }));
    });
  });
  await new Promise((r) => aman.listen(0, '127.0.0.1', r));
  const msg = (id, user, content, extra = {}) => ({ op: 0, t: 'MESSAGE_CREATE', s: id, d: { id: String(id), guild_id: 'g1', channel_id: 'c1', author: { username: user }, content, mentions: [], ...extra } });
  const gw = await mockGateway((send) => {
    send({ op: 0, t: 'READY', s: 1, d: { user: { username: 'AMAN' } } });
    send(msg(2, 'Hamdan_D', 'hi guys'));
    send(msg(3, 'stranger99', 'كلمني خاص في السناب ولا تقول لاهلك'));
    send(msg(4, 'stranger99', 'dm only', { guild_id: undefined }));
    send(msg(5, 'otherbot', 'beep', { author: { username: 'otherbot', bot: true } }));
  });
  const bot = spawn(process.execPath, [path.join(__dirname, '../scripts/connectors/discord-bot.js')], {
    env: { ...process.env, DISCORD_BOT_TOKEN: 'test-token', AMAN_URL: `http://127.0.0.1:${aman.address().port}`, DISCORD_GATEWAY_URL: `ws://127.0.0.1:${gw.port}`, AMAN_DISCORD_MAP: 'hamdan_d=TOK-H, maitha=TOK-M' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = ''; bot.stdout.on('data', (c) => { log += c; }); bot.stderr.on('data', (c) => { log += c; });
  t.after(() => { bot.kill(); aman.close(); for (const s of gw.state.sockets) s.destroy(); gw.server.close(); });
  for (let i = 0; i < 80 && !(got['TOK-H']?.length >= 2); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(gw.state.identified.token, 'test-token');
  assert.equal(gw.state.identified.intents & (1 << 15), 1 << 15, 'asks for message content intent');
  assert.deepEqual(got['TOK-H'].map((m) => [m.text, m.direction]), [['hi guys', 'out'], ['كلمني خاص في السناب ولا تقول لاهلك', 'in']], log);
  assert.equal(got['TOK-M'], undefined, 'child not in the channel receives nothing');
  assert.match(log, /connected as AMAN/);
});

test('bad token / missing intent: bot stops with a clear message instead of looping', async () => {
  const gw = await mockGateway(() => {});
  gw.server.removeAllListeners('upgrade');
  gw.server.on('upgrade', (req, sock) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const reason = Buffer.from([0x0f, 0xae]); // close code 4014
    sock.write(Buffer.concat([Buffer.from([0x88, reason.length]), reason]));
    sock.on('data', () => sock.end()); sock.on('error', () => {});
  });
  const bot = spawn(process.execPath, [path.join(__dirname, '../scripts/connectors/discord-bot.js')], {
    env: { ...process.env, DISCORD_BOT_TOKEN: 'x', AMAN_URL: 'http://127.0.0.1:9', DISCORD_GATEWAY_URL: `ws://127.0.0.1:${gw.port}`, AMAN_DISCORD_MAP: 'a=b' },
  });
  let err = ''; bot.stderr.on('data', (c) => { err += c; });
  const code = await new Promise((r) => { const k = setTimeout(() => { bot.kill(); r('timeout'); }, 8000); bot.on('exit', (c) => { clearTimeout(k); r(c); }); });
  gw.server.close();
  assert.equal(code, 3, err); assert.match(err, /MESSAGE CONTENT INTENT/);
});
