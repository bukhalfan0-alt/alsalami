'use strict';
// Age groups with starting rules shaped by UAE rules and ratings (parents can change every rule):
//  • Federal Decree-Law No. 26 of 2025 on Child Digital Safety (in force 1 Jan 2026): a child is anyone
//    under 18; platforms may not collect personal data of under-13s; parents must not open accounts for
//    children below a platform's age requirement.
//  • Minimum age 15 for social media in the UAE (u.ae, Federal Decree-Law No. 106 of 2026 on children's
//    access to social media — verify against the official text).
//  • UAE age ratings for games: 3, 7, 12, 16, 18, 21 (Media Council). Per-app ages below are approximate
//    (store / platform ratings); parents should check a specific game when in doubt.
const apps = require('./apps');

// Approximate minimum age per app id (UAE rating where known, otherwise store/platform terms).
const MIN_AGE = {
  roblox: 7, minecraft: 7, fortnite: 12, pubg: 16, freefire: 12, cod: 18, supercell: 7, riot: 16, genshin: 12,
  gta: 18, amongus: 7, steam: 12, playstation: 3, xbox: 3, nintendo: 3,
  tiktok: 15, snapchat: 15, instagram: 15, facebook: 15, x: 15, reddit: 15, // UAE social-media minimum age 15
  youtube: 7, twitch: 15, kick: 18, netflix: 0,                            // YouTube blocked under 7 (use YouTube Kids); 7+ allowed in Restricted Mode at home
  discord: 13, whatsapp: 13, telegram: 13,                                 // platforms' own minimum (no data of under-13s)
  vpn: 18,                                                                 // VPNs bypass the home protection
};
const minAge = (id) => MIN_AGE[id] ?? 0;

const GROUPS = [
  { id: 'age_u7', min: 0, max: 6, ar: 'أقل من 7 سنوات', en: 'Under 7', bedtime: ['19:30', '06:30'], game_limit: 60 },
  { id: 'age_c7', min: 7, max: 12, ar: '7 – 12 سنة', en: '7–12', bedtime: ['20:30', '06:00'], game_limit: 90 },
  { id: 'age_t13', min: 13, max: 14, ar: '13 – 14 سنة', en: '13–14', bedtime: ['21:30', '06:00'], game_limit: 120 },
  { id: 'age_t15', min: 15, max: 17, ar: '15 – 17 سنة', en: '15–17', bedtime: ['23:00', '06:00'], game_limit: 180 },
  { id: 'age_adult', min: 18, max: 200, ar: 'بالغون (18+)', en: 'Adults (18+)', bedtime: null, game_limit: 0 },
];
const ids = GROUPS.map((g) => g.id);
const byId = (id) => GROUPS.find((g) => g.id === id) || null;
const forAge = (age) => (Number.isFinite(Number(age)) && age !== null ? GROUPS.find((g) => Number(age) >= g.min && Number(age) <= g.max) : null) || null;

/** Starting rule for a group: everything rated above the group's oldest age is blocked. */
function preset(id) {
  const g = byId(id);
  if (!g) return null;
  return {
    bedtime: g.bedtime ? { on: true, from: g.bedtime[0], to: g.bedtime[1] } : { on: false, from: '22:00', to: '06:00' },
    blocked: g.id === 'age_adult' ? [] : apps.APPS.filter((a) => minAge(a.id) > g.max).map((a) => a.id),
    game_limit: g.game_limit,
  };
}

function view() {
  return GROUPS.map((g) => ({ id: g.id, min: g.min, max: g.max === 200 ? null : g.max, ar: g.ar, en: g.en, preset: preset(g.id) }));
}

module.exports = { GROUPS, ids, byId, forAge, preset, view, MIN_AGE, minAge };
