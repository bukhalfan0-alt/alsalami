'use strict';
// Games and apps recognised on the home network by their domain names (DNS only — no content).
// Used for: time spent per app (approximate), per-child blocking, daily game limits.
// type: game | social | video | chat | vpn
const APPS = [
  // ── games ──
  { id: 'roblox', type: 'game', ar: 'روبلوكس', en: 'Roblox', d: ['roblox.com', 'rbxcdn.com', 'roblox.cn', 'rbx.com', 'robloxlabs.com'] },
  { id: 'minecraft', type: 'game', ar: 'ماينكرافت', en: 'Minecraft', d: ['minecraft.net', 'mojang.com', 'minecraftservices.com', 'minecraft-services.net', 'playfabapi.com', 'mcpe.net'] },
  { id: 'fortnite', type: 'game', ar: 'فورتنايت', en: 'Fortnite', d: ['fortnite.com', 'epicgames.com', 'epicgames.dev', 'epicgames.net', 'unrealengine.com'] },
  { id: 'pubg', type: 'game', ar: 'ببجي', en: 'PUBG', d: ['pubgmobile.com', 'pubg.com', 'igamecj.com', 'proximabeta.com', 'gpubgm.com', 'tencentgames.com', 'levelinfinite.com'] },
  { id: 'freefire', type: 'game', ar: 'فري فاير', en: 'Free Fire', d: ['freefiremobile.com', 'ff.garena.com', 'garena.com', 'freefire.garena.com'] },
  { id: 'cod', type: 'game', ar: 'كول أوف ديوتي', en: 'Call of Duty', d: ['callofduty.com', 'activision.com', 'demonware.net', 'battle.net', 'blizzard.com'] },
  { id: 'supercell', type: 'game', ar: 'كلاش / براول ستارز', en: 'Clash / Brawl Stars', d: ['supercell.com', 'supercell.net', 'clashroyaleapp.com', 'clashofclans.com', 'brawlstarsgame.com'] },
  { id: 'riot', type: 'game', ar: 'فالورانت / ليغ', en: 'Valorant / LoL', d: ['riotgames.com', 'leagueoflegends.com', 'playvalorant.com', 'riotcdn.net'] },
  { id: 'genshin', type: 'game', ar: 'جينشن', en: 'Genshin / HoYoverse', d: ['hoyoverse.com', 'mihoyo.com', 'genshinimpact.com', 'hoyolab.com'] },
  { id: 'gta', type: 'game', ar: 'جي تي أي', en: 'GTA / Rockstar', d: ['rockstargames.com', 'take2games.com'] },
  { id: 'amongus', type: 'game', ar: 'أمونغ أس', en: 'Among Us', d: ['innersloth.com', 'among.us'] },
  { id: 'steam', type: 'game', ar: 'ستيم', en: 'Steam', d: ['steampowered.com', 'steamcommunity.com', 'steamserver.net', 'steamcontent.com', 'steamstatic.com'] },
  { id: 'playstation', type: 'game', ar: 'بلايستيشن', en: 'PlayStation', d: ['playstation.net', 'playstation.com', 'sonyentertainmentnetwork.com', 'np.community.playstation.net'] },
  { id: 'xbox', type: 'game', ar: 'إكس بوكس', en: 'Xbox', d: ['xboxlive.com', 'xbox.com', 'gamepass.com'] },
  { id: 'nintendo', type: 'game', ar: 'نينتندو', en: 'Nintendo', d: ['nintendo.net', 'nintendo.com', 'nintendo-europe.com'] },
  // ── social / video / chat ──
  { id: 'tiktok', type: 'social', ar: 'تيك توك', en: 'TikTok', d: ['tiktok.com', 'tiktokv.com', 'tiktokcdn.com', 'tiktokcdn-us.com', 'byteoversea.com', 'ibytedtos.com', 'musical.ly', 'tiktokv.us'] },
  { id: 'snapchat', type: 'social', ar: 'سناب شات', en: 'Snapchat', d: ['snapchat.com', 'sc-cdn.net', 'snap-dev.net', 'snapkit.com', 'sc-static.net', 'feelinsonice-hrd.appspot.com'] },
  { id: 'instagram', type: 'social', ar: 'إنستغرام', en: 'Instagram', d: ['instagram.com', 'cdninstagram.com'] },
  { id: 'facebook', type: 'social', ar: 'فيسبوك', en: 'Facebook', d: ['facebook.com', 'fbcdn.net', 'facebook.net', 'fb.com', 'messenger.com'] },
  { id: 'x', type: 'social', ar: 'إكس (تويتر)', en: 'X (Twitter)', d: ['twitter.com', 'x.com', 'twimg.com', 't.co'] },
  { id: 'reddit', type: 'social', ar: 'ريديت', en: 'Reddit', d: ['reddit.com', 'redd.it', 'redditmedia.com', 'redditstatic.com'] },
  { id: 'youtube', type: 'video', ar: 'يوتيوب', en: 'YouTube', d: ['youtube.com', 'googlevideo.com', 'ytimg.com', 'youtu.be', 'youtubei.googleapis.com', 'youtube-nocookie.com'] },
  { id: 'twitch', type: 'video', ar: 'تويتش', en: 'Twitch', d: ['twitch.tv', 'ttvnw.net', 'jtvnw.net'] },
  { id: 'kick', type: 'video', ar: 'كيك', en: 'Kick', d: ['kick.com'] },
  { id: 'netflix', type: 'video', ar: 'نتفليكس', en: 'Netflix', d: ['netflix.com', 'nflxvideo.net', 'nflximg.net', 'nflxext.com', 'nflxso.net'] },
  { id: 'discord', type: 'chat', ar: 'ديسكورد', en: 'Discord', d: ['discord.com', 'discord.gg', 'discordapp.com', 'discordapp.net', 'discord.media'] },
  { id: 'whatsapp', type: 'chat', ar: 'واتساب', en: 'WhatsApp', d: ['whatsapp.com', 'whatsapp.net', 'wa.me'] },
  { id: 'telegram', type: 'chat', ar: 'تيليجرام', en: 'Telegram', d: ['telegram.org', 't.me', 'telegram.me', 'telesco.pe'] },
  // ── VPN / proxy apps (used to get around family protection; VPN use is regulated in the UAE) ──
  { id: 'vpn', type: 'vpn', ar: 'تطبيقات VPN والبروكسي', en: 'VPN / proxy apps', d: ['nordvpn.com', 'expressvpn.com', 'protonvpn.com', 'protonvpn.ch', 'hola.org', 'psiphon.ca', 'psiphon3.com', 'windscribe.com', 'tunnelbear.com', 'hotspotshield.com', 'urban-vpn.com', 'hide.me', 'surfshark.com', 'cyberghostvpn.com', 'privateinternetaccess.com', 'ipvanish.com', 'vpnbook.com', 'betternet.co', 'zenmate.com', 'hidemyass.com', 'vpnunlimitedapp.com', 'thunder-vpn.com', 'turbovpn.com', 'snap-vpn.com', 'browsec.com', 'croxyproxy.com', 'hide.mn', 'kproxy.com', 'proxysite.com'] },
];

const BY_DOMAIN = new Map();
for (const a of APPS) for (const d of a.d) BY_DOMAIN.set(d, a);

/** App for a domain name (matches the domain or any parent domain), or null. */
function appOf(domain) {
  let d = String(domain || '').toLowerCase().replace(/\.$/, '');
  while (d && d.includes('.')) {
    const a = BY_DOMAIN.get(d);
    if (a) return a;
    d = d.slice(d.indexOf('.') + 1);
  }
  return null;
}

const byId = (id) => APPS.find((a) => a.id === id) || null;
const view = () => APPS.map(({ id, type, ar, en }) => ({ id, type, ar, en }));

module.exports = { APPS, appOf, byId, view };
