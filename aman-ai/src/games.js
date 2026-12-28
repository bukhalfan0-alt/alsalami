'use strict';
// Games-protection knowledge base + aggregation (idea: "develop games protection").
// For each game AMAN recognises on the network, we keep an HONEST safety profile:
//   - who the child can talk to, and whether that chat can be seen at all (in-game chat
//     is almost always encrypted and inside the vendor's servers, so AMAN CANNOT read it —
//     we say so plainly and point to the vendor's own family-safety controls instead);
//   - spending risk (loot boxes / in-app purchases);
//   - a rough minimum age;
//   - the official parental-control page for that game.
// No content is read here — this is metadata joined with DNS-derived usage and alerts.
const apps = require('./apps');
const db = require('./db');
const controls = require('./controls');

// chat_visibility: 'none' (no open chat) | 'vendor' (chat exists but only the vendor can see it —
//   AMAN cannot) | 'companion' (often played with Discord/companion apps AMAN may cover).
// strangers: how easily a child meets strangers (low|medium|high). spend: low|medium|high.
const INFO = {
  roblox: { age: 9, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'محادثة نصية مع غرباء، وشراء داخل اللعبة (Robux)، وألعاب فرعية غير خاضعة للرقابة.', risk_en: 'Text chat with strangers, in-game spending (Robux), unmoderated user games.',
    family: 'https://parents.roblox.com' },
  minecraft: { age: 7, strangers: 'medium', spend: 'medium', chat: 'vendor',
    risk_ar: 'سيرفرات عامة فيها غرباء ومحادثة نصية؛ السيرفرات الخاصة أأمن.', risk_en: 'Public servers with strangers and text chat; private servers are safer.',
    family: 'https://www.minecraft.net/en-us/article/minecraft-parent-guide' },
  fortnite: { age: 12, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'دردشة صوتية ونصية مع غرباء، ومشتريات (V-Bucks).', risk_en: 'Voice and text chat with strangers, purchases (V-Bucks).',
    family: 'https://www.epicgames.com/site/en-US/parental-controls' },
  pubg: { age: 16, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'دردشة صوتية مع غرباء وعنف؛ مشتريات داخل اللعبة.', risk_en: 'Voice chat with strangers, violence; in-game purchases.',
    family: 'https://www.pubgmobile.com' },
  freefire: { age: 12, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'دردشة مع غرباء ومشتريات (جواهر).', risk_en: 'Chat with strangers and purchases (diamonds).',
    family: 'https://www.garena.com' },
  cod: { age: 17, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'دردشة صوتية مفتوحة مع غرباء، عنف شديد، ومشتريات.', risk_en: 'Open voice chat with strangers, strong violence, purchases.',
    family: 'https://www.activision.com/support' },
  supercell: { age: 10, strangers: 'medium', spend: 'high', chat: 'vendor',
    risk_ar: 'محادثة في العشيرة مع غرباء، ومشتريات متكررة.', risk_en: 'Clan chat with strangers, frequent purchases.',
    family: 'https://supercell.com/en/safe-and-fair-play/' },
  riot: { age: 13, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'دردشة صوتية ونصية مع غرباء، ولغة حادة.', risk_en: 'Voice and text chat with strangers, harsh language.',
    family: 'https://parents.riotgames.com' },
  genshin: { age: 12, strangers: 'medium', spend: 'high', chat: 'vendor',
    risk_ar: 'دردشة مع غرباء، ونظام سحب (gacha) يشجّع الإنفاق.', risk_en: 'Chat with strangers, gacha pulls that encourage spending.',
    family: 'https://genshin.hoyoverse.com' },
  gta: { age: 18, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'محتوى للبالغين وعنف؛ دردشة صوتية مع غرباء في الأونلاين.', risk_en: 'Adult content and violence; online voice chat with strangers.',
    family: 'https://www.rockstargames.com/support' },
  amongus: { age: 9, strangers: 'high', spend: 'low', chat: 'vendor',
    risk_ar: 'دردشة نصية مع غرباء في الغرف العامة.', risk_en: 'Text chat with strangers in public lobbies.',
    family: 'https://www.innersloth.com' },
  steam: { age: 13, strangers: 'high', spend: 'high', chat: 'companion',
    risk_ar: 'متجر وألعاب متنوعة الأعمار، ودردشة وأصدقاء غرباء.', risk_en: 'Store with mixed-age games, chat and stranger friends.',
    family: 'https://store.steampowered.com/parental' },
  playstation: { age: 12, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'دردشة صوتية/نصية مع غرباء ومشتريات؛ تتوفر ضوابط عائلية قوية.', risk_en: 'Voice/text chat with strangers and purchases; strong family controls available.',
    family: 'https://www.playstation.com/en-ae/parental-controls/' },
  xbox: { age: 12, strangers: 'high', spend: 'high', chat: 'vendor',
    risk_ar: 'دردشة مع غرباء ومشتريات؛ تطبيق Xbox Family Settings متوفر.', risk_en: 'Chat with strangers and purchases; Xbox Family Settings app available.',
    family: 'https://www.xbox.com/en-US/apps/family-settings-app' },
  nintendo: { age: 7, strangers: 'medium', spend: 'medium', chat: 'companion',
    risk_ar: 'بعض الألعاب فيها غرباء؛ تطبيق رقابة أبوية متوفر.', risk_en: 'Some games have strangers; a parental-controls app is available.',
    family: 'https://www.nintendo.com/switch/parental-controls/' },
};

