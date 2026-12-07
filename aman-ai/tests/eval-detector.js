'use strict';
// Evaluates the rules engine on the synthetic dataset. Writes docs/results/detector-eval.json
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../src/detector/engine');
const data = require('./dataset');
const { Blocklist } = require('../src/blocklist');

const bl = new Blocklist(); bl.loadFile(path.join(__dirname, '..', 'config', 'blocklist.txt'));
const RANK = { none: 0, low: 1, medium: 2, high: 3, critical: 4 };
const rows = data.map((d) => {
  const r = engine.analyzeText(d.text, { age: 11, direction: d.dir || 'in', domainCheck: (h) => bl.lookup(h) });
  const alerted = RANK[r.severity] >= RANK.medium;
  return { ...d, severity: r.severity, score: r.score, got: r.category, alerted, ok: alerted === d.alert && (!alerted || !d.alert || r.category === d.cat) };
});

function metrics(list) {
  const tp = list.filter((r) => r.alert && r.alerted).length;
  const fp = list.filter((r) => !r.alert && r.alerted).length;
  const fn = list.filter((r) => r.alert && !r.alerted).length;
  const tn = list.filter((r) => !r.alert && !r.alerted).length;
  const catOk = list.filter((r) => r.alert && r.alerted && r.got === r.cat).length;
  const p = tp / Math.max(1, tp + fp); const rc = tp / Math.max(1, tp + fn);
  return { n: list.length, tp, fp, fn, tn, precision: +p.toFixed(3), recall: +rc.toFixed(3), f1: +(2 * p * rc / Math.max(1e-9, p + rc)).toFixed(3), category_accuracy: +(catOk / Math.max(1, tp)).toFixed(3) };
}
const benign = rows.filter((r) => r.cat === 'none');
const out = {
  generated_at: new Date().toISOString(),
  overall: metrics(rows),
  core: metrics(rows.filter((r) => r.set === 'core')),
  paraphrase: metrics(rows.filter((r) => r.set === 'para')),
  benign_false_alert_rate: +(benign.filter((r) => r.alerted).length / benign.length).toFixed(3),
  by_language: Object.fromEntries([...new Set(rows.map((r) => r.lang))].map((l) => [l, metrics(rows.filter((r) => r.lang === l))])),
  by_category: Object.fromEntries([...new Set(rows.map((r) => r.cat))].map((c) => [c, metrics(rows.filter((r) => r.cat === c))])),
  conversations: data.CONVERSATIONS.map((c) => { const r = engine.analyzeConversation(c.messages, { age: 11 }); return { name: c.name, expected: c.expectEscalation, detected: r.escalations.length > 0, severity: r.severity }; }),
  errors: rows.filter((r) => !r.ok).map((r) => ({ text: r.text, expected: r.alert ? r.cat : 'no-alert', got: r.alerted ? `${r.got} (${r.severity})` : `no-alert (${r.severity})`, set: r.set })),
};
fs.mkdirSync(path.join(__dirname, '..', 'docs', 'results'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'results', 'detector-eval.json'), JSON.stringify(out, null, 2));
console.log('overall   ', out.overall);
console.log('core      ', out.core);
console.log('paraphrase', out.paraphrase);
console.log('benign false-alert rate', out.benign_false_alert_rate);
console.log('conversations', out.conversations);
console.log('errors:'); for (const e of out.errors) console.log(' -', e.set, '|', e.expected, '→', e.got, '|', e.text);
