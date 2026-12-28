'use strict';
// © 2025 محمد خلفان السلامي (Mohamed Khalfan Al Salami) — all rights reserved / جميع الحقوق محفوظة. Proprietary; see LICENSE.
// Rules-based risk engine (stage 1). Fast (<1 ms/message), deterministic, explainable,
// fully offline. A local LLM (stage 2, see ollama.js) can add a second opinion.
const { normalize, normalizeArabicLetters } = require('./normalize');
const L = require('./lexicon');

const LEAD = '(?<![\\p{L}\\p{N}])(?:و|ف)?';
const TRAIL = '(?![\\p{L}\\p{N}])';

const compiled = L.RULES.map((r) => ({
  ...r,
  regexes: r.re.map((src) => new RegExp(`${LEAD}(?:${normalizeArabicLetters(src)})${TRAIL}`, 'iu')),
}));
const compileList = (list) => list.map((src) => new RegExp(normalizeArabicLetters(src), 'iu'));
const GAMING = compileList(L.GAMING_CONTEXT);
const REALWORLD = compileList(L.REALWORLD_CONTEXT);
const CELEBRATION = compileList(L.CELEBRATION_CONTEXT);

const SEVERITY_ORDER = ['none', 'low', 'medium', 'high', 'critical'];
const BASE_THRESHOLDS = { low: 0.3, medium: 0.5, high: 0.7, critical: 0.85 };

function thresholdsFor({ sensitivity = 'balanced' } = {}) {
  const shift = sensitivity === 'high' ? -0.08 : sensitivity === 'low' ? 0.08 : 0;
  const t = {};
  for (const [k, v] of Object.entries(BASE_THRESHOLDS)) t[k] = Math.min(0.97, Math.max(0.1, v + shift));
  return t;
}
function severityOf(score, t = BASE_THRESHOLDS) {
  if (score >= t.critical) return 'critical';
  if (score >= t.high) return 'high';
  if (score >= t.medium) return 'medium';
  if (score >= t.low) return 'low';
  return 'none';
}
const noisyOr = (ws) => 1 - ws.reduce((acc, w) => acc * (1 - w), 1);

