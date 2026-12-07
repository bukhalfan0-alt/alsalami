'use strict';
// Performance test with synthetic data: detector throughput, HTTP ingest load, DNS filter QPS.
// Writes docs/results/perf.json.  Run: npm run test:perf
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dgram = require('node:dgram');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aman-perf-'));
const DNS_PORT = 30000 + Math.floor(Math.random() * 20000);
// local mock upstream resolver (answers every query) so the forwarded path can be measured offline
const upstream = dgram.createSocket('udp4');
upstream.on('message', (m, ri) => {
  const out = Buffer.concat([m, Buffer.from([0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 93, 184, 216, 34])]);
  out.writeUInt16BE(0x8180, 2); out.writeUInt16BE(1, 6); upstream.send(out, ri.port, ri.address);
});
const UP_PORT = DNS_PORT + 1;
upstream.bind(UP_PORT, '127.0.0.1');
Object.assign(process.env, { AMAN_DATA_DIR: TMP, OLLAMA_MODE: 'off', AMAN_DNS_HOST: '127.0.0.1', AMAN_DNS_PORT: String(DNS_PORT), AMAN_DNS_UPSTREAM: '127.0.0.1', AMAN_DNS_UPSTREAM_PORT: String(UP_PORT), AMAN_IP_RATE: '1000000' });

const engine = require('../src/detector/engine');
const data = require('./dataset');
const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(3); };

async function main() {
  const results = { generated_at: new Date().toISOString(), machine: { cpus: os.cpus().length, cpu: os.cpus()[0].model, mem_gb: +(os.totalmem() / 2 ** 30).toFixed(1), node: process.version } };

  // 1) Detector throughput (single core)
  const texts = data.map((d) => d.text);
  const lat = []; const N = 20000;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) {
    const s = process.hrtime.bigint();
    engine.analyzeText(texts[i % texts.length], { age: 11 });
    lat.push(Number(process.hrtime.bigint() - s) / 1e6);
  }
  const sec = Number(process.hrtime.bigint() - t0) / 1e9;
  results.detector = { messages: N, msgs_per_sec: Math.round(N / sec), p50_ms: pct(lat, 0.5), p99_ms: pct(lat, 0.99) };
  console.log('detector', results.detector);

  // 2) HTTP ingest under load
  const app = await require('../server.js').start({ port: 0, host: '127.0.0.1', portalPort: 0 });
  const base = `http://127.0.0.1:${app.port}`;
  const S = require('../src/service'); const db = require('../src/db'); const C = require('../src/crypto');
  const fam = S.createFamily('Perf');
  const child = db.run("INSERT INTO users (family_id, role, name, username, secret_hash, age, created_at) VALUES (?,?,?,?,?,?,?)", fam.id, 'child', 'P', 'p', C.hashSecret('1234'), 11, Date.now()).lastInsertRowid;
  const WORKERS = 50; const PER = 40; const tokens = [];
  for (let i = 0; i < WORKERS; i++) {
    const tok = C.randomToken(32);
    db.run('INSERT INTO devices (family_id, child_id, name, kind, token_hash, created_at) VALUES (?,?,?,?,?,?)', fam.id, child, 'd' + i, 'connector', C.sha256(tok), Date.now());
    tokens.push(tok);
  }
  const reqLat = []; let errors = 0; let msgs = 0;
  const h0 = Date.now();
  await Promise.all(tokens.map(async (tok, w) => {
    for (let i = 0; i < PER; i++) {
      const batch = Array.from({ length: 5 }, (_, k) => ({ sender: 'u' + k, text: texts[(w * PER + i * 5 + k) % texts.length] }));
      const s = performance.now();
      const r = await fetch(base + '/api/ingest', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ platform: 'other', messages: batch }) });
      await r.arrayBuffer();
      reqLat.push(performance.now() - s);
      if (r.ok) msgs += 5; else errors++;
    }
  }));
  const hs = (Date.now() - h0) / 1000;
  results.http_ingest = { requests: WORKERS * PER, concurrency: WORKERS, messages: msgs, errors, req_per_sec: Math.round(WORKERS * PER / hs), msgs_per_sec: Math.round(msgs / hs), p50_ms: pct(reqLat, 0.5), p95_ms: pct(reqLat, 0.95), p99_ms: pct(reqLat, 0.99), alerts_created: db.get('SELECT COUNT(*) n FROM alerts').n };
  console.log('http_ingest', results.http_ingest);

  // 3) DNS filter: bounded in-flight window (like real resolvers), blocked + forwarded paths
  const { buildQuery } = require('../src/dns');
  async function dnsBench(names, Q, window = 64) {
    const sock = dgram.createSocket('udp4');
    await new Promise((r) => sock.bind(0, '127.0.0.1', r));
    const sentAt = new Map(); const lat = []; let next = 0; let got = 0;
    const t = Date.now();
    await new Promise((resolve) => {
      const send = () => { const id = next % 65536; sentAt.set(id, process.hrtime.bigint()); sock.send(buildQuery(names[next % names.length], 1, id), DNS_PORT, '127.0.0.1'); next++; };
      sock.on('message', (m) => {
        const s0 = sentAt.get(m.readUInt16BE(0)); if (s0) lat.push(Number(process.hrtime.bigint() - s0) / 1e6);
        if (++got >= Q) return resolve();
        if (next < Q) send();
      });
      for (let i = 0; i < window; i++) send();
      setTimeout(resolve, 30000);
    });
    sock.close();
    const s = (Date.now() - t) / 1000;
    return { queries: Q, answered: got, qps: Math.round(got / s), p50_ms: pct(lat, 0.5), p99_ms: pct(lat, 0.99) };
  }
  results.dns_blocked = await dnsBench(['adult-site.test', 'www.ome.tv', 'stake.com'], 20000);
  console.log('dns_blocked', results.dns_blocked);
  results.dns_forwarded_mock_upstream = await dnsBench(['example.org', 'roblox.com', 'school.ae'], 20000);
  console.log('dns_forwarded', results.dns_forwarded_mock_upstream);

  results.memory_rss_mb = Math.round(process.memoryUsage().rss / 2 ** 20);
  fs.mkdirSync(path.join(__dirname, '..', 'docs', 'results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'results', 'perf.json'), JSON.stringify(results, null, 2));
  console.log('rss MB', results.memory_rss_mb);
  app.close();
  setTimeout(() => process.exit(0), 200);
}
main().catch((e) => { console.error(e); process.exit(1); });
