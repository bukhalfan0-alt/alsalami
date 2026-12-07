'use strict';
// Minimal filtering DNS forwarder (UDP). Point the home router's DHCP "DNS server"
// (or individual devices) at this machine. Blocked names resolve to 0.0.0.0 / ::.
// Privacy: allowed queries are only COUNTED, never logged by name.
const dgram = require('node:dgram');
const crypto = require('node:crypto');

function parseQuery(buf) {
  if (buf.length < 12) throw new Error('short packet');
  const id = buf.readUInt16BE(0);
  const flags = buf.readUInt16BE(2);
  const qdcount = buf.readUInt16BE(4);
  if (qdcount < 1) throw new Error('no question');
  let off = 12; const labels = [];
  while (true) {
    if (off >= buf.length) throw new Error('bad qname');
    const len = buf[off];
    if (len === 0) { off++; break; }
    if (len > 63) throw new Error('compressed/invalid label');
    labels.push(buf.toString('ascii', off + 1, off + 1 + len));
    off += len + 1;
    if (off > 300) throw new Error('qname too long');
  }
  if (off + 4 > buf.length) throw new Error('short question');
  const qtype = buf.readUInt16BE(off); const qclass = buf.readUInt16BE(off + 2);
  return { id, flags, name: labels.join('.').toLowerCase(), qtype, qclass, questionEnd: off + 4 };
}

// ipv4: answer A queries with this address (captive portal) instead of 0.0.0.0; AAAA then gets no answer.
function buildBlockedResponse(query, buf, ipv4 = null, ttl = 60) {
  const question = buf.subarray(12, query.questionEnd);
  const rd = query.flags & 0x0100;
  let answer = Buffer.alloc(0);
  if (query.qtype === 1 || (query.qtype === 28 && !ipv4)) {
    const rdata = query.qtype === 1 ? Buffer.from(ipv4 ? ipv4.split('.').map(Number) : [0, 0, 0, 0]) : Buffer.alloc(16);
    answer = Buffer.alloc(12 + rdata.length);
    answer.writeUInt16BE(0xc00c, 0); // pointer to qname
    answer.writeUInt16BE(query.qtype, 2);
    answer.writeUInt16BE(1, 4);
    answer.writeUInt32BE(ttl, 6); // TTL
    answer.writeUInt16BE(rdata.length, 10);
    rdata.copy(answer, 12);
  }
  const header = Buffer.alloc(12);
  header.writeUInt16BE(query.id, 0);
  header.writeUInt16BE(0x8000 | rd | 0x0080, 2); // QR, RD copied, RA, RCODE 0
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(answer.length ? 1 : 0, 6);
  return Buffer.concat([header, question, answer]);
}

function buildEmptyResponse(query, buf, rcode = 0) {
  const question = buf.subarray(12, query.questionEnd);
  const header = Buffer.alloc(12);
  header.writeUInt16BE(query.id, 0);
  header.writeUInt16BE(0x8000 | (query.flags & 0x0100) | 0x0080 | rcode, 2);
  header.writeUInt16BE(1, 4);
  return Buffer.concat([header, question]);
}

function buildServfail(buf) {
  const out = Buffer.from(buf.subarray(0, Math.min(buf.length, 512)));
  if (out.length >= 4) out.writeUInt16BE(0x8000 | (out.readUInt16BE(2) & 0x0100) | 0x0080 | 2, 2);
  return out;
}

/**
 * @param {object} opts { host, port, upstream, upstreamPort, decide(domain, clientIp) => {blocked, category}, onEvent(evt) }
 */
function startDnsServer(opts) {
  const server = dgram.createSocket({ type: opts.host.includes(':') ? 'udp6' : 'udp4', reuseAddr: true });
  const upstream = dgram.createSocket(opts.upstream.includes(':') ? 'udp6' : 'udp4');
  const pending = new Map();

  upstream.on('message', (msg) => {
    if (msg.length < 2) return;
    const p = pending.get(msg.readUInt16BE(0));
    if (!p) return;
    pending.delete(msg.readUInt16BE(0));
    clearTimeout(p.timer);
    msg.writeUInt16BE(p.origId, 0);
    server.send(msg, p.rinfo.port, p.rinfo.address);
  });
  upstream.on('error', (e) => opts.onEvent?.({ type: 'error', error: String(e) }));

  server.on('message', (msg, rinfo) => {
    let q;
    try { q = parseQuery(msg); } catch { return; }
    let verdict;
    try { verdict = opts.decide(q.name, rinfo.address); } catch { verdict = { blocked: false }; }
    if (verdict.portal) {
      // Device has not accepted the monitoring notice yet: send every name to the consent portal.
      opts.onEvent?.({ type: 'portal', domain: q.name, clientIp: rinfo.address });
      server.send(buildBlockedResponse(q, msg, verdict.portal, 1), rinfo.port, rinfo.address);
      return;
    }
    opts.onEvent?.({ type: verdict.blocked ? 'blocked' : 'allowed', domain: q.name, qtype: q.qtype, clientIp: rinfo.address, category: verdict.category || null });
    if (verdict.blocked) {
      // empty: NXDOMAIN (switches off browser encrypted DNS / iCloud Private Relay, which would skip the filter)
      server.send(verdict.empty ? buildEmptyResponse(q, msg, 3) : buildBlockedResponse(q, msg), rinfo.port, rinfo.address);
      return;
    }
    if (verdict.rewrite) {
      // SafeSearch: answer with the address of the search engine's "safe" host (IPv4 only)
      Promise.resolve(opts.resolveName ? opts.resolveName(verdict.rewrite) : null).then((ip) => {
        server.send(ip && q.qtype === 1 ? buildBlockedResponse(q, msg, ip, 300) : buildEmptyResponse(q, msg), rinfo.port, rinfo.address);
      }, () => server.send(buildServfail(msg), rinfo.port, rinfo.address));
      return;
    }
    let newId;
    do { newId = crypto.randomInt(0, 65536); } while (pending.has(newId));
    const fwd = Buffer.from(msg);
    fwd.writeUInt16BE(newId, 0);
    const timer = setTimeout(() => {
      pending.delete(newId);
      server.send(buildServfail(msg), rinfo.port, rinfo.address);
    }, opts.timeoutMs || 3000);
    pending.set(newId, { origId: q.id, rinfo, timer });
    upstream.send(fwd, opts.upstreamPort, opts.upstream);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.bind(opts.port, opts.host, () => {
      server.removeListener('error', reject);
      server.on('error', (e) => opts.onEvent?.({ type: 'error', error: String(e) }));
      resolve({ server, upstream, close: () => { server.close(); upstream.close(); } });
    });
  });
}

/** Build a DNS query packet (used by tests and the self-check). */
function buildQuery(name, qtype = 1, id = crypto.randomInt(0, 65536)) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(id, 0); header.writeUInt16BE(0x0100, 2); header.writeUInt16BE(1, 4);
  const parts = name.split('.').map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l, 'ascii')]));
  const tail = Buffer.alloc(4); tail.writeUInt16BE(qtype, 0); tail.writeUInt16BE(1, 2);
  return Buffer.concat([header, ...parts, Buffer.from([0]), tail]);
}

module.exports = { startDnsServer, parseQuery, buildBlockedResponse, buildEmptyResponse, buildQuery };