// Labels and repetition are bounded (each label 1-63 chars, at most 8 labels, TLD 2-24, path
// capped) so the pattern cannot backtrack quadratically on a long hyphen run — see ReDoS note.
const URL_RE = /\b((?:https?:\/\/)?(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}(?:\/[^\s]{0,500})?)/gi;
function extractDomains(text) {
  const out = new Set();
  const src = String(text).slice(0, 8000); // bound the work regardless of caller
  let n = 0;
  for (const m of src.matchAll(URL_RE)) {
    if (++n > 200) break; // cap candidates per message
    const host = m[1].replace(/^https?:\/\//i, '').split(/[/?#:]/)[0].toLowerCase();
    if (/\.(png|jpg|jpeg|gif|txt|exe|js)$/.test(host) && !m[1].includes('/')) continue;
    if (host.includes('.')) out.add(host);
  }
  return [...out];
}
const isOfficial = (host) => L.OFFICIAL_DOMAINS.some((d) => host === d || host.endsWith('.' + d));

/**
 * Analyse one message.
 * @param {string} text
 * @param {object} ctx  { age, sensitivity, direction: 'in'|'out'|undefined, domainCheck?: (host)=>category|null }
 */
function analyzeText(text, ctx = {}) {
  const { norm, deleet } = normalize(text);
  const matches = [];
  if (norm) {
    for (const r of compiled) {
      const subjects = r.lang === 'en' ? [norm, deleet] : r.lang === 'any' ? [norm, deleet] : [norm];
      if (r.regexes.some((re) => subjects.some((s) => re.test(s)))) matches.push(r);
    }
  }

  // URL / link analysis (phishing lookalikes, shorteners, blocklisted domains).
  // Extract from the RAW text as well as the normalised text: elongation-collapse in normalize()
  // ("xxxvideos.com" -> "xvideos.com") would otherwise change the host we check.
  const linkFindings = [];
  const hosts = new Set([...extractDomains(text), ...extractDomains(norm)]);
  for (const host of hosts) {
    if (isOfficial(host)) continue;
    if (L.URL_SHORTENERS.includes(host)) {
      linkFindings.push({ id: 'u_shortener', cat: 'scam', w: 0.3, d_ar: 'رابط مختصر يخفي وجهته', d_en: 'Shortened link hiding its destination' });
    } else if (L.BAIT_KEYWORDS.test(host)) {
      linkFindings.push({ id: 'u_phish', cat: 'scam', w: 0.72, d_ar: 'رابط مشبوه يقلّد ألعاباً أو عروضاً مجانية', d_en: 'Suspicious link imitating a game / free offer' });
    }
    const listed = ctx.domainCheck ? ctx.domainCheck(host) : null;
    if (listed) {
      const w = listed === 'adult' || listed === 'malware' || listed === 'phishing' ? 0.75 : 0.5;
      linkFindings.push({ id: 'u_blocklist', cat: listed === 'phishing' || listed === 'malware' ? 'scam' : 'harmful', w, d_ar: `رابط لموقع مصنّف ضاراً (${listed})`, d_en: `Link to a site listed as harmful (${listed})` });
    }
  }
  // Local learning: drop rules a family has repeatedly marked a false positive.
  const muted = ctx.mute instanceof Set ? ctx.mute : null;
  const all = [...matches, ...linkFindings].filter((m) => !muted || !muted.has(m.id));

  const gaming = GAMING.some((re) => re.test(norm));
  const realWorld = REALWORLD.some((re) => re.test(norm));
  const celebration = CELEBRATION.some((re) => re.test(norm));
  const youngChild = Number(ctx.age) > 0 && Number(ctx.age) <= 12;

  const perCat = {};
  for (const m of all) {
    let w = m.w;
    // Trash talk is normal in games: dampen violence words in a game context
    // unless the message also references the real world (home, school...).
    if (m.cat === 'threat' && m.id.startsWith('t_violence') && gaming && !realWorld) w *= 0.35;
    if (m.cat === 'threat' && m.id.startsWith('t_violence') && realWorld) w = Math.min(0.95, w + 0.25);
    if (m.cat === 'bullying' && m.id.startsWith('b_insult') && gaming && !realWorld) w *= 0.7;
    // "kick him from the server" is routine competitive game talk; dampen exclusion wording too
    // (milder) when it is clearly in-game and not about the real world.
    if (m.cat === 'bullying' && m.id.startsWith('b_exclude') && gaming && !realWorld) w *= 0.6;
    // A secrecy request wrapped in a surprise/birthday/gift for family is almost always innocent.
    if (m.cat === 'grooming' && m.stage === 'secrecy' && celebration) w *= 0.4;
    if ((m.cat === 'grooming' || m.cat === 'harassment') && youngChild) w = Math.min(0.97, w * 1.15);
    // Personal-info rules only matter when the CHILD sends the info.
    if (m.cat === 'privacy' && ctx.direction === 'in') continue;
    (perCat[m.cat] ||= []).push(w);
  }
  const categories = {};
  for (const [cat, ws] of Object.entries(perCat)) categories[cat] = +noisyOr(ws).toFixed(3);
  // Grooming escalation inside a single message: several distinct stages at once
  const stages = [...new Set(matches.filter((m) => m.stage && (!muted || !muted.has(m.id))).map((m) => m.stage))];
  if (stages.length >= 2 && categories.grooming !== undefined) {
    categories.grooming = +Math.min(0.97, categories.grooming + 0.08 * (stages.length - 1)).toFixed(3);
  }
  let top = null; let score = 0;
  for (const [cat, s] of Object.entries(categories)) if (s > score) { score = s; top = cat; }

  const t = thresholdsFor(ctx);
  return {
    score: +score.toFixed(3),
    severity: severityOf(score, t),
    category: top,
    categories,
    stages,
    context: { gaming, realWorld },
    matches: all.map((m) => ({ id: m.id, cat: m.cat, stage: m.stage || null, d_ar: m.d_ar, d_en: m.d_en })),
  };
}

/**
 * Conversation-level grooming detection: several distinct grooming stages from the
 * SAME sender over time (trust → info → isolation → secrecy → photos → meeting)
 * is a much stronger signal than any single message.
 * @param {string[]} stageList distinct stages seen from one sender within the window
 */
function groomingEscalation(stageList) {
  const s = new Set(stageList);
  const n = s.size;
  if (n < 3) return null;
  let score = 0.55 + 0.1 * (n - 2);
  if ((s.has('meet') || s.has('photo') || s.has('sexual')) && s.has('secrecy')) score += 0.1;
  score = Math.min(0.97, score);
  return { score: +score.toFixed(3), stages: [...s] };
}

/** Stateless analysis of a whole conversation (used by the "Analyse" tool and tests). */
function analyzeConversation(messages, ctx = {}) {
  const perMessage = [];
  const stagesBySender = {};
  for (const m of messages) {
    const r = analyzeText(m.text, { ...ctx, direction: m.direction });
    perMessage.push({ ...m, result: r });
    if (m.direction !== 'out' && r.stages.length) {
      const k = m.sender || 'unknown';
      (stagesBySender[k] ||= new Set());
      r.stages.forEach((s) => stagesBySender[k].add(s));
    }
  }
  let best = perMessage.reduce((acc, p) => (p.result.score > acc.score ? { score: p.result.score, category: p.result.category } : acc), { score: 0, category: null });
  const escalations = [];
  for (const [sender, set] of Object.entries(stagesBySender)) {
    const e = groomingEscalation([...set]);
    if (e) {
      escalations.push({ sender, ...e });
      if (e.score > best.score) best = { score: e.score, category: 'grooming' };
    }
  }
  const t = thresholdsFor(ctx);
  return { score: best.score, category: best.category, severity: severityOf(best.score, t), escalations, messages: perMessage };
}

module.exports = { analyzeText, analyzeConversation, groomingEscalation, severityOf, thresholdsFor, extractDomains, SEVERITY_ORDER, CATEGORIES: L.CATEGORIES, STAGES: L.STAGES };
