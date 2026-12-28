'use strict';
// Stage 2: local LLM second opinion through Ollama (runs on the home server's GPU).
// Text never leaves the machine: we only talk to OLLAMA_URL (default 127.0.0.1).
const config = require('../config');

const SYSTEM_PROMPT = `You are AMAN, a child-safety risk classifier running locally for a family in the UAE.
You read short chat messages a child received or sent in online games/apps. Messages may be in
Emirati/Gulf Arabic dialect, Modern Standard Arabic, Arabizi (Arabic in Latin letters and digits) or English.
Classify ONLY the risk to the child. Normal gaming trash-talk ("I'll kill you next round") is NOT a threat.
Categories: grooming, sextortion, harassment, bullying, scam, threat, extremism (terrorist groups, recruitment, ISIS/Daesh),
violence (weapons, explosives, attacks on schools/real people), drugs (selling or using drugs, alcohol, inhalants), adult (pornography, sexual content), imitation (dangerous challenges, copying risky stunts from videos/games), harmful (gambling, other harmful content), selfharm
(suicide, self-injury, overdose), privacy, none. Merely mentioning a news event is low risk; recruitment, instructions or intent is high.
Reply with STRICT JSON only:
{"risk": number 0..1, "category": one category, "severity": "none"|"low"|"medium"|"high"|"critical",
 "explanation_ar": "short Arabic explanation for a parent, do not quote the message",
 "explanation_en": "short English explanation for a parent, do not quote the message"}`;

let lastStatus = { ok: null, checkedAt: 0, models: [], error: null };

async function fetchJson(url, body, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function status(force = false) {
  if (config.ollama.mode === 'off') return { ok: false, mode: 'off', model: config.ollama.model, models: [], error: 'disabled' };
  if (!force && Date.now() - lastStatus.checkedAt < 30000) return { ...lastStatus, mode: config.ollama.mode, model: config.ollama.model };
  try {
    const tags = await fetchJson(`${config.ollama.url}/api/tags`, null, 3000);
    const models = (tags.models || []).map((m) => m.name);
    const has = models.some((m) => m === config.ollama.model || m.startsWith(config.ollama.model + ':') || config.ollama.model.startsWith(m));
    lastStatus = { ok: has, checkedAt: Date.now(), models, error: has ? null : `model ${config.ollama.model} not pulled` };
  } catch (e) {
    lastStatus = { ok: false, checkedAt: Date.now(), models: [], error: String(e.message || e) };
  }
  return { ...lastStatus, mode: config.ollama.mode, model: config.ollama.model };
}

const VALID = new Set(['grooming', 'sextortion', 'harassment', 'bullying', 'scam', 'threat', 'extremism', 'violence', 'drugs', 'adult', 'imitation', 'harmful', 'selfharm', 'privacy', 'none']);
function parseVerdict(content) {
  let obj;
  try { obj = JSON.parse(content); } catch {
    const m = String(content).match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { obj = JSON.parse(m[0]); } catch { return null; }
  }
  const risk = Math.max(0, Math.min(1, Number(obj.risk) || 0));
  const category = VALID.has(obj.category) ? obj.category : 'none';
  return {
    risk, category,
    severity: String(obj.severity || 'none'),
    explanation_ar: String(obj.explanation_ar || '').slice(0, 400),
    explanation_en: String(obj.explanation_en || '').slice(0, 400),
  };
}

/** Ask the local model. Returns null when unavailable (caller falls back to rules only). */
async function classify(text, contextLines = []) {
  if (config.ollama.mode === 'off') return null;
  const st = await status();
  if (!st.ok) return null;
  const user = (contextLines.length ? `Previous messages (context):\n${contextLines.map((l) => '- ' + l).join('\n')}\n\n` : '') + `Message to classify:\n${text}`;
  try {
    const out = await fetchJson(`${config.ollama.url}/api/chat`, {
      model: config.ollama.model,
      stream: false,
      format: 'json',
      ...(config.ollama.think !== undefined ? { think: config.ollama.think } : {}),
      options: { temperature: 0, num_ctx: 4096 },
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: user.slice(0, 6000) }],
    }, config.ollama.timeoutMs);
    return parseVerdict(out?.message?.content || '');
  } catch (e) {
    lastStatus = { ...lastStatus, ok: false, error: String(e.message || e), checkedAt: Date.now() };
    return null;
  }
}

/** Combine rules + LLM. Safety first: an LLM can raise risk, but cannot erase a critical rule hit. */
function combine(rule, llm) {
  if (!llm) return { score: rule.score, category: rule.category, llm: null };
  // Safety invariant: the local LLM may only RAISE risk, never pull a rule hit below its own
  // score. So the combined score is floored at rule.score; a hostile or mistaken LLM verdict
  // (risk 0) can no longer mute a grooming/threat/drug rule hit.
  const score = Math.max(rule.score, llm.risk * 0.9, rule.score * 0.65 + llm.risk * 0.35);
  let category = rule.category;
  if ((!category || llm.risk > rule.score) && llm.category !== 'none') category = llm.category;
  return { score: +score.toFixed(3), category, llm };
}

const INSIGHT_PROMPT = `You are a calm, practical family online-safety advisor in the UAE. You receive ONLY aggregated numbers
about a child's home internet use (minutes per app, blocked-site categories, alert counts by category) — never messages.
Write for a parent, in Arabic (Gulf-friendly Modern Standard Arabic) AND English. Be specific, kind and non-alarmist;
do not invent facts beyond the numbers. Return JSON:
{"summary_ar": "3-5 sentences", "summary_en": "3-5 sentences",
 "risks": [{"ar": "...", "en": "...", "level": "low|medium|high"}],
 "tips": [{"ar": "...", "en": "..."}]}  (2-4 risks, 3-5 tips, age-appropriate).`;

/** Family insights from aggregated numbers (local model only). Returns null when the model is unavailable. */
async function insights(facts) {
  if (config.ollama.mode === 'off') return null;
  const st = await status();
  if (!st.ok) return null;
  try {
    const out = await fetchJson(`${config.ollama.url}/api/chat`, {
      model: config.ollama.model, stream: false, format: 'json',
      ...(config.ollama.think !== undefined ? { think: config.ollama.think } : {}),
      options: { temperature: 0.2, num_ctx: 6144 },
      messages: [{ role: 'system', content: INSIGHT_PROMPT }, { role: 'user', content: JSON.stringify(facts).slice(0, 12000) }],
    }, Math.max(config.ollama.timeoutMs, 120000));
    const o = JSON.parse(out?.message?.content || '{}');
    const s = (x, n) => String(x || '').slice(0, n);
    if (!o.summary_ar && !o.summary_en) return null; // unusable answer → caller uses the plain summary
    return {
      summary_ar: s(o.summary_ar, 1500), summary_en: s(o.summary_en, 1500),
      risks: (Array.isArray(o.risks) ? o.risks : []).slice(0, 6).map((r) => ({ ar: s(r.ar, 300), en: s(r.en, 300), level: ['low', 'medium', 'high'].includes(r.level) ? r.level : 'low' })),
      tips: (Array.isArray(o.tips) ? o.tips : []).slice(0, 6).map((t) => ({ ar: s(t.ar, 300), en: s(t.en, 300) })),
      model: config.ollama.model,
    };
  } catch { return null; }
}

module.exports = { status, classify, combine, parseVerdict, insights, SYSTEM_PROMPT };
