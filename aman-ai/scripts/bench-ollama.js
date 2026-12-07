#!/usr/bin/env node
'use strict';
// Benchmark the LOCAL model (Ollama) on the synthetic dataset — run this on the home server.
//   OLLAMA_MODEL=qwen2.5:14b node --disable-warning=ExperimentalWarning scripts/bench-ollama.js [limit]
// Reports latency and detection quality for: rules only, LLM only, combined. Writes docs/results/ollama-<model>.json
process.env.OLLAMA_MODE = 'all';
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../src/detector/engine');
const ollama = require('../src/detector/ollama');
const data = require('../tests/dataset');

(async () => {
  const st = await ollama.status(true);
  if (!st.ok) { console.error('Ollama not ready:', st.error, '\nRun: ollama pull', st.model); process.exit(1); }
  const limit = Number(process.argv[2]) || data.length;
  const RANK = { none: 0, low: 1, medium: 2, high: 3, critical: 4 };
  const rows = []; const lat = [];
  for (const d of data.slice(0, limit)) {
    const rule = engine.analyzeText(d.text, { age: 11, direction: d.dir || 'in' });
    const t = Date.now();
    const llm = await ollama.classify(d.text);
    lat.push(Date.now() - t);
    const comb = ollama.combine(rule, llm);
    const sev = (s) => RANK[engine.severityOf(s)] >= 2;
    rows.push({ alert: d.alert, rules: sev(rule.score), llm: llm ? sev(llm.risk) : false, combined: sev(comb.score) });
    process.stdout.write('.');
  }
  const m = (k) => {
    const tp = rows.filter((r) => r.alert && r[k]).length; const fp = rows.filter((r) => !r.alert && r[k]).length; const fn = rows.filter((r) => r.alert && !r[k]).length;
    const p = tp / Math.max(1, tp + fp); const rc = tp / Math.max(1, tp + fn);
    return { precision: +p.toFixed(3), recall: +rc.toFixed(3), f1: +(2 * p * rc / Math.max(1e-9, p + rc)).toFixed(3) };
  };
  lat.sort((a, b) => a - b);
  const out = { model: st.model, n: rows.length, latency_ms: { p50: lat[Math.floor(lat.length / 2)], p95: lat[Math.floor(lat.length * 0.95)] }, rules: m('rules'), llm: m('llm'), combined: m('combined') };
  console.log('\n', out);
  fs.mkdirSync(path.join(__dirname, '..', 'docs', 'results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'results', `ollama-${st.model.replace(/[^a-z0-9.-]/gi, '_')}.json`), JSON.stringify(out, null, 2));
})();
