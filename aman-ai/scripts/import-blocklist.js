#!/usr/bin/env node
'use strict';
// Import a public hosts/domain list into config/blocklist.txt under a category.
// Usage: node scripts/import-blocklist.js <url-or-file> <category>
// Examples (run on the home server):
//   node scripts/import-blocklist.js https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/porn-only/hosts adult
//   node scripts/import-blocklist.js https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/gambling-only/hosts gambling
//   node scripts/import-blocklist.js https://urlhaus.abuse.ch/downloads/hostfile/ malware
// Restart AMAN afterwards (sudo systemctl restart aman-ai).
const fs = require('node:fs');
const path = require('node:path');
const { Blocklist } = require('../src/blocklist');

(async () => {
  const [src, category] = process.argv.slice(2);
  if (!src || !/^[a-z_-]+$/.test(category || '')) { console.error('usage: import-blocklist.js <url|file> <category>'); process.exit(2); }
  const text = /^https?:\/\//.test(src) ? await (await fetch(src)).text() : fs.readFileSync(src, 'utf8');
  const tmp = new Blocklist();
  const n = tmp.loadText(text, category);
  const target = process.env.AMAN_BLOCKLIST || path.join(__dirname, '..', 'config', 'blocklist.txt');
  const existing = new Blocklist(); existing.loadFile(target);
  const fresh = [...tmp.map.keys()].filter((d) => !existing.map.has(d));
  fs.appendFileSync(target, `\n[${category}]\n# imported ${new Date().toISOString()} from ${src}\n${fresh.join('\n')}\n`);
  console.log(`parsed ${n}, added ${fresh.length} new domains to [${category}] in ${target}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
