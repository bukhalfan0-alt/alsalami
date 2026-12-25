'use strict';
// Domain blocklist with categories. File format (config/blocklist.txt):
//   [category]            section header, applies to following lines
//   example.com           domain (blocks the domain and all sub-domains)
//   0.0.0.0 example.com   hosts-file lines are accepted too (so public lists can be imported)
const fs = require('node:fs');

const CATEGORY_LABELS = {
  adult: { ar: 'محتوى للبالغين', en: 'Adult content' },
  bedtime: { ar: 'وقت النوم (الإنترنت متوقف)', en: 'Bedtime (internet paused)' },
  paused: { ar: 'الإنترنت موقوف مؤقتاً من ولي الأمر', en: 'Internet paused by parent' },
  ads: { ar: 'إعلانات ومتتبعات', en: 'Ads and trackers' }, study: { ar: 'وقت المذاكرة (أيام الدراسة)', en: 'Study time (school days)' }, prayer: { ar: 'وقت الصلاة — الألعاب ترجع بعد دقائق', en: 'Prayer time — games back in a few minutes' }, focus: { ar: 'وقت الدراسة (الألعاب والتواصل والفيديو متوقفة)', en: 'Study time (games, social and video paused)' },
  app_blocked: { ar: 'تطبيق محظور من ولي الأمر', en: 'App blocked by parent' },
  time_limit: { ar: 'انتهى وقت الألعاب اليوم', en: 'Daily game time used up' },
  bypass: { ar: 'محاولة تجاوز الحماية (DNS مشفّر / Private Relay)', en: 'Filter bypass (encrypted DNS / Private Relay)' },
  gambling: { ar: 'قمار', en: 'Gambling' },
  phishing: { ar: 'تصيّد واحتيال', en: 'Phishing / scam' },
  malware: { ar: 'برمجيات خبيثة', en: 'Malware' },
  anonchat: { ar: 'دردشة مجهولة مع غرباء', en: 'Anonymous stranger chat' },
  drugs: { ar: 'مخدرات', en: 'Drugs' },
  extremism: { ar: 'تطرف', en: 'Extremism' },
  selfharm: { ar: 'إيذاء النفس', en: 'Self-harm' },
  custom: { ar: 'حظر من ولي الأمر', en: 'Blocked by parent' },
};
const ALERT_CATEGORIES = new Set(['adult', 'phishing', 'malware', 'drugs', 'extremism', 'selfharm', 'anonchat']);

class Blocklist {
  constructor() { this.map = new Map(); this.source = null; this.layers = new Map(); }

  /** A named list kept apart from the main one (daily feeds); null removes it. */
  setLayer(name, set, cat) { if (!set || !set.size) this.layers.delete(name); else this.layers.set(name, { set, cat }); }

  loadFile(file) {
    this.source = file;
    if (!fs.existsSync(file)) return 0;
    return this.loadText(fs.readFileSync(file, 'utf8'));
  }

  loadText(text, defaultCategory = 'custom') {
    let cat = defaultCategory; let n = 0;
    for (let line of text.split(/\r?\n/)) {
      line = line.replace(/#.*/, '').trim();
      if (!line) continue;
      const sec = line.match(/^\[([a-z_-]+)\]$/i);
      if (sec) { cat = sec[1].toLowerCase(); continue; }
      const parts = line.split(/\s+/);
      const domain = (parts.length > 1 && /^(0\.0\.0\.0|127\.0\.0\.1|::1?|::)$/.test(parts[0]) ? parts[1] : parts[0]).toLowerCase().replace(/\.$/, '');
      if (!/^[a-z0-9.-]+\.[a-z0-9-]+$/.test(domain) || domain === 'localhost') continue;
      this.map.set(domain, cat); n++;
    }
    return n;
  }

  /** Returns the category if the domain or any parent domain is listed. */
  lookup(domain) {
    let d = String(domain || '').toLowerCase().replace(/\.$/, '');
    while (d && d.includes('.')) {
      const c = this.map.get(d);
      if (c) return c;
      for (const l of this.layers.values()) if (l.set.has(d)) return l.cat;
      d = d.slice(d.indexOf('.') + 1);
    }
    return null;
  }

  get size() { let n = this.map.size; for (const l of this.layers.values()) n += l.set.size; return n; }
}

/** Resolves allow/block for a family: parent rules beat the global list. */
function decide(blocklist, familyRules, domain) {
  const d = String(domain).toLowerCase().replace(/\.$/, '');
  if (familyRules) {
    let x = d;
    while (x && x.includes('.')) {
      const r = familyRules.get(x);
      if (r === 'allow') return { blocked: false, category: null, reason: 'allow' };
      if (r === 'block') return { blocked: true, category: 'custom', reason: 'family' };
      x = x.slice(x.indexOf('.') + 1);
    }
  }
  const cat = blocklist.lookup(d);
  return cat ? { blocked: true, category: cat, reason: 'list' } : { blocked: false, category: null, reason: null };
}

module.exports = { Blocklist, decide, CATEGORY_LABELS, ALERT_CATEGORIES };