const DEFAULT = { age: 12, strangers: 'medium', spend: 'medium', chat: 'vendor',
  risk_ar: 'قد تحتوي على محادثة مع غرباء ومشتريات داخل اللعبة.', risk_en: 'May include chat with strangers and in-game purchases.', family: null };

function infoFor(id) { return INFO[id] || DEFAULT; }

// The honest line on whether AMAN can see a game's chat.
function chatCoverage(info) {
  if (info.chat === 'none') return { readable: false, ar: 'لا توجد محادثة مفتوحة.', en: 'No open chat.' };
  if (info.chat === 'companion') return { readable: 'partial', ar: 'الدردشة داخل اللعبة لا تُقرأ، لكن إن استُخدم ديسكورد يغطّيه أمان بعد ربطه.', en: 'In-game chat is not readable, but Discord (if used) is covered once linked.' };
  return { readable: false, ar: 'الدردشة داخل اللعبة مشفّرة وداخل خوادم الشركة — لا يستطيع أمان قراءتها. استخدم الضوابط الرسمية للعبة.', en: "In-game chat is encrypted inside the vendor's servers — AMAN cannot read it. Use the game's official controls." };
}

const riskScore = (info) => {
  const w = { low: 0, medium: 1, high: 2 };
  return (w[info.strangers] || 0) + (w[info.spend] || 0); // 0..4
};
const riskLevel = (info) => { const s = riskScore(info); return s >= 3 ? 'high' : s >= 1 ? 'medium' : 'low'; };

// Build the games overview for the whole family (optionally one child).
function overview(familyId, childId = null) {
  controls.tick();
  const u = controls.usage(7);
  const gameApps = new Set(apps.APPS.filter((a) => a.type === 'game').map((a) => a.id));
  // minutes per game id (today), filtered by child if asked
  const mins = new Map();
  for (const d of u.devices) {
    if (childId != null && d.child_id !== childId) continue;
    for (const [app, m] of Object.entries(d.apps_today || {})) {
      if (gameApps.has(app)) mins.set(app, (mins.get(app) || 0) + m);
    }
  }
  // game-related alerts in the last 30 days, by platform
  const since = Date.now() - 30 * 86400000;
  const alertRows = db.all(
    "SELECT platform, COUNT(*) n FROM alerts WHERE family_id = ? AND created_at > ? AND platform IS NOT NULL GROUP BY platform",
    familyId, since);
  const alertByApp = new Map(alertRows.map((r) => [r.platform, r.n]));

  const games = apps.APPS.filter((a) => a.type === 'game').map((a) => {
    const info = infoFor(a.id);
    const cov = chatCoverage(info);
    return {
      id: a.id, ar: a.ar, en: a.en,
      minutes_today: mins.get(a.id) || 0,
      seen: mins.has(a.id),
      age: info.age, strangers: info.strangers, spend: info.spend,
      risk: riskLevel(info), risk_note: { ar: info.risk_ar, en: info.risk_en },
      chat_readable: cov.readable, chat_note: { ar: cov.ar, en: cov.en },
      family_link: info.family,
      alerts: alertByApp.get(a.id) || 0,
    };
  });
  // show played first, then by risk, then by name
  const rank = { high: 0, medium: 1, low: 2 };
  games.sort((x, y) => (y.seen - x.seen) || (y.minutes_today - x.minutes_today) || (rank[x.risk] - rank[y.risk]) || x.en.localeCompare(y.en));

  const played = games.filter((g) => g.seen);
  return {
    generated_at: Date.now(),
    summary: {
      played_today: played.length,
      minutes_today: played.reduce((s, g) => s + g.minutes_today, 0),
      high_risk_played: played.filter((g) => g.risk === 'high').length,
      alerts_30d: games.reduce((s, g) => s + g.alerts, 0),
    },
    note: {
      ar: 'المحادثات الصوتية والنصية داخل الألعاب مشفّرة ولا يستطيع أمان قراءتها. ما يظهر هنا: الوقت، ومستوى الخطر، وأي تنبيهات من أماكن يمكن تحليلها قانونياً (مثل ديسكورد والمتصفح).',
      en: 'In-game voice/text chat is encrypted and AMAN cannot read it. Shown here: time, risk level, and any alerts from places that can be analysed lawfully (e.g. Discord, the browser).',
    },
    games,
  };
}

module.exports = { INFO, infoFor, chatCoverage, riskLevel, overview };
