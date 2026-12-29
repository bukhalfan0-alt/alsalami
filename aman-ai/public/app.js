'use strict';
// © 2025 محمد خلفان السلامي (Mohamed Khalfan Al Salami) — all rights reserved / جميع الحقوق محفوظة. Proprietary; see LICENSE.
/* global I18N, ADVICE, SAMPLES, AmanIcon */
(() => {
  // ─── state & utils ────────────────────────────────────────────
  const S = { me: null, family: null, meta: null, lang: localStorage.getItem('aman_lang') || 'ar', es: null, live: false, children: [] };
  const $ = (sel, root = document) => root.querySelector(sel);
  const t = (k) => (I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || k;
  const L = (obj) => (obj ? obj[S.lang] || obj.en || obj.ar || '' : '');

  /** Allow only safe URL schemes in href/src; block javascript:, vbscript:, non-image data:, etc. */
  function safeUrl(v) {
    const s = String(v).trim().replace(/[\u0000-\u001f\u007f]/g, '').toLowerCase();
    if (/^(https?:|tel:|mailto:|geo:|blob:|data:image\/)/.test(s)) return true; // explicit safe schemes
    if (/^[a-z][a-z0-9+.-]*:/.test(s)) return false; // any other explicit scheme → reject
    return true; // no scheme → relative path / fragment, safe
  }
  /** Safe DOM builder: never uses innerHTML for data. */
  function el(tag, attrs, ...kids) {
    const ns = ['svg', 'rect', 'text', 'g', 'line', 'title', 'path', 'circle'].includes(tag) ? 'http://www.w3.org/2000/svg' : null;
    const e = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.setAttribute('class', v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'value' && !ns) e.value = v;
      else if (k === 'checked' && !ns) e.checked = !!v;
      else if (k === 'style') { for (const decl of String(v).split(';')) { const i = decl.indexOf(':'); if (i > 0) e.style.setProperty(decl.slice(0, i).trim(), decl.slice(i + 1).trim()); } } // CSSOM: allowed by the strict CSP
      else if ((k === 'href' || k === 'src' || k === 'xlink:href') && !safeUrl(v)) continue; // never emit javascript:/data: etc. — defence in depth beyond CSP
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return e;
  }

  // native replaceChildren()/append() stringify null/undefined/false into "null"/"false" text
  // nodes; el() filters them, these calls must filter too. Spread K(...) into such a call.
  const K = (...kids) => kids.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);

  // '' when served at /, '/aman' when served at /aman/ (Tailscale Serve / reverse proxy)
  const BASE = location.pathname.replace(/\/[^/]*$/, '');

  // ─── theme: auto (follows the device) / light / dark ───
  const theme = () => localStorage.getItem('aman_theme') || 'auto';
  // ─── colour skin: UAE-inspired palettes ───
  const SKINS = ['blue', 'green', 'flag', 'desert', 'mosque', 'burj'];
  const skin = () => { const s = localStorage.getItem('aman_skin') || 'blue'; return SKINS.includes(s) ? s : 'blue'; };
  const applyTheme = () => {
    document.documentElement.dataset.theme = theme();
    const s = skin();
    if (s === 'blue') delete document.documentElement.dataset.skin; else document.documentElement.dataset.skin = s;
  };
  applyTheme();
  function setSkin(s) { localStorage.setItem('aman_skin', SKINS.includes(s) ? s : 'blue'); applyTheme(); render(); }
  function cycleTheme() { const n = { auto: 'light', light: 'dark', dark: 'auto' }[theme()]; localStorage.setItem('aman_theme', n); applyTheme(); render(); }

  // ─── sound alerts: a different tone per danger level, made in the browser (no sound files) ───
  const Sound = {
    ctx: null,
    on: () => localStorage.getItem('aman_sound') !== 'off',
    vol: () => Number(localStorage.getItem('aman_vol') ?? '0.7'),
    quietOn: () => localStorage.getItem('aman_quiet') === 'on',
    inQuiet() { const h = new Date().getHours(); return this.quietOn() && (h >= 22 || h < 6); },
    unlock() { try { this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume(); } catch { /* no audio */ } },
    tone(at, f1, f2, dur, type = 'sine', gain = 1) {
      const c = this.ctx; const o = c.createOscillator(); const g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f1, at); if (f2 !== f1) o.frequency.linearRampToValueAtTime(f2, at + dur);
      const v = Math.max(0.0001, 0.35 * this.vol() * gain);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g); g.connect(c.destination); o.start(at); o.stop(at + dur + 0.02);
    },
    // critical: rising siren · high: two-tone alarm · medium: chime · low/info: soft ding · ok: rising notes
    PATTERNS: {
      critical: (s, t0) => { for (let i = 0; i < 3; i++) { s.tone(t0 + i * 0.5, 620, 1250, 0.42, 'triangle', 1); s.tone(t0 + i * 0.5, 310, 625, 0.42, 'sine', 0.5); } },
      sos: (s, t0) => { for (let i = 0; i < 5; i++) s.tone(t0 + i * 0.5, 700, 1400, 0.45, 'square', 0.45); },
      high: (s, t0) => { [0, 0.28, 0.56, 0.84].forEach((d, i) => s.tone(t0 + d, i % 2 ? 660 : 880, i % 2 ? 660 : 880, 0.24, 'triangle', 0.9)); },
      medium: (s, t0) => { s.tone(t0, 660, 660, 0.35, 'sine', 0.8); s.tone(t0 + 0.18, 880, 880, 0.5, 'sine', 0.7); },
      low: (s, t0) => { s.tone(t0, 1046, 1046, 0.6, 'sine', 0.6); },
      ok: (s, t0) => { s.tone(t0, 523, 523, 0.18, 'sine', 0.6); s.tone(t0 + 0.14, 784, 784, 0.32, 'sine', 0.6); },
    },
    play(kind, force = false) {
      if (!force && (!this.on() || (kind !== 'critical' && kind !== 'sos' && this.inQuiet()))) return;
      this.unlock(); if (!this.ctx) return;
      const p = this.PATTERNS[kind] || this.PATTERNS.low;
      p(this, this.ctx.currentTime + 0.03);
    },
  };
  ['pointerdown', 'keydown'].forEach((e) => document.addEventListener(e, () => Sound.unlock(), { once: true }));

  async function api(method, path, body, opts = {}) {
    const headers = { 'X-Aman': '1' };
    let payload;
    if (body instanceof Blob || body instanceof ArrayBuffer) { headers['Content-Type'] = opts.type || 'application/octet-stream'; payload = body; }
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(BASE + path, { method, headers, body: payload, credentials: 'same-origin' });
    const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
    if (!res.ok) {
      const err = new Error((data && data.error) || 'error'); err.status = res.status; err.code = data && data.error;
      if (res.status === 401 && path !== '/api/me' && !path.startsWith('/api/login')) { S.me = null; go('#/login'); }
      throw err;
    }
    return data;
  }
  const errMsg = (e) => t('err_' + e.code) !== 'err_' + e.code ? t('err_' + e.code) : `${t('error')} (${e.code || e.message})`;

  function toast(msg, kind = 'info') {
    const box = $('#toasts');
    const n = el('div', { class: `toast toast-${kind}`, role: 'status' }, msg);
    box.append(n);
    setTimeout(() => n.classList.add('show'), 10);
    setTimeout(() => { n.classList.remove('show'); setTimeout(() => n.remove(), 300); }, kind === 'critical' ? 9000 : 4000);
  }

  const fmtTime = (ts) => new Date(ts).toLocaleString(S.lang === 'ar' ? 'ar-AE' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dubai' });
  function ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return t('just_now');
    if (s < 3600) return Math.floor(s / 60) + t('min_ago');
    if (s < 86400) return Math.floor(s / 3600) + t('hour_ago');
    return Math.floor(s / 86400) + t('day_ago');
  }
  const ic = (name, size = 18, cls) => AmanIcon(name, { size, class: cls });
  const SEV_ICON = { none: 'check', low: 'info', medium: 'alert', high: 'shieldAlert', critical: 'octagon' };
  const sevBadge = (s) => el('span', { class: `badge sev-${s}` }, ic(SEV_ICON[s] || 'info', 14), t('sev_' + s));
  const catLabel = (c) => { const x = (S.meta?.categories || {})[c]; return x ? L(x) : c; };
  const catTag = (c) => el('span', { class: `cat cat-${c}` }, el('span', { class: 'cat-ic' }, ic(AmanIcon.CATEGORY[c] || 'shield', 19)), catLabel(c));
  const PLATFORM_ICON = { roblox: 'gamepad', minecraft: 'gamepad', fortnite: 'gamepad', pubg: 'gamepad', discord: 'message', browser: 'globe', windows: 'windows', android: 'android', ios: 'phone' };
  const field = (label, input, hint) => el('label', { class: 'field' }, el('span', { class: 'field-label' }, label), input, hint ? el('small', { class: 'hint' }, hint) : null);
  const card = (title, ...body) => el('section', { class: 'card' }, title ? el('h2', { class: 'card-title' }, title) : null, ...body);
  const icard = (icon, title, ...body) => el('section', { class: 'card' }, el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic(icon, 18)), title), ...body);
  const btn = (label, onclick, cls = 'btn', icon) => el('button', { class: cls, type: 'button', onclick }, icon ? ic(icon, 16) : null, label);
  const childName = (id) => S.children.find((c) => c.id === id)?.name || '—';

  // ─── routing ─────────────────────────────────────────────────
  const PARENT_NAV = [
    ['dashboard', 'radar'], ['alerts', 'bell'], ['sites', 'globe'], ['children', 'users'], ['analyze', 'scan'], ['network', 'wifi'], ['map', 'home'], ['time', 'clock'], ['games', 'gamepad'], ['devices', 'devices'], ['reports', 'chart'], ['charter', 'handshake'], ['pitch', 'file'], ['present', 'radar'], ['integrations', 'plug'], ['download', 'download'], ['settings', 'sliders'],
  ];
  function go(hash) { if (location.hash !== hash) location.hash = hash; else render(); }
  window.addEventListener('hashchange', () => { if (liveStop) liveStop(); }); // leaving the page always turns the microphone off
  window.addEventListener('hashchange', render);

  const LANGS = ['ar', 'en', 'ur', 'hi'];
  const RTL_LANGS = ['ar', 'ur'];
  const LANG_SHORT = { ar: 'ع', en: 'EN', ur: 'اردو', hi: 'हि' };
  function applyLang() {
    if (!LANGS.includes(S.lang)) S.lang = 'ar';
    document.documentElement.lang = S.lang;
    document.documentElement.dir = RTL_LANGS.includes(S.lang) ? 'rtl' : 'ltr';
    document.title = t('app_full');
  }
  function nextLang() { return LANGS[(LANGS.indexOf(S.lang) + 1) % LANGS.length]; }
  async function switchLang() {
    S.lang = nextLang();
    localStorage.setItem('aman_lang', S.lang);
    applyLang();
    if (S.me) api('PATCH', '/api/me', { lang: S.lang }).catch(() => {});
    render();
  }

  const PHONE_NAV = ['dashboard', 'alerts', 'map', 'time'];
  function shell(active, content) {
    const app = $('#app'); app.replaceChildren();
    if (!S.me || S.me.role !== 'parent') { app.append(content); return; }
    const nav = el('nav', { class: 'sidenav', 'aria-label': 'main' },
      el('div', { class: 'brand' }, el('img', { src: BASE + '/icon.svg', alt: '', width: 38, height: 38 }), el('div', {}, el('strong', {}, t('app')), el('small', {}, 'AMAN AI · ' + t('protection_center')))),
      el('div', { class: 'nav-list' }, PARENT_NAV.map(([k, icon]) => el('a', { href: '#/' + k, class: 'nav-item' + (active === k ? ' active' : '') + (PHONE_NAV.includes(k) ? '' : ' nav-extra'), 'aria-current': active === k ? 'page' : null }, el('span', { class: 'nav-ic' }, ic(icon, 20)), el('span', { class: 'nav-tx' }, t('nav_' + k)))),
        // phone: 4 main pages + "More" (opens the rest) so the bottom bar always fits the screen
        el('button', { type: 'button', class: 'nav-item nav-more' + (PHONE_NAV.includes(active) ? '' : ' active'), 'aria-expanded': 'false', onclick: (ev) => { const n = ev.currentTarget.closest('.sidenav'); const open = n.classList.toggle('nav-open'); const b = ev.currentTarget; b.setAttribute('aria-expanded', String(open)); b.querySelector('.nav-tx').textContent = t(open ? 'close' : 'nav_more'); b.querySelector('.nav-ic').replaceChildren(ic(open ? 'x' : 'sliders', 20)); } },
          el('span', { class: 'nav-ic' }, ic('sliders', 20)), el('span', { class: 'nav-tx' }, t('nav_more')))),
      el('div', { class: 'nav-foot' }, ic('lock', 14), t('local_only')),
      el('div', { class: 'nav-copy' }, '© 2025 محمد خلفان السلامي · ' + t('rights_reserved')));
    const top = el('header', { class: 'topbar' },
      el('div', { class: 'topbar-title' }, el('span', { class: 'topbar-ic' }, ic((PARENT_NAV.find((x) => x[0] === active) || [0, 'shield'])[1], 20)), el('h1', {}, t('nav_' + active))),
      el('div', { class: 'topbar-actions' },
        el('span', { class: 'live ' + (S.live ? 'on' : 'off'), title: S.live ? t('live') : t('offline') }, el('span', { class: 'dot' }), S.live ? t('live') : t('offline')),
        el('div', { class: 'tb-group' },
        'Notification' in window && Notification.permission !== 'granted' ? el('button', { type: 'button', class: 'tb-btn tb-attn', title: t('enable_notif'), 'aria-label': t('enable_notif'), onclick: async () => { await Notification.requestPermission(); render(); } }, ic('bell', 17)) : null,
        el('button', { type: 'button', class: 'tb-btn', title: Sound.on() ? t('sound_on') : t('sound_off'), 'aria-label': t('sound_title'), 'aria-pressed': String(Sound.on()),
          onclick: () => { localStorage.setItem('aman_sound', Sound.on() ? 'off' : 'on'); if (Sound.on()) Sound.play('ok', true); render(); } }, ic(Sound.on() ? 'volume' : 'volumeOff', 17)),
        el('button', { type: 'button', class: 'tb-btn', title: t('theme_' + theme()), 'aria-label': t('theme_title'), onclick: cycleTheme }, ic(theme() === 'dark' ? 'moon' : theme() === 'light' ? 'sun' : 'gauge', 17)),
        el('button', { type: 'button', class: 'tb-btn tb-lang', title: t('lang_switch'), 'aria-label': t('lang_switch'), onclick: switchLang }, ic('languages', 17), el('span', {}, LANG_SHORT[nextLang()]))),
        el('button', { type: 'button', class: 'tb-user', title: t('logout'), onclick: logout }, el('span', { class: 'tb-av' }, (S.me?.name || '?').trim().slice(0, 1)), el('span', { class: 'tb-name' }, S.me?.name || ''), ic('logout', 15))));
    app.append(el('div', { class: 'layout' }, nav, el('div', { class: 'main' }, top, el('main', { id: 'page', class: 'page' }, content))));
  }

  let renderSeq = 0;
  async function render() {
    const myRender = ++renderSeq; // if a newer render starts while we await, don't clobber it
    applyLang();
    const hash = location.hash || '#/';
    const [, page, arg] = hash.split('/');
    try {
      if (!S.meta) S.meta = await api('GET', '/api/meta');
      if (!S.me) {
        try { const r = await api('GET', '/api/me'); S.me = r.user; S.family = r.family; if (r.user.lang && !localStorage.getItem('aman_lang')) { S.lang = r.user.lang; applyLang(); } connectEvents(); } catch { /* not logged in */ }
      }
      if (page === 'screen' && arg) return viewScreen(arg);
      if (page === 'download' && (!S.me || S.me.role !== 'parent')) { const c = await viewDownload(); return shell(null, el('div', { class: 'public-page' }, publicTop(), c)); }
      if (!S.me) {
        const st = await api('GET', '/api/setup/status');
        return st.needsSetup ? viewSetup() : viewLogin();
      }
      if (S.me.role === 'child') return viewKid();
      S.children = await api('GET', '/api/children');
      const views = { download: viewDownload, dashboard: viewDashboard, alerts: viewAlerts, incident: viewIncident, emergency: viewEmergency, children: viewChildren, child: viewChild, analyze: viewAnalyze, network: viewNetwork, sites: viewSites, map: viewMap, time: viewTime, games: viewGames, devices: viewDevices, integrations: viewIntegrations, reports: viewReports, weekly: viewWeekly, charter: viewCharter, pitch: viewPitch, present: viewPresent, decisions: viewDecisions, school: viewSchool, settings: viewSettings };
      const v = views[page] || viewDashboard;
      const navFor = { child: 'children', weekly: 'reports', incident: 'alerts', emergency: 'alerts', decisions: 'reports', school: 'pitch' };
      shell(views[page] ? (navFor[page] || page) : 'dashboard', el('div', { class: 'loading' }, t('loading')));
      const content = await v(arg);
      if (myRender !== renderSeq) return; // a newer navigation/refresh won while we awaited
      if (content && content.classList) content.classList.add('view-enter');
      const p = $('#page'); if (p) p.replaceChildren(content);
    } catch (e) {
      if (myRender !== renderSeq) return;
      console.error(e);
      const p = $('#page') || $('#app');
      p.replaceChildren(el('div', { class: 'card error' }, errMsg(e)));
    }
  }

  async function logout() {
    try { await api('POST', '/api/logout'); } catch { /* ignore */ }
    S.me = null; S.es?.close(); S.es = null; S.live = false;
    go('#/login');
  }

  // ─── live events (SSE) ───────────────────────────────────────
  function connectEvents() {
    if (S.es) return;
    const es = new EventSource(BASE + '/api/events');
    S.es = es;
    // After AMAN is updated and restarted, the live link reconnects: if the version changed, load the new app files.
    es.addEventListener('hello', () => { fetch(BASE + '/api/meta', { cache: 'no-store' }).then((r) => r.json()).then((m) => { if (S.meta?.version && m.version && m.version !== S.meta.version && !sessionStorage.getItem('aman_reloaded_' + m.version)) { sessionStorage.setItem('aman_reloaded_' + m.version, '1'); toast(t('updated_reload').replace('{v}', m.version), 'ok'); setTimeout(() => location.reload(), 1200); } }).catch(() => {}); });
    es.addEventListener('hello', () => { S.live = true; const l = $('.live'); if (l) { l.className = 'live on'; l.lastChild.textContent = t('live'); } });
    es.onerror = () => { S.live = false; const l = $('.live'); if (l) { l.className = 'live off'; l.lastChild.textContent = t('offline'); } };
    es.addEventListener('alert', (ev) => {
      const a = JSON.parse(ev.data);
      const msg = `${t('new_alert')}: ${a.child_name || ''} — ${catLabel(a.category)} (${t('sev_' + a.severity)})`;
      toast(msg, a.severity === 'critical' ? 'critical' : a.severity === 'high' ? 'warn' : 'info');
      Sound.play(a.category === 'sos' ? 'sos' : a.severity === 'critical' ? 'critical' : a.severity === 'high' ? 'high' : a.severity === 'medium' ? 'medium' : 'low');
      if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
        try { new Notification('AMAN – ' + t('sev_' + a.severity), { body: msg, icon: '/icon.svg', tag: 'aman-' + a.id, requireInteraction: a.severity === 'critical' }); } catch { /* ignore */ }
      }
      const page = (location.hash || '').split('/')[1];
      if (['dashboard', 'alerts', '', undefined].includes(page)) render();
    });
    es.addEventListener('escalation', (ev) => {
      const a = JSON.parse(ev.data);
      Sound.play(a.severity === 'critical' ? 'critical' : 'high');
      toast(`${t('escalated_toast')}: ${a.child_name || ''} — ${catLabel(a.category)}`, 'warn');
      const page = (location.hash || '').split('/')[1];
      if (['dashboard', 'alerts', '', undefined].includes(page)) render();
    });
    es.addEventListener('sos_ack', (ev) => {
      const a = JSON.parse(ev.data);
      if (S.me?.role === 'child') { toast(t('sos_ack'), 'ok'); const n = $('#sos-ack'); if (n) n.textContent = `${t('sos_ack')} (${a.by})`; }
    });
    es.addEventListener('report', () => toast(t('nav_reports') + ' ✓'));
    es.addEventListener('netstatus', (ev) => { const d = JSON.parse(ev.data); if (!d.online) { Sound.play('high'); toast(t('ng_down_toast'), 'warn'); } else toast(t('ng_up_toast').replace('{m}', d.minutes), 'ok'); });
    es.addEventListener('family', (ev) => {
      const d = JSON.parse(ev.data); const p = (location.hash || '').split('/')[1];
      if (S.me?.role === 'child') { if (d.what === 'request_decided') { Sound.play('ok'); toast(t(d.status === 'approved' ? 'rq_ok' : 'rq_no').replace('{m}', d.minutes), d.status === 'approved' ? 'ok' : 'warn'); } if (d.what === 'bonus') { Sound.play('ok'); toast(t('rq_bonus').replace('{m}', d.minutes), 'ok'); } render(); return; }
      if (d.what === 'request') { Sound.play('medium'); toast(`${S.children.find((c) => c.id === d.child_id)?.name || ''} ${t('rq_' + d.kind)}`, 'info'); }
      else if (d.what === 'late_night' || d.what === 'new_app') Sound.play('low');
      if (['dashboard', '', undefined, 'time'].includes(p)) render();
    });
    es.addEventListener('pause', () => { Sound.play('ok'); const p = (location.hash || '').split('/')[1]; if (['dashboard', '', undefined, 'time'].includes(p)) render(); });
    es.addEventListener('device_paired', (ev) => { const d = JSON.parse(ev.data); toast(`${t('device_paired_toast')}: ${d.child_name} (${d.kind})`, 'ok'); const p = (location.hash || '').split('/')[1]; if (['devices', 'child', 'network'].includes(p)) render(); });
    es.addEventListener('device_online', (ev) => { const d = JSON.parse(ev.data); Sound.play('ok'); toast(`${t('device_back_online')}: ${d.device}`, 'ok'); });
  }
  // ─── auth views ──────────────────────────────────────────────
  function authFrame(...content) {
    return el('div', { class: 'auth' },
      el('div', { class: 'auth-hero' },
        el('div', { class: 'hero-photo' }, el('img', { src: BASE + '/brand-hero.jpg', alt: '', loading: 'eager' })),
        el('h1', {}, t('app_full')), el('p', {}, t('tagline')),
        el('ul', { class: 'hero-points' }, [['cpu', 'hp_local'], ['eye', 'hp_detect'], ['wifi', 'hp_network'], ['lock', 'hp_privacy']].map(([i, k]) => el('li', {}, el('span', { class: 'hp-ic' }, ic(i, 18)), t(k)))),
        el('div', { class: 'row gap wrap' }, btn(t('lang_switch'), switchLang, 'btn btn-ghost btn-sm', 'languages'), el('a', { class: 'btn btn-ghost btn-sm', href: '#/download' }, ic('download', 16), t('nav_download')))),
      el('div', { class: 'auth-side' }, el('div', { class: 'auth-card card' }, el('div', { class: 'auth-brand' }, el('img', { src: BASE + '/icon.svg', alt: '', width: 44, height: 44 }), el('div', {}, el('h2', {}, t('auth_welcome')), el('p', { class: 'muted' }, t('auth_sub')))), ...content), el('p', { class: 'auth-foot muted' }, ic('lock', 13), ' ', t('local_only')), el('p', { class: 'auth-foot muted', style: 'margin-top:4px;opacity:.8' }, '© 2025 محمد خلفان السلامي · ' + t('rights_reserved'))));
  }

  function viewSetup() {
    const f = el('form', { class: 'form', onsubmit: async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      try { const r = await api('POST', '/api/setup', { ...d, lang: S.lang }); S.me = r.user; toast(`${t('family_code_label')}: ${r.family_code}`, 'ok'); connectEvents(); go('#/children'); } catch (err) { toast(errMsg(err), 'warn'); }
    } },
    field(t('family_name'), el('input', { name: 'family_name', required: true, maxlength: 80 })),
    field(t('your_name'), el('input', { name: 'name', required: true, maxlength: 80 })),
    field(t('email'), el('input', { name: 'email', type: 'email', required: true, autocomplete: 'email' })),
    field(t('password'), el('input', { name: 'password', type: 'password', required: true, minlength: 10, autocomplete: 'new-password' }), t('password_hint')),
    el('button', { class: 'btn btn-primary', type: 'submit' }, t('setup_btn')));
    shell(null, authFrame(el('h2', {}, t('setup_title')), f));
  }

  // ─── Passkeys / Face ID (WebAuthn) ───
  const waOk = () => !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
  const b64urlToBuf = (s) => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : ''; const bin = atob(s + pad); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b.buffer; };
  const bufToB64url = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  async function passkeyRegister() {
    if (!waOk()) throw new Error(S.lang === 'ar' ? 'جهازك لا يدعم بصمة الوجه' : 'This device does not support passkeys');
    const { flowId, options } = await api('POST', '/api/passkey/register/begin', {});
    options.challenge = b64urlToBuf(options.challenge);
    options.user.id = b64urlToBuf(options.user.id);
    if (options.excludeCredentials) options.excludeCredentials = options.excludeCredentials.map((c) => ({ ...c, id: b64urlToBuf(c.id) }));
    const cred = await navigator.credentials.create({ publicKey: options });
    const r = cred.response;
    await api('POST', '/api/passkey/register/finish', { flowId, attestationObject: bufToB64url(r.attestationObject), clientDataJSON: bufToB64url(r.clientDataJSON) });
  }
  async function passkeyLogin() {
    if (!waOk()) throw new Error(S.lang === 'ar' ? 'جهازك لا يدعم بصمة الوجه' : 'This device does not support passkeys');
    const { flowId, options } = await api('POST', '/api/passkey/login/begin', {});
    options.challenge = b64urlToBuf(options.challenge);
    if (options.allowCredentials) options.allowCredentials = options.allowCredentials.map((c) => ({ ...c, id: b64urlToBuf(c.id) }));
    const cred = await navigator.credentials.get({ publicKey: options });
    const r = cred.response;
    return api('POST', '/api/passkey/login/finish', { flowId, id: cred.id, authenticatorData: bufToB64url(r.authenticatorData), clientDataJSON: bufToB64url(r.clientDataJSON), signature: bufToB64url(r.signature) });
  }

  function viewLogin() {
    let mode = 'parent';
    const body = el('div');
    const tabs = el('div', { class: 'tabs', role: 'tablist' });
    const draw = () => {
      tabs.replaceChildren(
        el('button', { class: 'tab' + (mode === 'parent' ? ' active' : ''), role: 'tab', type: 'button', onclick: () => { mode = 'parent'; draw(); } }, ic('userCheck', 18), t('parent')),
        el('button', { class: 'tab' + (mode === 'child' ? ' active' : ''), role: 'tab', type: 'button', onclick: () => { mode = 'child'; draw(); } }, ic('gamepad', 18), t('child')));
      const submit = async (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.target));
        try {
          const r = await api('POST', mode === 'parent' ? '/api/login/parent' : '/api/login/child', d);
          S.me = r.user; connectEvents(); go(r.user.role === 'child' ? '#/kid' : '#/dashboard');
        } catch (err) { toast(errMsg(err), 'warn'); }
      };
      body.replaceChildren(mode === 'parent'
        ? el('form', { class: 'form', onsubmit: submit },
          field(t('email'), el('input', { name: 'email', type: 'email', required: true, autocomplete: 'username' })),
          field(t('password'), el('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })),
          el('button', { class: 'btn btn-primary', type: 'submit' }, t('login')),
          waOk() ? el('div', { class: 'or-sep' }, el('span', {}, t('or'))) : null,
          waOk() ? el('button', { class: 'btn btn-ghost btn-face', type: 'button', onclick: async (e) => {
            e.preventDefault(); const bt = e.currentTarget; bt.disabled = true;
            try { const r = await passkeyLogin(); S.me = r.user; connectEvents(); go('#/dashboard'); }
            catch (err) { if (err && err.name === 'NotAllowedError') { bt.disabled = false; return; } toast(errMsg(err), 'warn'); bt.disabled = false; }
          } }, ic('scan', 20), t('face_login')) : null)
        : el('form', { class: 'form', onsubmit: submit },
          field(t('family_code'), el('input', { name: 'family_code', required: true, maxlength: 10, autocapitalize: 'characters', class: 'mono' })),
          field(t('username'), el('input', { name: 'username', required: true, autocapitalize: 'none', autocomplete: 'username' })),
          field(t('pin'), el('input', { name: 'pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]{4,8}', required: true, autocomplete: 'current-password' })),
          el('button', { class: 'btn btn-primary', type: 'submit' }, t('login'))));
    };
    draw();
    shell(null, authFrame(tabs, body));
  }

  // ─── dashboard ───────────────────────────────────────────────
  async function viewDashboard() {
    const [d, sys, ctl, sec, fm] = await Promise.all([api('GET', '/api/dashboard'), api('GET', '/api/system').catch(() => null), api('GET', '/api/controls').catch(() => null), api('GET', '/api/security').catch(() => null), api('GET', '/api/family').catch(() => null)]);
    if (fm) APPS_META = fm.apps;
    const kpi = (icon, label, value, cls = '', sub = null) => el('div', { class: 'kpi ' + cls }, el('div', { class: 'kpi-ic' }, ic(icon, 22)), el('div', {}, el('div', { class: 'kpi-value' }, String(value)), el('div', { class: 'kpi-label' }, label), sub ? el('div', { class: 'kpi-sub muted small' }, sub) : null));
    const threat = d.totals.critical_open ? 'critical' : d.totals.open ? 'watch' : 'safe';
    const layer = (icon, name, ok, detail) => el('li', { class: 'layer ' + (ok === true ? 'ok' : ok === false ? 'off' : 'warn') },
      el('span', { class: 'layer-ic' }, ic(icon, 20)), el('span', { class: 'layer-tx' }, el('strong', {}, name), el('small', {}, detail)),
      el('span', { class: 'layer-st' }, ic(ok === true ? 'check' : ok === false ? 'x' : 'info', 14), ok === true ? t('layer_on') : ok === false ? t('layer_off') : t('layer_partial')));
    const layers = sys ? [
      layer('scan', t('layer_engine'), true, t('layer_engine_d')),
      layer('cpu', t('layer_ai'), sys.ollama.ok ? true : null, sys.ollama.ok ? sys.ollama.model : t('layer_ai_off')),
      layer('wifi', t('layer_dns'), sys.dns.running, sys.dns.running ? `UDP ${sys.dns.port} · ${sys.dns.blocklist_size} ${t('domains')}` : (sys.dns.error || t('layer_off'))),
      layer('userCheck', t('layer_portal'), sys.portal.enabled ? true : null, sys.portal.enabled ? `${t('port')} ${sys.portal.port}` : t('layer_portal_off')),
      layer('bell', t('layer_notify'), true, sys.notifications.ntfy ? 'SSE + ntfy' : 'SSE'),
      layer('lock', t('layer_crypto'), true, 'AES-256-GCM'),
    ] : [];
    const hero = el('section', { class: 'hero hero-' + threat },
      el('div', { class: 'hero-main' },
        el('div', { class: 'radar', 'aria-hidden': 'true' }, el('span', { class: 'radar-sweep' }), el('span', { class: 'radar-ring r1' }), el('span', { class: 'radar-ring r2' }), d.totals.open ? el('span', { class: 'radar-blip b1' }) : null, d.totals.critical_open ? el('span', { class: 'radar-blip b2 crit' }) : null, ic(threat === 'safe' ? 'shieldCheck' : 'shieldAlert', 46, 'radar-core')),
        el('div', { class: 'hero-text' },
          el('span', { class: 'hero-kicker' }, ic('activity', 14), t('protection_center')),
          el('h2', {}, t('status_' + threat)),
          el('p', {}, `${d.children.length} ${t('children_protected')} · ${d.totals.analyzed_7d} ${t('kpi_analyzed')} · ${d.totals.suspicious_sites_7d} ${t('kpi_suspicious')}`),
          el('div', { class: 'row gap wrap' }, el('a', { class: 'btn btn-light btn-sm', href: '#/alerts' }, ic('bell', 16), t('nav_alerts')), el('a', { class: 'btn btn-glass btn-sm', href: '#/network' }, ic('wifi', 16), t('nav_network'))))),
      layers.length ? el('ul', { class: 'layers' }, layers) : null);
    const emgBox = el('div', {});
    api('GET', '/api/emergency').then((e) => {
      if (!e.open) return;
      emgBox.append(el('a', { class: 'emergency-banner', href: '#/emergency' },
        el('span', { class: 'emg-pulse' }, ic('shieldAlert', 24)),
        el('div', {}, el('strong', {}, t('emg_banner_title').replace('{n}', e.open)), el('span', {}, t('emg_banner_sub'))),
        el('span', { class: 'emg-go' }, ic('chevron', 18))));
    }).catch(() => {});
    return el('div', { class: 'stack' },
      emgBox,
      hero,
      el('div', { class: 'grid-2 dash-top' }, ctl ? quickControl(ctl) : null, sec ? safetyScore(sec) : null),
      fm ? el('div', { class: 'grid-2' }, familyToday(fm), activityCard(fm)) : null,
      el('div', { class: 'kpis' },
        kpi('bell', t('kpi_open'), d.totals.open, d.totals.open ? 'kpi-warn' : ''),
        kpi('octagon', t('kpi_critical'), d.totals.critical_open, d.totals.critical_open ? 'kpi-crit' : ''),
        kpi('message', t('kpi_analyzed'), d.totals.analyzed_7d, 'kpi-info'),
        el('a', { href: '#/sites', class: 'kpi-link', title: t('nav_sites') }, kpi('globe', t('kpi_suspicious'), d.totals.suspicious_sites_7d, 'kpi-net', `${d.totals.dns_blocked_7d} ${t('kpi_blocked_lookups')} ›`))),
      icard('users', t('children'), d.children.length ? el('div', { class: 'child-grid' }, d.children.map((c) =>
        el('a', { class: 'child-card', href: '#/child/' + c.id },
          el('div', { class: 'avatar' }, c.avatar),
          el('div', { class: 'child-meta' }, el('strong', {}, c.name), el('small', {}, `${c.age} ${t('years')} · ${t('open_alerts')}: ${c.open_alerts} · ${c.devices} ${t('devices')}`)),
          sevBadge(c.worst)))) : el('p', { class: 'muted' }, t('no_children'), ' ', el('a', { href: '#/children' }, t('add_child')))),
      el('div', { class: 'grid-2' },
        icard('chart', t('alerts_7d'), barChart(d.days.map((x) => ({ label: x.day.slice(5), value: x.alerts })))),
        icard('radar', t('by_category'), d.by_category.length ? hbars(d.by_category.map((x) => ({ label: catLabel(x.category), value: x.n, icon: AmanIcon.CATEGORY[x.category] }))) : el('p', { class: 'muted' }, t('no_alerts')))),
      fm && fm.mood.length ? moodCard(fm) : null,
      icard('activity', t('recent_alerts'), d.recent.length ? el('div', { class: 'alert-list' }, d.recent.map((a) => alertRow(a, true))) : el('p', { class: 'muted' }, t('no_alerts'))));
  }

  // Pause the internet, or only games/social/video ("study time"), for a child or all children — one tap
  const hm = (ts) => new Date(ts).toLocaleTimeString(S.lang === 'ar' ? 'ar-AE' : 'en-GB', { hour: 'numeric', minute: '2-digit' });
  function quickControl(ctl) {
    const P = ctl.pauses || {};
    const set = async (target, body) => {
      try { await api('POST', '/api/pause', { target, ...body }); Sound.play('ok', true); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); }
    };
    const row = (target, name, icon) => {
      const p = P[target];
      const modeIc = p ? (p.mode === 'pause' ? 'pause' : p.mode === 'exam' ? 'book' : 'book') : null;
      const modeKey = p ? (p.mode === 'pause' ? 'qc_paused_until' : p.mode === 'exam' ? 'qc_exam_until' : 'qc_focus_until') : null;
      const status = p ? el('span', { class: 'qc-status ' + p.mode }, ic(modeIc, 14), ' ', t(modeKey).replace('{t}', hm(p.until)))
        : el('span', { class: 'qc-status free' }, ic('check', 14), ' ', t('qc_free'));
      return el('div', { class: 'qc-row' + (p ? ' active ' + p.mode : '') },
        el('div', { class: 'qc-who' }, el('span', { class: 'qc-ic' }, ic(icon, 18)), el('div', {}, el('strong', {}, name), status)),
        el('div', { class: 'qc-btns' },
          p ? btn(t('qc_resume'), () => set(target, { minutes: 0 }), 'btn btn-sm btn-primary', 'play') : null,
          btn(t('qc_pause_1h'), () => set(target, { mode: 'pause', minutes: 60 }), 'btn btn-sm', 'pause'),
          btn(t('qc_pause_morning'), () => set(target, { mode: 'pause', until: 'morning' }), 'btn btn-sm', 'moon'),
          btn(t('qc_focus_2h'), () => set(target, { mode: 'focus', minutes: 120 }), 'btn btn-sm', 'book'),
          btn(t('qc_exam_3h'), () => set(target, { mode: 'exam', minutes: 180 }), 'btn btn-sm', 'book')));
    };
    return icard('pause', t('qc_title'), el('p', { class: 'muted small' }, t('qc_help')),
      el('div', { class: 'qc' }, ctl.children.length > 1 ? row('kids', t('qc_all_kids'), 'users') : null, ctl.children.map((k) => row(String(k.id), k.name, 'users'))),
      ctl.children.length ? null : el('p', { class: 'muted' }, t('no_children')));
  }
  // Home safety score: a ring with the percent, then the next things to fix
  function safetyScore(sec) {
    const R = 42; const L = 2 * Math.PI * R; const v = sec.score;
    const tone = v >= 85 ? 'good' : v >= 60 ? 'warn' : 'crit';
    const ring = el('svg', { viewBox: '0 0 100 100', class: 'score-ring ' + tone, role: 'img', 'aria-label': `${t('sec_title')}: ${v}%` },
      el('circle', { cx: 50, cy: 50, r: R, class: 'track' }),
      el('circle', { cx: 50, cy: 50, r: R, class: 'val', 'stroke-dasharray': `${(L * v) / 100} ${L}`, transform: 'rotate(-90 50 50)' }),
      el('text', { x: 50, y: 55, 'text-anchor': 'middle', class: 'score-num' }, v + '%'));
    const todo = sec.checks.filter((c) => !c.ok); const done = sec.checks.filter((c) => c.ok);
    return icard('gauge', t('sec_title'),
      el('div', { class: 'score-wrap' }, ring, el('div', {}, el('h3', {}, t('sec_level_' + tone)), el('p', { class: 'muted small' }, t('sec_help')))),
      todo.length ? el('ul', { class: 'check-list sec-list' }, todo.map((c) => el('li', { class: 'todo' }, ic('alert', 16), ' ', el('a', { href: c.link }, t('sec_' + c.id + '_todo').replace('{n}', c.id === 'gear_safe' ? sec.counts.risky : sec.counts.unnamed)), el('span', { class: 'sec-pts muted small' }, `+${c.weight}`)))) : el('p', {}, ic('check', 16), ' ', t('sec_all_ok')),
      done.length ? el('details', {}, el('summary', { class: 'muted small' }, `${t('sec_done')} (${done.length})`), el('ul', { class: 'check-list' }, done.map((c) => el('li', { class: 'ok' }, ic('check', 16), ' ', t('sec_' + c.id + '_ok'))))) : null);
  }

  // Settings card: sound alerts
  function soundCard() {
    const on = el('input', { type: 'checkbox', class: 'switch', checked: Sound.on(), onchange: (e) => { localStorage.setItem('aman_sound', e.target.checked ? 'on' : 'off'); render(); } });
    const vol = el('input', { type: 'range', min: 0.1, max: 1, step: 0.1, value: Sound.vol(), class: 'vol', 'aria-label': t('sound_volume'), onchange: (e) => { localStorage.setItem('aman_vol', e.target.value); Sound.play('medium', true); } });
    const q = el('input', { type: 'checkbox', class: 'switch', checked: Sound.quietOn(), onchange: (e) => localStorage.setItem('aman_quiet', e.target.checked ? 'on' : 'off') });
    const test = (k) => btn(t('sound_' + k), () => Sound.play(k, true), 'btn btn-sm', 'volume');
    return icard('volume', t('sound_title'), el('p', { class: 'muted small' }, t('sound_help')),
      el('div', { class: 'row gap center wrap' }, el('label', { class: 'toggle' }, on, el('span', { class: 'toggle-ui', 'aria-hidden': 'true' })), el('strong', {}, Sound.on() ? t('sound_on') : t('sound_off'))),
      el('div', { class: 'row gap center wrap' }, el('span', { class: 'muted' }, t('sound_volume')), vol),
      el('div', { class: 'row gap center wrap' }, el('label', { class: 'toggle' }, q, el('span', { class: 'toggle-ui', 'aria-hidden': 'true' })), el('span', {}, t('sound_quiet'))),
      el('h4', {}, t('sound_try')), el('div', { class: 'row gap wrap' }, ['critical', 'high', 'medium', 'low', 'sos'].map(test)));
  }

  // Single-series vertical bar chart (SVG) with hover tooltip + table fallback.
  function barChart(data) {
    const W = 560; const H = 200; const pad = { t: 16, r: 8, b: 28, l: 28 };
    const max = Math.max(1, ...data.map((d) => d.value));
    const bw = (W - pad.l - pad.r) / data.length;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': t('alerts_7d') });
    const tip = el('div', { class: 'tooltip', hidden: true });
    [0, Math.ceil(max / 2), max].forEach((v) => {
      const y = pad.t + (H - pad.t - pad.b) * (1 - v / max);
      svg.append(el('line', { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: 'grid' }), el('text', { x: pad.l - 6, y: y + 4, class: 'axis', 'text-anchor': 'end' }, String(v)));
    });
    data.forEach((d, i) => {
      const h = (H - pad.t - pad.b) * (d.value / max);
      const x = pad.l + i * bw + bw * 0.2;
      const g = el('g', { class: 'bar-g' });
      g.append(el('rect', { x: pad.l + i * bw, y: pad.t, width: bw, height: H - pad.t - pad.b, class: 'hit' }));
      if (d.value > 0) g.append(el('rect', { x, y: H - pad.b - h, width: bw * 0.6, height: h, rx: 4, class: 'bar' }));
      g.append(el('text', { x: x + bw * 0.3, y: H - 8, class: 'axis', 'text-anchor': 'middle' }, d.label));
      g.addEventListener('mouseenter', (ev) => { tip.hidden = false; tip.textContent = `${d.label}: ${d.value}`; position(ev); });
      g.addEventListener('mousemove', position);
      g.addEventListener('mouseleave', () => { tip.hidden = true; });
      svg.append(g);
    });
    function position(ev) { const r = wrap.getBoundingClientRect(); tip.style.left = (ev.clientX - r.left + 10) + 'px'; tip.style.top = (ev.clientY - r.top - 30) + 'px'; }
    const table = el('table', { class: 'table small' }, el('thead', {}, el('tr', {}, el('th', {}, t('day')), el('th', {}, t('count')))), el('tbody', {}, data.map((d) => el('tr', {}, el('td', {}, d.label), el('td', {}, String(d.value))))));
    const wrap = el('div', { class: 'chart-wrap' }, svg, tip, el('details', { class: 'table-toggle' }, el('summary', {}, t('table_view')), table));
    return wrap;
  }
  function hbars(data) {
    const max = Math.max(1, ...data.map((d) => d.value));
    return el('div', { class: 'hbars' }, data.map((d) => {
      const fill = el('div', { class: 'hbar-fill' });
      fill.style.width = Math.max(3, (d.value / max) * 100) + '%';
      return el('div', { class: 'hbar' }, el('span', { class: 'hbar-label' }, d.icon ? ic(d.icon, 15) : null, d.label), el('div', { class: 'hbar-track' }, fill), el('span', { class: 'hbar-val' }, String(d.value)));
    }));
  }

  // ─── alerts ──────────────────────────────────────────────────
  const PLATFORM_NAMES = { roblox: 'Roblox', minecraft: 'Minecraft', discord: 'Discord', audio: '🎙', fortnite: 'Fortnite', whatsapp: 'WhatsApp', browser: 'المتصفح' };
  function alertRow(a, compact = false) {
    const srcL = t('src_' + a.source) !== 'src_' + a.source ? t('src_' + a.source) : a.source;
    const plat = a.platform && a.platform !== a.source && a.source !== 'dns' ? PLATFORM_NAMES[a.platform] || a.platform : '';
    const ex = a.excerpt || {};
    const preview = ex.message ? ex.message.text : ex.domain ? ex.domain : ex.device ? ex.device : '';
    const kid = S.children.find((c) => c.id === a.child_id);
    const update = async (patch) => { try { await api('PATCH', '/api/alerts/' + a.id, patch); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } };
    // quick resolve without opening the row (stops the <details> from toggling)
    const quick = (!compact && a.status !== 'resolved')
      ? el('button', { type: 'button', class: 'alert-quick', title: t('resolve'), onclick: (ev) => { ev.preventDefault(); ev.stopPropagation(); update({ status: 'resolved' }); } }, ic('check', 15))
      : null;
    const side = el('div', { class: 'alert-side' },
      el('span', { class: 'alert-time', title: fmtTime(a.created_at) }, ago(a.created_at)),
      el('div', { class: 'alert-tags' },
        a.audio ? el('span', { class: 'pill pill-audio', title: t('ev_title') }, ic('mic', 12)) : null,
        a.escalated_at ? el('span', { class: 'pill pill-escalated', title: t('escalated') }, '⏫') : null,
        a.status !== 'new' ? el('span', { class: 'pill' }, t('st_' + a.status)) : el('span', { class: 'pill pill-new' }, t('st_new')),
        quick));
    const head = el('div', { class: 'alert-head' },
      el('span', { class: 'alert-avatar' }, kid?.avatar || '🙂'),
      el('div', { class: 'alert-main' },
        el('div', { class: 'alert-line' }, sevBadge(a.severity), el('strong', { class: 'alert-cat' }, catTag(a.category)),
          el('span', { class: 'muted alert-who' }, [childName(a.child_id), srcL, plat].filter(Boolean).join(' · '))),
        preview ? el('div', { class: 'alert-preview' }, preview) : null),
      side);
    if (compact) return el('a', { class: `alert-row sev-border-${a.severity}`, href: '#/alerts/' + a.id }, head);
    const body = el('div', { class: 'alert-body' });
    const details = el('details', { class: `alert-row sev-border-${a.severity}` + (a.status === 'new' ? ' is-new' : ''), open: String(location.hash).endsWith('/' + a.id) }, el('summary', {}, head), body);
    const reasons = el('ul', { class: 'reasons' }, (a.reasons || []).map((r) => el('li', {}, L(r) || r.id, r.stages ? el('div', { class: 'stages' }, r.stages.map((s) => el('span', { class: 'chip' }, L(S.meta.stages[s])))) : null)));
    body.append(el('h4', {}, t('why')), reasons);
    if (a.excerpt) {
      const ex = a.excerpt;
      if (ex.domain) body.append(el('p', {}, el('code', { class: 'mono' }, ex.domain), ' — ', L(S.meta.dns_categories[ex.category]) || ex.category));
      if (ex.device) body.append(el('p', {}, ic('devices', 16), ` ${ex.device} · ${ex.ip || ''} · ${t('last_seen')}: ${fmtTime(ex.last_seen)}`), el('div', { class: 'advice' }, el('strong', {}, ic('bulb', 16), ' ' + t('advice') + ' '), t('tamper_advice')));
      if (ex.message) {
        body.append(el('h4', {}, t('excerpt')), el('div', { class: 'chat' },
          (ex.context || []).map((c) => el('div', { class: 'bubble ctx' }, c)),
          el('div', { class: 'bubble flagged' + (ex.message.direction === 'out' ? ' out' : '') }, ex.message.sender ? el('b', {}, (ex.message.sender === 'mic' ? t('sender_mic') : ex.message.sender === 'audio' ? t('sender_audio') : ex.message.sender) + ': ') : null, ex.message.text)));
      }
    }
    if (a.audio) {
      const holder = el('div', { class: 'evidence' });
      holder.append(btn(t('ev_play').replace('{s}', Math.round(a.audio.seconds || 0)), async (ev) => {
        ev.currentTarget.disabled = true;
        try {
          const r = await fetch(BASE + '/api/alerts/' + a.id + '/audio', { credentials: 'same-origin', headers: { 'X-Aman': '1' } });
          if (!r.ok) throw Object.assign(new Error('x'), { code: 'not_found' });
          const url = URL.createObjectURL(await r.blob());
          const au = el('audio', { controls: true, src: url, class: 'ev-audio' }); holder.replaceChildren(au); au.play().catch(() => {});
        } catch (e) { toast(errMsg(e), 'warn'); }
      }, 'btn btn-sm btn-primary', 'play'), el('span', { class: 'muted small' }, ' ', t('ev_note')));
      body.append(el('h4', {}, ic('mic', 15), ' ', t('ev_title')), holder);
    }
    if (a.location) body.append(el('h4', {}, t('location')), el('p', {}, el('a', { href: `geo:${a.location.lat},${a.location.lng}` }, ic('pin', 16), ` ${a.location.lat.toFixed(5)}, ${a.location.lng.toFixed(5)}`), a.location.accuracy ? ` (±${Math.round(a.location.accuracy)}m)` : ''));
    else if (a.source === 'sos') body.append(el('p', { class: 'muted' }, t('no_location')));
    const adv = ADVICE[a.category];
    if (adv) body.append(el('div', { class: 'advice' }, el('strong', {}, ic('bulb', 16), ' ' + t('advice') + ' '), L(adv)));
    // Parent conversation guide (idea 7): how to talk to the child about this, calmly.
    if (a.parent_guide) body.append(el('div', { class: 'advice talk-guide' },
      el('strong', {}, '💬 ' + t('talk_guide') + ' '), L(a.parent_guide)));
    const note = el('textarea', { rows: 2, maxlength: 2000, placeholder: t('note'), class: 'note' });
    note.value = a.note || '';
    body.append(el('div', { class: 'row gap wrap' },
      a.status === 'new' ? btn(t('ack'), () => update({ status: 'ack' }), 'btn btn-sm', 'eye') : null,
      a.status !== 'resolved' ? btn(t('resolve'), () => update({ status: 'resolved' }), 'btn btn-sm btn-primary', 'check') : btn(t('reopen'), () => update({ status: 'new' }), 'btn btn-sm'),
      a.source !== 'sos' ? el('a', { class: 'btn btn-sm btn-ghost', href: '#/incident/' + a.id }, ic('file', 16), t('make_report')) : null));
    // local learning: was this a real alert or a false alarm?
    const fbRow = el('div', { class: 'row gap wrap fb-row' },
      el('span', { class: 'muted small' }, t('fb_q')),
      btn(t('fb_tp'), () => update({ feedback: 'tp' }), 'btn btn-sm' + (a.feedback === 'tp' ? ' btn-primary' : ' btn-ghost'), 'check'),
      btn(t('fb_fp'), () => update({ feedback: 'fp' }), 'btn btn-sm' + (a.feedback === 'fp' ? ' btn-primary' : ' btn-ghost'), 'x'),
      a.feedback ? el('span', { class: 'muted small' }, '✓ ' + t('fb_saved')) : null);
    body.append(fbRow, field(t('note'), note), btn(t('save_note'), () => update({ note: note.value }), 'btn btn-sm btn-ghost'));
    return details;
  }

  async function viewAlerts(focusId) {
    const params = new URLSearchParams(sessionStorage.getItem('aman_alert_filter') || '');
    const list = el('div', { class: 'alert-list' });
    const summary = el('div', { class: 'sev-sum' }); let sevSel;
    let allRows = [];
    let unresOnly = sessionStorage.getItem('aman_alert_unres') === '1';
    const search = el('input', { type: 'search', class: 'alert-search', placeholder: t('search_alerts'), value: '', oninput: () => renderList() });
    // group rows by day (today / yesterday / earlier)
    const dayKey = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); const today = new Date(); today.setHours(0, 0, 0, 0); const diff = Math.round((today - d) / 86400000); return diff <= 0 ? 'today' : diff === 1 ? 'yesterday' : 'earlier'; };
    function renderList() {
      const q = (search.value || '').trim().toLowerCase();
      let rows = allRows;
      if (unresOnly) rows = rows.filter((a) => a.status !== 'resolved');
      if (q) rows = rows.filter((a) => { const ex = a.excerpt || {}; const hay = [childName(a.child_id), catLabel(a.category), a.platform, a.source, ex.domain, ex.device, ex.message && ex.message.text, ex.message && ex.message.sender].filter(Boolean).join(' ').toLowerCase(); return hay.includes(q); });
      if (!rows.length) { list.replaceChildren(el('div', { class: 'empty-state' }, ic(allRows.length ? 'search' : 'shieldCheck', 40), el('p', {}, allRows.length ? t('no_match') : t('no_alerts')))); return; }
      const groups = { today: [], yesterday: [], earlier: [] };
      for (const a of rows) groups[dayKey(a.created_at)].push(a);
      const out = [];
      for (const g of ['today', 'yesterday', 'earlier']) { if (!groups[g].length) continue; out.push(el('div', { class: 'day-sep' }, el('span', {}, t('grp_' + g)), el('em', {}, String(groups[g].length)))); for (const a of groups[g]) out.push(alertRow(a)); }
      list.replaceChildren(...out);
      if (focusId) list.querySelector('details[open]')?.scrollIntoView({ block: 'center' });
    }
    const load = async () => {
      sessionStorage.setItem('aman_alert_filter', params.toString());
      const rows = await api('GET', '/api/alerts?' + params.toString());
      allRows = rows;
      const cnt = { critical: 0, high: 0, medium: 0, low: 0 }; let fresh = 0;
      for (const a of rows) { if (cnt[a.severity] !== undefined) cnt[a.severity]++; if (a.status === 'new') fresh++; }
      summary.replaceChildren(
        el('div', { class: 'sev-sum-item total' }, el('b', {}, String(rows.length)), el('span', {}, t('alerts_shown')), fresh ? el('em', {}, `${fresh} ${t('st_new')}`) : null),
        ...['critical', 'high', 'medium', 'low'].map((k) => el('button', { type: 'button', class: `sev-sum-item sev-${k}` + (params.get('severity') === k ? ' on' : ''), onclick: () => { if (params.get('severity') === k) params.delete('severity'); else params.set('severity', k); sevSel.value = params.get('severity') || ''; load(); } },
          el('b', {}, String(cnt[k])), el('span', {}, t('sev_' + k)))));
      renderList();
    };
    const markAllSeen = async () => {
      const news = allRows.filter((a) => a.status === 'new');
      if (!news.length) { toast(t('all_seen_none'), 'ok'); return; }
      try { await Promise.all(news.map((a) => api('PATCH', '/api/alerts/' + a.id, { status: 'ack' }))); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); }
    };
    const toolbar = el('div', { class: 'alert-toolbar' },
      el('span', { class: 'as-search' }, ic('search', 16), search),
      el('button', { type: 'button', class: 'btn btn-sm' + (unresOnly ? ' btn-primary' : ' btn-ghost'), onclick: (ev) => { unresOnly = !unresOnly; sessionStorage.setItem('aman_alert_unres', unresOnly ? '1' : '0'); ev.currentTarget.className = 'btn btn-sm' + (unresOnly ? ' btn-primary' : ' btn-ghost'); renderList(); } }, ic('bell', 15), ' ', t('unresolved_only')),
      el('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: markAllSeen }, ic('eye', 15), ' ', t('mark_all_seen')));
    const sel = (name, options) => {
      const s = el('select', { onchange: (e) => { if (e.target.value) params.set(name, e.target.value); else params.delete(name); load(); } },
        el('option', { value: '' }, t('all')), options.map(([v, l]) => el('option', { value: v }, l)));
      s.value = params.get(name) || '';
      return s;
    };
    const filters = el('div', { class: 'filters' },
      field(t('children'), sel('child', S.children.map((c) => [c.id, c.name]))),
      field(t('severity'), (sevSel = sel('severity', ['critical', 'high', 'medium', 'low'].map((s) => [s, t('sev_' + s)])))),
      field(t('status'), sel('status', ['new', 'ack', 'resolved'].map((s) => [s, t('st_' + s)]))),
      field(t('category'), sel('category', Object.keys(S.meta.categories).map((c) => [c, catLabel(c)]))));
    // repeat-offender fingerprints (same account / link seen across children or over time)
    const offBox = el('div', {});
    api('GET', '/api/offenders').then(({ offenders }) => {
      if (!offenders.length) return;
      offBox.append(icard('fingerprint', t('offenders_title'),
        el('p', { class: 'muted small' }, t('offenders_help')),
        el('div', { class: 'offenders' }, offenders.slice(0, 12).map((o) => el('div', { class: 'offender' + (o.cross_child ? ' cross' : '') },
          el('span', { class: 'off-ic' }, ic(o.kind === 'link' ? 'globe' : 'user', 16)),
          el('div', { class: 'off-main' },
            el('b', { dir: 'ltr' }, o.label),
            el('span', { class: 'muted small' }, `${t('off_hits').replace('{n}', o.hits)}${o.platforms.length ? ' · ' + o.platforms.join(', ') : ''}`),
            o.trend ? el('span', { class: 'off-spark', title: t('off_trend') }, (() => { const mx = Math.max(1, ...o.trend); return o.trend.map((v) => el('i', { style: `height:${Math.round(3 + (v / mx) * 13)}px`, class: v ? 'on' : '' })); })(), o.rising ? el('em', { class: 'off-rising' }, '↑ ' + t('off_rising')) : null) : null,
            o.cross_child ? el('span', { class: 'off-cross' }, '⚠ ' + t('off_cross').replace('{n}', o.children) + (o.child_names.length ? ': ' + o.child_names.join('، ') : '')) : null),
          el('div', { class: 'off-side' }, sevBadge(o.worst_severity), el('code', { class: 'mono tiny' }, o.fingerprint),
            o.last_alert ? el('a', { class: 'btn btn-xs btn-ghost', href: '#/alerts/' + o.last_alert }, t('view')) : null))))));
    }).catch(() => {});
    await load();
    return el('div', { class: 'stack' }, summary, offBox, card(null, el('div', { class: 'stack-sm' }, toolbar, filters)), list);
  }

  // ─── official incident report (print → PDF, for eCrime / police) ───
  // ─── Family emergency screen: SOS + location + concerning activity in one place ───
  async function viewEmergency() {
    const e = await api('GET', '/api/emergency');
    const mapLink = (loc) => `https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=17/${loc.lat}/${loc.lng}`;
    const act = async (id) => { try { await api('PATCH', '/api/alerts/' + id, { status: 'resolved' }); toast(t('saved'), 'ok'); render(); } catch (err) { toast(errMsg(err), 'warn'); } };
    const evCard = (ev) => el('section', { class: 'card emg-card' + (ev.status !== 'resolved' ? ' open' : '') },
      el('div', { class: 'emg-head' },
        el('span', { class: 'avatar big' }, ev.child?.avatar || '🙂'),
        el('div', {}, el('h2', {}, `${ev.child?.name || '—'}`), el('span', { class: 'muted' }, ic('clock', 14), ' ', fmtTime(ev.created_at), ' · ', t('st_' + ev.status))),
        ev.status !== 'resolved' ? el('span', { class: 'emg-live' }, t('emg_open')) : null),
      ev.message ? el('p', { class: 'emg-msg' }, '“', ev.message, '”') : null,
      ev.location ? el('div', { class: 'emg-loc' }, ic('pin', 16), el('a', { href: mapLink(ev.location), target: '_blank', rel: 'noopener' }, t('emg_open_map')), el('span', { class: 'muted small' }, ` ${ev.location.lat.toFixed(5)}, ${ev.location.lng.toFixed(5)}${ev.location.accuracy ? ` · ±${Math.round(ev.location.accuracy)}m` : ''}`)) : el('p', { class: 'muted small' }, ic('pin', 14), ' ', t('emg_no_loc')),
      ev.recent.length ? el('div', { class: 'emg-recent' }, el('h3', {}, t('emg_recent')), el('ul', {}, ev.recent.map((a) => el('li', {}, sevBadge(a.severity), ' ', catLabel(a.category), ' · ', ago(a.created_at), ' ', el('a', { href: '#/alerts/' + a.id, class: 'small' }, t('view')))))) : null,
      el('div', { class: 'row gap wrap' },
        el('a', { class: 'btn btn-primary', href: '#/incident/' + ev.id }, ic('file', 16), t('make_report')),
        ev.status !== 'resolved' ? btn(t('mark_reviewed'), () => act(ev.id), 'btn', 'check') : null));
    return el('div', { class: 'stack' },
      el('section', { class: 'card emg-top' + (e.open ? ' active' : '') },
        el('h1', {}, ic('shieldAlert', 24), ' ', t('emg_title')),
        el('p', { class: 'muted' }, e.open ? t('emg_sub_open').replace('{n}', e.open) : t('emg_sub_none')),
        el('div', { class: 'row gap wrap' }, e.helplines.map((x) => el('a', { class: 'btn btn-sm', href: 'tel:' + x.number }, ic('phoneCall', 14), x.number)))),
      ...(e.events.length ? e.events.map(evCard) : [el('p', { class: 'muted center' }, t('emg_none'))]));
  }

  async function viewIncident(id) {
    let d;
    try { d = await api('GET', '/api/alerts/' + Number(id) + '/report'); }
    catch (e) { return card(null, el('p', { class: 'muted' }, errMsg(e)), el('a', { class: 'btn', href: '#/alerts' }, t('back'))); }
    const a = d.alert;
    const kv = (k, v) => v ? el('tr', {}, el('th', {}, k), el('td', {}, v)) : null;
    const ex = a.excerpt || {};
    const suspect = ex.message && ex.message.sender && !['mic', 'audio'].includes(ex.message.sender) ? ex.message.sender : null;
    const reasons = (a.reasons || []).filter((r) => !['llm', 'escalation'].includes(r.id));
    const esc = (a.reasons || []).find((r) => r.id === 'escalation');
    return el('div', { class: 'stack incident' },
      el('div', { class: 'row gap no-print wrap' },
        el('a', { class: 'btn btn-ghost', href: '#/alerts/' + a.id }, ic('chevron', 16), t('back')),
        btn(t('print') + ' / PDF', () => window.print(), 'btn btn-primary', 'printer'),
        btn(t('inc_submission'), () => {
          const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob); const link = el('a', { href: url, download: d.case_ref + '.json' });
          document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, 'btn', 'download')),
      el('section', { class: 'card report incident-doc' },
        el('div', { class: 'inc-head' },
          el('div', {}, el('h2', {}, ic('shield', 20), ' ', t('inc_title')), el('p', { class: 'muted' }, t('inc_sub'))),
          el('div', { class: 'inc-ref' }, el('code', { class: 'mono' }, d.case_ref))),
        el('table', { class: 'inc-table' }, el('tbody', {},
          kv(t('inc_case'), el('code', { class: 'mono' }, d.case_ref)),
          kv(t('inc_generated'), `${fmtTime(d.generated_at)} — ${d.by}`),
          kv(t('inc_when'), fmtTime(a.created_at)),
          kv(t('children'), a.child_id ? childName(a.child_id) : '—'),
          kv(t('inc_platform'), a.platform || a.source),
          kv(t('category'), catLabel(a.category)),
          kv(t('severity'), sevBadge(a.severity)),
          kv(t('inc_score'), Math.round((a.score || 0) * 100) + '%'),
          suspect ? kv(t('inc_suspect'), el('b', { dir: 'ltr' }, suspect)) : null,
          a.location ? kv(t('location'), `${a.location.lat?.toFixed?.(5)}, ${a.location.lng?.toFixed?.(5)}`) : null,
          d.region ? kv(t('inc_region'), d.region) : null,
          d.log_integrity ? kv(t('inc_integrity'), d.log_integrity.verified ? el('span', { class: 'ok' }, '✓ ' + t('audit_ok').replace('{n}', d.log_integrity.entries)) : el('span', { class: 'err' }, '✗ ' + t('audit_broken'))) : null,
          kv(t('status'), t('st_' + a.status)))),
        reasons.length ? el('div', {}, el('h4', {}, t('why')), el('ul', { class: 'reasons' }, reasons.map((r) => el('li', {}, L(r) || r.id)))) : null,
        esc ? el('div', { class: 'advice' }, el('strong', {}, '⏫ '), L(esc)) : null,
        a.ai ? el('div', {}, el('h4', {}, t('llm_opinion')), el('p', {}, `${catLabel(a.ai.category)} · ${Math.round((a.ai.risk || 0) * 100)}% — `, S.lang === 'ar' ? a.ai.explanation_ar : a.ai.explanation_en)) : null,
        ex.message ? el('div', {}, el('h4', {}, t('excerpt')), el('div', { class: 'inc-evidence' }, (ex.context || []).map((c) => el('p', { class: 'muted small' }, c)), el('p', {}, suspect ? el('b', {}, suspect + ': ') : null, ex.message.text))) : null,
        ex.domain ? el('div', {}, el('h4', {}, t('excerpt')), el('p', {}, el('code', { class: 'mono' }, ex.domain))) : null,
        el('p', { class: 'inc-foot muted small' }, t('inc_foot'))));
  }

  // ─── proposal / impact page (ideas 6-9: metrics, roadmap, legal, study) ───
  // ─── Family digital charter: a shared agreement parent + child both sign ───
  async function viewCharter() {
    const c = await api('GET', '/api/charter');
    const clauses = () => (S.lang === 'ar' ? c.clauses_ar : c.clauses_en) || c.clauses_ar || [];
    const signRow = (s) => el('li', { class: 'sign-row' },
      el('span', {}, ic(s.role === 'parent' ? 'user' : 'users', 16), ' ', s.name, el('span', { class: 'muted small' }, ' · ' + t(s.role === 'parent' ? 'role_parent' : 'role_child'))),
      s.signed_at ? el('span', { class: 'ok small' }, '✓ ' + t('signed') + ' · ' + fmtTime(s.signed_at)) : el('span', { class: 'muted small' }, t('not_signed')));
    const editor = el('textarea', { class: 'charter-edit', rows: 8, style: 'display:none' }, clauses().join('\n'));
    const body = el('div', { class: 'charter-clauses' }, el('ol', {}, clauses().map((x) => el('li', {}, x))));
    const save = btn(t('save'), async () => {
      const arr = editor.value.split('\n').map((x) => x.trim()).filter(Boolean);
      const payload = S.lang === 'ar' ? { clauses_ar: arr } : { clauses_en: arr };
      try { await api('PUT', '/api/charter', payload); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); }
    }, 'btn btn-primary', 'check');
    save.style.display = 'none';
    const toggleEdit = () => { const on = editor.style.display === 'none'; editor.style.display = on ? 'block' : 'none'; body.style.display = on ? 'none' : 'block'; save.style.display = on ? 'inline-flex' : 'none'; };
    return el('div', { class: 'stack' },
      icard('handshake', t('charter_title'),
        el('p', { class: 'muted' }, t('charter_help')),
        body, editor,
        c.updated_at ? el('p', { class: 'muted small' }, t('charter_updated') + ' · ' + fmtTime(c.updated_at)) : null,
        el('div', { class: 'row gap wrap' },
          btn(t('charter_sign_me'), async () => { try { await api('POST', '/api/charter/sign'); toast(t('charter_signed'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-primary', 'check'),
          btn(t('charter_edit'), toggleEdit, 'btn btn-ghost', 'sliders'), save)),
      card(t('charter_signers'), el('ul', { class: 'sign-list' }, c.signers.map(signRow))));
  }

  async function viewPitch() {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    let m = {};
    try { m = await api('GET', '/api/impact'); } catch { /* empty */ }
    const pct = (x) => (x == null ? '—' : Math.round(x * 100) + '%');
    const dur = (ms) => { if (ms == null) return '—'; const s = Math.round(ms / 1000); return s < 90 ? s + 's' : Math.round(s / 60) + 'm'; };
    const kpi = (icn, val, label, sub) => el('div', { class: 'kpi' }, el('span', { class: 'kpi-ic' }, ic(icn, 20)), el('b', {}, String(val)), el('span', { class: 'kpi-l' }, label), sub ? el('small', { class: 'muted' }, sub) : null);
    const kpis = el('div', { class: 'pitch-kpis' },
      kpi('check', pct(m.precision), P('دقة التنبيهات', 'Alert precision'), P(`${m.true_positive || 0} صحيح / ${m.false_positive || 0} خاطئ`, `${m.true_positive || 0} true / ${m.false_positive || 0} false`)),
      kpi('clock', dur(m.median_response_ms), P('زمن استجابة ولي الأمر', 'Parent response time'), P('الوسيط', 'median')),
      kpi('wifi', pct(m.coverage), P('تغطية الأجهزة', 'Device coverage'), `${m.devices_protected || 0}/${m.devices_seen || 0}`),
      kpi('bell', m.alerts_total || 0, P('إجمالي التنبيهات', 'Total alerts'), P(`${m.resolved || 0} تمت معالجتها`, `${m.resolved || 0} resolved`)),
      kpi('alert', m.escalations || 0, P('تنبيهات مُصعّدة', 'Escalated alerts')),
      kpi('scan', (m.analyzed || 0).toLocaleString(), P('رسائل حُلّلت', 'Messages analysed')),
      kpi('globe', (m.dns_blocked || 0).toLocaleString(), P('مواقع محظورة', 'Sites blocked')),
      kpi('users', m.children || 0, P('أطفال محميّون', 'Children protected'), m.days_active ? P(`${m.days_active} يوم تشغيل`, `${m.days_active} days live`) : null));

    const phase = (n, title, body) => el('div', { class: 'road-step' }, el('span', { class: 'road-n' }, String(n)), el('div', {}, el('b', {}, title), el('p', { class: 'muted small' }, body)));
    const roadmap = card(P('خارطة طريق التوسّع', 'Expansion roadmap'),
      el('div', { class: 'roadmap' },
        phase(1, P('المنزل (الحالي)', 'Home (current)'), P('تجربة في منزل واحد: حماية الشبكة، التحليل، التنبيهات، الحراسة الصوتية.', 'Single-home pilot: network protection, analysis, alerts, audio guard.')),
        phase(2, P('الحيّ / المجمّع', 'Neighborhood / compound'), P('عدة منازل بلوحة لكل أسرة، وتقارير مجمّعة بلا بيانات شخصية.', 'Several homes, a dashboard per family, aggregate reports with no personal data.')),
        phase(3, P('المدرسة', 'School'), P('حماية شبكة المدرسة، تنبيه المرشد الطلابي، تكامل مع سياسات الوزارة.', 'School-network protection, counselor alerts, alignment with ministry policy.')),
        phase(4, P('وطني', 'National'), P('منصة وطنية اختيارية للأسر، مع إشراف جهة مختصة ومعايير خصوصية موحّدة.', 'An opt-in national platform for families, with oversight and unified privacy standards.'))));

    const techRoadmap = card(P('تحسينات تقنية مخطّطة', 'Planned technical enhancements'),
      el('p', { class: 'muted small' }, P('بنود أمنية مؤجّلة بشكل مدروس، تُنفَّذ بعد مرحلة التجربة مع ترحيل بيانات آمن:', 'Security items deliberately deferred to after the pilot, to be delivered with a safe data migration:')),
      el('div', { class: 'roadmap' },
        phase('○', P('ربط التشفير بهوية السجل (AAD لكل صف)', 'Per-row encryption binding (row-level AAD)'),
          P('تقييد كل حقل مشفّر بهوية صفه، لمنع أي إعادة استخدام للبيانات المشفّرة بين الصفوف. يتطلب ترحيلاً لإعادة تشفير البيانات الحالية دون فقدانها.', 'Bind each encrypted field to its own row identity, preventing any reuse of ciphertext across rows. Requires a migration that re-encrypts existing data without loss.')),
        phase('○', P('فصل الإعدادات لكل أسرة', 'Per-family settings isolation'),
          P('جعل إعدادات التنبيه والبوابة مستقلة لكل أسرة بدل الإعداد العام — أساس مرحلة "عدة منازل" (المرحلة ٢ و٤).', 'Make alerting and portal settings independent per family instead of global — the foundation for the multi-home phases (2 and 4).')),
        phase('○', P('نسخة سجل تدقيق خارج الجهاز', 'Off-device audit replica'),
          P('بثّ سجل التدقيق الموقّع إلى تخزين خارجي للقراءة فقط، ليصبح حذف السجلات محلياً قابلاً للكشف من طرف ثالث.', 'Stream the signed audit log to append-only off-device storage, so local deletion is detectable by a third party.'))));

    const law = (name, how) => el('tr', {}, el('th', {}, name), el('td', {}, how));
    const compliance = el('section', { class: 'card' }, el('h3', {}, ic('shield', 18), ' ', P('التوافق القانوني (الإمارات)', 'Legal compliance (UAE)')),
      el('table', { class: 'inc-table' }, el('tbody', {},
        law(P('قانون مكافحة الجرائم الإلكترونية', 'Cybercrime Law'), P('لا تسجيل خفيّ ولا تنصّت: كل استماع ظاهر وبموافقة، وشريط أحمر دائم.', 'No covert recording or interception: all listening is visible and consented, with a permanent red banner.')),
        law(P('حماية البيانات الشخصية', 'Personal Data Protection'), P('كل البيانات تبقى داخل المنزل ومشفّرة (AES-256)، ولا تُرسل لأي جهة خارجية.', 'All data stays inside the home, encrypted (AES-256); nothing is sent to any external party.')),
        law(P('حقوق الطفل (قانون وديمة)', "Child Rights (Wadeema's Law)"), P('الحماية مشروحة للطفل حسب عمره، وله زر استغاثة وزر "أبغى أتكلم".', 'Protection is explained to the child by age; the child has an SOS and an "I want to talk" button.')),
        law(P('تشفير التطبيقات', 'App encryption'), P('لا يُكسر تشفير واتساب/سناب ولا تُتجاوز صلاحيات النظام إطلاقاً.', 'WhatsApp/Snap encryption is never broken and OS permissions are never bypassed.')))));

    // Accreditation / standards readiness (idea 4) — self-assessment, honestly labelled as not yet certified
    const std = (name, how) => el('tr', {}, el('th', {}, name), el('td', {}, how));
    const accreditation = el('section', { class: 'card' }, el('h3', {}, ic('shield', 18), ' ', P('الجاهزية للمعايير والاعتماد', 'Standards & accreditation readiness')),
      el('p', { class: 'muted small' }, P('تقييم ذاتي للجاهزية — ليس شهادة اعتماد. يوضّح انسجام التصميم مع المعايير الرئيسية استعداداً لمراجعة جهة مختصة.', 'A self-assessment of readiness — not a certificate. It shows how the design aligns with key standards, ready for review by a competent body.')),
      el('table', { class: 'inc-table' }, el('tbody', {},
        std(P('حماية البيانات (قانون الإمارات PDPL)', 'Data protection (UAE PDPL)'), P('تقليل البيانات، التشفير، الاحتفاظ المحدود، والمعالجة محلياً.', 'Data minimisation, encryption, limited retention, local processing.')),
        std(P('أمن المعلومات (ISO 27001 / NESA)', 'Information security (ISO 27001 / NESA)'), P('تشفير عند التخزين، سجل تدقيق مختوم، صلاحيات حسب الدور.', 'Encryption at rest, a tamper-evident audit log, role-based access.')),
        std(P('سلامة الطفل الرقمية', 'Child digital safety'), P('شفافية مع الطفل، موافقة ظاهرة، وقرار بشري دائماً.', 'Transparency with the child, visible consent, always a human decision.')),
        std(P('إمكانية التدقiق', 'Auditability'), P('سجل قرارات وبلاغات موقّعة زمنياً قابلة للتحقق.', 'A verifiable, time-stamped decision and incident log.')))));

    // Cost & impact model (idea 3) — illustrative, clearly labelled as an estimate
    const costRow = (k, v) => el('div', { class: 'kv' }, el('span', { class: 'muted' }, k), el('strong', {}, v));
    const costImpact = card(P('التكلفة والأثر (نموذج تقديري)', 'Cost & impact (illustrative model)'),
      el('p', { class: 'muted small' }, P('أرقام تقديرية للتوضيح فقط — تعتمد النشر على أجهزة متوفرة في المنزل (جهاز صغير أو راوتر)، بدون اشتراكات سحابية لأن كل المعالجة محلية.', 'Illustrative figures only — deployment reuses hardware already in the home (a small box or the router), with no cloud subscriptions since all processing is local.')),
      el('div', { class: 'kv-grid' },
        costRow(P('تكلفة لكل منزل (جهاز + إعداد)', 'Per-home (device + setup)'), P('~ منخفضة؛ تُعيد استخدام جهاز موجود', '~ low; reuses an existing device')),
        costRow(P('تكلفة تشغيل شهرية', 'Monthly running cost'), P('≈ 0 (لا سحابة، لا اشتراك)', '≈ 0 (no cloud, no subscription)')),
        costRow(P('البيانات الخارجة', 'Data leaving the home'), P('لا شيء', 'None')),
        costRow(P('الأثر المتوقع', 'Expected impact'), P('حجب المحتوى الضار + كشف مبكر للاستدراج والتنمر', 'Harmful-content blocking + early grooming/bullying detection'))),
      el('p', { class: 'muted small' }, P('التوسّع لعدد منازل N يضرب التكلفة الخطية تقريباً بـ N، بدون تكلفة سحابية مركزية.', 'Scaling to N homes multiplies the roughly-linear cost by N, with no central cloud cost.')));

    const notDo = card(P('ما لا يفعله النظام عمداً', 'What the system deliberately does not do'),
      el('ul', { class: 'reasons' }, [
        P('لا تسجيل صوت خفيّ على أجهزة الأطفال.', 'No covert audio recording on children\u2019s devices.'),
        P('لا قراءة للرسائل المشفّرة في واتساب أو سناب.', 'No reading of encrypted WhatsApp/Snap messages.'),
        P('لا رفع لأي محتوى إلى خوادم خارجية.', 'No upload of any content to external servers.'),
        P('القرار النهائي دائماً بشري — النظام ينبّه فقط.', 'The final decision is always human — the system only alerts.'),
      ].map((x) => el('li', {}, x))));

    const study = async () => {
      try {
        const data = await api('GET', '/api/impact/study');
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = el('a', { href: URL.createObjectURL(blob), download: 'aman-study.json' });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast(t('saved'), 'ok');
      } catch (e) { toast(errMsg(e), 'warn'); }
    };
    const agencyExport = async () => {
      try {
        const data = await api('GET', '/api/export/agency');
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = el('a', { href: URL.createObjectURL(blob), download: 'aman-agency-bundle.json' });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast(t('saved'), 'ok');
      } catch (e) { toast(errMsg(e), 'warn'); }
    };
    // national-rollup concept (honest: this home's numbers as a single anonymized sample)
    const nationalBox = el('div', {});
    api('GET', '/api/impact/national').then((n) => {
      const cats = Object.entries(n.threat_index || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const mx = Math.max(1, ...cats.map(([, v]) => v));
      nationalBox.append(el('section', { class: 'card national' },
        el('h3', {}, ic('globe', 18), ' ', P('رؤية وطنية (نموذج توضيحي)', 'National view (concept)')),
        el('p', { class: 'muted small' }, P(n.note_ar, n.note_en)),
        el('div', { class: 'natl-meta' },
          el('span', { class: 'pill' }, P('منازل مساهِمة', 'Homes contributing') + ': ' + n.homes_contributing),
          n.region ? el('span', { class: 'pill' }, P('المنطقة', 'Region') + ': ' + n.region) : null,
          el('span', { class: 'pill' }, P('تنبيهات خطيرة', 'Serious alerts') + ': ' + n.serious)),
        cats.length ? el('div', { class: 'natl-bars' }, cats.map(([c, v]) => el('div', { class: 'natl-bar' },
          el('span', { class: 'natl-label' }, catLabel(c)),
          el('span', { class: 'natl-track' }, el('i', { style: `width:${Math.round((v / mx) * 100)}%` })),
          el('b', {}, String(v))))) : el('p', { class: 'muted' }, P('لا توجد بيانات كافية بعد.', 'Not enough data yet.'))));
    }).catch(() => {});
    return el('div', { class: 'stack pitch' },
      el('div', { class: 'row gap wrap no-print' },
        btn(P('تصدير دراسة مجهّلة (JSON)', 'Export anonymized study (JSON)'), study, 'btn btn-ghost', 'download'),
        btn(P('حزمة للجهات (JSON)', 'Agency bundle (JSON)'), agencyExport, 'btn btn-ghost', 'download'),
        el('a', { class: 'btn btn-primary', href: BASE + '/api/impact/report.html', target: '_blank', rel: 'noopener' }, ic('printer', 16), ' ', t('print') + ' / PDF')),
      el('section', { class: 'card pitch-head' }, el('h2', {}, ic('shield', 22), ' ', P('أمان — مؤشر الأثر والمقترح', 'AMAN — impact & proposal')),
        el('p', { class: 'muted' }, P('أرقام فعلية من التجربة المنزلية الحالية. البيانات التفصيلية تبقى داخل المنزل؛ هذه الصفحة تعرض مجاميع فقط.', 'Live figures from the current home pilot. Detailed data stays in the home; this page shows aggregates only.'))),
      el('div', { class: 'row gap wrap no-print' },
        btn(P('سجل القرارات', 'Decision log'), () => go('#/decisions'), 'btn btn-ghost', 'list'),
        btn(P('وضع المدرسة', 'School mode'), () => go('#/school'), 'btn btn-ghost', 'home')),
      card(P('مؤشرات الأثر', 'Impact metrics'), kpis),
      nationalBox, roadmap, techRoadmap, costImpact, compliance, accreditation, notDo);
  }

  // Presentation screen (idea 2): a few big live tiles for a projector; refreshes itself.
  // Labels + fix-hints for the pre-presentation readiness check (keyed by check id)
  const READY = {
    server: { ar: 'الخادم يعمل', en: 'Server running' },
    dns: { ar: 'حماية الشبكة (DNS) تعمل', en: 'Network protection (DNS) running', hint: { ar: 'شغّل سكربت DNS على اللابتوب.', en: 'Run the DNS script on the laptop.' } },
    blocklist: { ar: 'قائمة الحظر محمّلة', en: 'Blocklist loaded', hint: { ar: 'تأكد من ملف config/blocklist.txt.', en: 'Check config/blocklist.txt.' } },
    children: { ar: 'يوجد طفل واحد على الأقل', en: 'At least one child', hint: { ar: 'أضف طفلاً من صفحة الأطفال.', en: 'Add a child from the Children page.' } },
    demo: { ar: 'بيانات العرض مفعّلة', en: 'Demo data active', hint: { ar: 'فعّلها من الإعدادات ← وضع العرض قبل الشرح.', en: 'Enable it in Settings → Demo mode before presenting.' } },
    ai: { ar: 'الذكاء الاصطناعي المحلي متصل', en: 'Local AI reachable', hint: { ar: 'اختياري — النظام يعمل بالقواعد بدونه.', en: 'Optional — rules engine works without it.' } },
    feeds: { ar: 'قوائم التهديدات محدّثة', en: 'Threat feeds updated', hint: { ar: 'حدّثها من الشبكة ← حارس الشبكة.', en: 'Update from Network → Net guard.' } },
    whisper: { ar: 'تحويل الصوت لنص (Whisper)', en: 'Speech-to-text (Whisper)', hint: { ar: 'اختياري — للاستماع المباشر.', en: 'Optional — for live listening.' } },
    image_model: { ar: 'نموذج فحص الصور', en: 'Image-check model', hint: { ar: 'اختياري — يحتاج نموذجاً محلياً.', en: 'Optional — needs a local model.' } },
    deepfake_model: { ar: 'كاشف التزييف الصوتي', en: 'Deepfake detector', hint: { ar: 'اختياري — يحتاج نموذجاً محلياً.', en: 'Optional — needs a local model.' } },
    push: { ar: 'إشعارات الجوال', en: 'Phone notifications', hint: { ar: 'اختياري — اربط تيليجرام أو ntfy.', en: 'Optional — connect Telegram or ntfy.' } },
  };
  // Self-test check labels (Batch 4.1)
  const SELFTEST = {
    db_rw: { ar: 'قاعدة البيانات (قراءة/كتابة)', en: 'Database read/write' },
    encryption: { ar: 'التشفير (AES-256-GCM)', en: 'Encryption (AES-256-GCM)' },
    detector: { ar: 'كشف الخطر', en: 'Risk detection' },
    detector_benign: { ar: 'عدم الإنذار الكاذب', en: 'No false alarm' },
    blocklist: { ar: 'قائمة الحظر', en: 'Blocklist' },
    dns: { ar: 'حماية الشبكة (DNS)', en: 'Network protection (DNS)' },
    backup: { ar: 'النسخ الاحتياطي', en: 'Backup' },
  };
  async function readinessCard() {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    let r;
    try { r = await api('GET', '/api/readiness'); } catch { return null; }
    const mark = { ok: '✓', warn: '○', todo: '!' };
    const row = (c) => el('li', { class: 'ready-row sev-' + c.severity },
      el('span', { class: 'ready-mark' }, mark[c.severity]),
      el('div', {}, el('b', {}, P(READY[c.id]?.ar || c.id, READY[c.id]?.en || c.id)),
        !c.ok && READY[c.id]?.hint ? el('div', { class: 'muted small' }, L(READY[c.id].hint)) : null));
    const head = r.ready
      ? el('div', { class: 'ready-banner ok' }, ic('check', 18), ' ', P('جاهز للعرض', 'Ready to present'))
      : el('div', { class: 'ready-banner warn' }, ic('alert', 18), ' ', P(`ينقصك ${r.todo} عنصر أساسي`, `${r.todo} required item(s) missing`));
    return card(P('فحص الجاهزية قبل العرض', 'Pre-presentation readiness'), head,
      el('ul', { class: 'ready-list' }, r.checks.map(row)),
      el('p', { class: 'muted small' }, P('الإصدار ' + r.version + ' · العناصر الاختيارية (○) لا تمنع العرض.', 'Version ' + r.version + ' · optional items (○) do not block the demo.')));
  }

  async function viewPresent() {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    let m = {}; let dash = {}; let ready = null;
    try { [m, dash, ready] = await Promise.all([api('GET', '/api/impact'), api('GET', '/api/dashboard'), readinessCard()]); } catch { /* empty */ }
    const pct = (x) => (x == null ? '—' : Math.round(x * 100) + '%');
    const open = dash.totals?.open || 0;
    const big = (icn, val, label, cls) => el('div', { class: 'big-tile' + (cls ? ' ' + cls : '') },
      el('span', { class: 'big-ic' }, ic(icn, 28)), el('b', { class: 'big-val' }, String(val)), el('span', { class: 'big-l' }, label));
    const grid = el('div', { class: 'present-grid' },
      big('wifi', `${m.devices_protected || 0}/${m.devices_seen || 0}`, P('أجهزة محمية', 'Protected devices'), 'ok'),
      big('bell', open, P('تنبيهات مفتوحة', 'Open alerts'), open ? 'warn' : 'ok'),
      big('check', pct(m.precision), P('دقة التنبيهات', 'Alert precision')),
      big('users', m.children || 0, P('أطفال محميّون', 'Children protected')),
      big('scan', (m.analyzed || 0).toLocaleString(), P('رسائل حُلّلت', 'Messages analysed')),
      big('globe', (m.dns_blocked || 0).toLocaleString(), P('مواقع محظورة', 'Sites blocked')));
    // auto-refresh every 15 s while this screen is open
    if (window._presentTimer) clearInterval(window._presentTimer);
    window._presentTimer = setInterval(() => { if (location.hash.includes('present')) render(); else clearInterval(window._presentTimer); }, 15000);
    return el('div', { class: 'stack present' },
      el('div', { class: 'present-head' }, el('span', { class: 'logo-dot' }, 'أمان'),
        el('h1', {}, P('مركز حماية العائلة — مباشر', 'Family protection center — live')),
        el('span', { class: 'live-dot' }, '● ', P('مباشر', 'live'))),
      grid, ready);
  }

  // Decision log (idea 4): proof the human decides — the parent actions from the audit trail.
  async function viewDecisions() {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    let rows = [];
    try { rows = await api('GET', '/api/decisions'); } catch { /* empty */ }
    const body = rows.length ? el('ul', { class: 'decision-list' }, rows.map((r) => el('li', { class: 'decision' },
      el('span', { class: 'dec-ic' }, ic('check', 16)),
      el('div', {}, el('b', {}, L(r.label || { ar: r.action, en: r.action })), r.detail ? el('span', { class: 'muted small' }, ' — ' + r.detail) : null,
        el('div', { class: 'muted small' }, (r.by ? r.by + ' · ' : '') + ago(r.at)))))) : el('p', { class: 'muted' }, P('لا توجد قرارات مسجّلة بعد.', 'No decisions recorded yet.'));
    return el('div', { class: 'stack' },
      card(P('سجل القرارات', 'Decision log'),
        el('p', { class: 'muted small' }, P('كل إجراء يتخذه ولي الأمر مسجّل — دليل أن القرار بشري دائماً، لا آلي. يبقى داخل المنزل.', 'Every parent action is logged — evidence that the decision is always human, not automated. It stays in the home.')),
        body));
  }

  // School mode (idea 5): how AMAN maps onto a school network — informational, supports the roadmap.
  async function viewSchool() {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    const row = (icn, ar, en, dar, den) => el('div', { class: 'feat-row' }, el('span', { class: 'feat-ic' }, ic(icn, 20)),
      el('div', {}, el('b', {}, P(ar, en)), el('p', { class: 'muted small' }, P(dar, den))));
    return el('div', { class: 'stack' },
      el('section', { class: 'card pitch-head' }, el('h2', {}, ic('home', 22), ' ', P('وضع المدرسة (تصوّر)', 'School mode (concept)')),
        el('p', { class: 'muted' }, P('نفس تقنية أمان مطبّقة على شبكة مدرسة — نموذج يوضّح المرحلة الثالثة من خارطة الطريق. ليس مفعّلاً في هذه التجربة المنزلية.', 'The same AMAN technology applied to a school network — a model of roadmap phase 3. Not active in this home pilot.'))),
      card(P('كيف ينطبق على المدرسة', 'How it maps to a school'),
        row('wifi', 'حماية شبكة المدرسة', 'School-network protection', 'كل أجهزة المدرسة تمر عبر أمان: حظر المحتوى الضار والبحث الآمن إجبارياً.', 'All school devices pass through AMAN: harmful-content blocking and enforced safe search.'),
        row('bell', 'تنبيه المرشد الطلابي', 'Counselor alerts', 'التنبيهات الخطيرة تصل للمرشد المختص بدل ولي الأمر، ضمن صلاحياته.', 'Serious alerts reach the school counselor instead of a parent, within their mandate.'),
        row('chart', 'تقارير مجمّعة بلا هوية', 'Anonymized aggregate reports', 'لوحة للإدارة تعرض اتجاهات المخاطر دون كشف هوية أي طالب.', 'An admin dashboard shows risk trends without identifying any student.'),
        row('shield', 'مواءمة سياسات الوزارة', 'Alignment with ministry policy', 'قوائم الحظر والفئات العمرية تتبع معايير موحّدة تحدّدها الجهة.', 'Block lists and age bands follow unified standards set by the authority.'),
        row('handshake', 'موافقة وشفافية', 'Consent & transparency', 'الطلاب وأولياء الأمور يُعلَمون، ولا تسجيل خفيّ ولا كسر تشفير.', 'Students and parents are informed; no covert recording or encryption breaking.')));
  }

  // ─── children ────────────────────────────────────────────────
  const AVATARS = ['🙂', '👦', '👧', '🧒', '🦁', '🐱', '🐼', '🦊', '🚀', '⚽', '🎮', '🌟'];
  function childForm(onDone, existing) {
    const f = el('form', { class: 'form grid-form', onsubmit: async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      if (existing && !d.pin) delete d.pin;
      d.age = Number(d.age);
      try { await (existing ? api('PATCH', '/api/children/' + existing.id, d) : api('POST', '/api/children', d)); toast(t('saved'), 'ok'); onDone(); } catch (err) { toast(errMsg(err), 'warn'); }
    } },
    field(t('name'), el('input', { name: 'name', required: true, maxlength: 60, value: existing?.name })),
    existing ? null : field(t('username'), el('input', { name: 'username', required: true, pattern: '[a-zA-Z0-9_.-]{2,30}', autocapitalize: 'none' })),
    field(existing ? t('reset_pin') : t('pin'), el('input', { name: 'pin', inputmode: 'numeric', pattern: '[0-9]{6,8}', minlength: 6, maxlength: 8, required: !existing, type: 'password', autocomplete: 'new-password' })),
    field(t('age'), el('input', { name: 'age', type: 'number', min: 3, max: 17, required: true, value: existing?.age })),
    field(t('sensitivity'), (() => { const s = el('select', { name: 'sensitivity' }, ['balanced', 'high', 'low'].map((v) => el('option', { value: v }, t('sens_' + v)))); s.value = existing?.sensitivity || 'balanced'; return s; })()),
    field(t('avatar'), (() => { const s = el('select', { name: 'avatar' }, AVATARS.map((a) => el('option', { value: a }, a))); s.value = existing?.avatar || '🙂'; return s; })()),
    el('div', { class: 'form-actions' }, el('button', { class: 'btn btn-primary', type: 'submit' }, existing ? t('save') : t('add_child'))));
    return f;
  }

  async function viewChildren() {
    const fam = await api('GET', '/api/me');
    return el('div', { class: 'stack' },
      card(t('family_code_label'), el('p', { class: 'family-code' }, el('code', { class: 'mono big' }, fam.family.family_code), ' ', btn(t('copy'), () => { navigator.clipboard?.writeText(fam.family.family_code); toast(t('copied'), 'ok'); }, 'btn btn-sm btn-ghost')), el('p', { class: 'muted' }, t('child_login_info'))),
      card(t('children'), S.children.length ? el('div', { class: 'child-grid' }, S.children.map((c) => el('a', { class: 'child-card', href: '#/child/' + c.id }, el('div', { class: 'avatar' }, c.avatar), el('div', { class: 'child-meta' }, el('strong', {}, c.name), el('small', {}, `@${c.username} · ${c.age} ${t('years')} · ${t('sensitivity')}: ${t('sens_' + c.sensitivity)}`))))) : el('p', { class: 'muted' }, t('no_children'))),
      card(t('add_child'), childForm(() => render())));
  }

  async function viewChild(id) {
    const c = S.children.find((x) => String(x.id) === String(id));
    if (!c) return el('p', {}, '404');
    const [alerts, devices] = await Promise.all([api('GET', '/api/alerts?child=' + c.id + '&limit=50'), api('GET', '/api/devices')]);
    const myDevices = devices.filter((d) => d.child_id === c.id);
    const band = c.age <= 8 ? 'young' : c.age <= 12 ? 'mid' : 'teen';
    const n = band === 'young' ? 3 : 4;
    return el('div', { class: 'stack' },
      el('div', { class: 'child-header card' }, el('div', { class: 'avatar big' }, c.avatar), el('div', {}, el('h2', {}, c.name), el('p', { class: 'muted' }, `@${c.username} · ${c.age} ${t('years')}`))),
      el('div', { class: 'grid-2' },
        card(t('edit'), childForm(() => render(), c), el('hr'), btn(t('delete'), async () => { if (confirm(t('delete_child_confirm'))) { await api('DELETE', '/api/children/' + c.id); go('#/children'); } }, 'btn btn-danger btn-sm', 'trash')),
        card(t('how_protects'), el('p', { class: 'muted' }, t('child_view_note')), el('ul', { class: 'kid-list' }, Array.from({ length: n }, (_, i) => el('li', {}, t(`kid_${band}_${i + 1}`)))),
          el('h3', {}, t('devices')), myDevices.length ? el('ul', {}, myDevices.map((d) => el('li', {}, `${d.name} (${d.kind}) ${d.ip ? '· ' + d.ip : ''}`))) : el('p', { class: 'muted' }, '—'), el('a', { href: '#/devices', class: 'btn btn-sm btn-ghost' }, t('add_device')))),
      pairingCard(c),
      card(t('nav_alerts'), alerts.length ? el('div', { class: 'alert-list' }, alerts.map((a) => alertRow(a))) : el('p', { class: 'muted' }, t('no_alerts'))));
  }


  // ─── live listen (visible, opt-in, local speech-to-text) ────
  // The microphone of THIS device only, while this page is open and the red banner shows.
  // Audio goes to the AMAN server on the home network, is transcribed locally and deleted at once.
  let liveStop = null;
  // Show exactly which box is missing: scroll to it, highlight it, say what it means
  function needConsent(box, key) {
    toast(t(key), 'warn');
    const row = box.closest('label') || box;
    row.classList.remove('need'); void row.offsetWidth; row.classList.add('need');
    row.scrollIntoView({ behavior: 'smooth', block: 'center' }); box.focus({ preventScroll: true });
  }
  function liveListenCard() {
    const consent = el('input', { type: 'checkbox' });
    const guard = el('input', { type: 'checkbox' });
    const noSave = el('input', { type: 'checkbox', checked: true });
    const child = el('select', {}, S.children.map((c) => el('option', { value: c.id }, c.name)));
    const lines = el('div', { class: 'live-lines' });
    const status = el('div', { class: 'live-status' });
    const meter = el('div', { class: 'live-meter' }, el('span'));
    const startB = btn(t('live_start'), () => start(), 'btn btn-primary', 'mic');
    const stopB = btn(t('live_stop'), () => liveStop && liveStop(), 'btn btn-danger');
    stopB.hidden = true;
    const secure = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const say = (txt, cls) => status.replaceChildren(el('p', { class: cls || 'muted' }, txt));
    if (!secure) say(t('live_insecure').replace('{url}', `http://localhost:${location.port || 80}`), 'warn-text');

    function wav16k(chunks, rate) {
      let n = 0; for (const c of chunks) n += c.length;
      const all = new Float32Array(n); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
      const ratio = rate / 16000, len = Math.floor(n / ratio);
      const buf = new ArrayBuffer(44 + len * 2), v = new DataView(buf);
      const w = (off, str) => { for (let i = 0; i < str.length; i++) v.setUint8(off + i, str.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true);
      v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, len * 2, true);
      for (let i = 0; i < len; i++) {
        const a = Math.floor(i * ratio), b = Math.min(n, Math.floor((i + 1) * ratio));
        let sum = 0; for (let j = a; j < b; j++) sum += all[j];
        const x = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
        v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      }
      return new Blob([buf], { type: 'audio/wav' });
    }
    // join several 16 kHz WAV pieces into one clip (guard-mode evidence)
    async function joinWav(blobs) {
      const parts = await Promise.all(blobs.map((b) => b.arrayBuffer()));
      const len = parts.reduce((n, p) => n + p.byteLength - 44, 0);
      const out = new Uint8Array(44 + len); out.set(new Uint8Array(parts[0], 0, 44), 0);
      let o = 44; for (const p of parts) { out.set(new Uint8Array(p, 44), o); o += p.byteLength - 44; }
      const v = new DataView(out.buffer); v.setUint32(4, 36 + len, true); v.setUint32(40, len, true);
      return new Blob([out], { type: 'audio/wav' });
    }

    async function start() {
      if (!child.value) return toast(t('none_selected'), 'warn');
      if (!consent.checked) return needConsent(consent, 'live_need_consent');
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch (e) { return say(t('live_denied'), 'error'); }
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const sink = ctx.createGain(); sink.gain.value = 0;
      let chunks = [], loud = 0, quietRun = 0, seq = 0, sending = Promise.resolve(), stopped = false;
      const GUARD = guard.checked; const NOSAVE = noSave.checked; let heard = 0, caught = 0;
      // guard mode: remember the last pieces of speech; when one raises an alert, keep ≈30 s around it
      const recent = []; let pending = null;
      const saveEvidence = (p) => {
        pending = null;
        joinWav(p.blobs).then((clip) => api('POST', `/api/alerts/${p.id}/audio?consent=yes`, clip, { type: 'audio/wav' }))
          .then(() => { toast(t('ev_saved'), 'ok'); guardInfo(); }).catch((e) => toast(errMsg(e), 'warn'));
      };
      const guardInfo = () => GUARD && say(t('guard_status').replace('{n}', heard).replace('{a}', caught));
      let wake = null;
      if (GUARD && navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { wake = w; }).catch(() => {});
      const CHUNK = 8 * ctx.sampleRate, MIN = 2 * ctx.sampleRate;
      const bar = meter.firstChild;
      let collected = 0;
      const flush = () => {
        const had = chunks, voiced = loud; chunks = []; collected = 0; loud = 0; quietRun = 0;
        if (voiced < 3) return; // nothing but silence: don't send
        const blob = wav16k(had, ctx.sampleRate); const mySeq = seq++; const ch = child.value;
        sending = sending.then(async () => {
          try {
            const r = await api('POST', `/api/audio/analyze?child_id=${ch}&consent=yes&live=1&seq=${mySeq}`, blob, { type: 'audio/wav' });
            if (GUARD) {
              if (!NOSAVE) { // keep ≈30 s of audio around a flagged moment
                recent.push(blob); if (recent.length > 3) recent.shift();
                if (pending) { pending.blobs.push(blob); if (--pending.wait <= 0) saveEvidence(pending); }
                else if (r.alerts && r.alerts.length) { pending = { id: r.alerts[0], blobs: recent.slice(), wait: 1 }; }
              }
              if (r.transcript) heard++;
              if (r.alerts && r.alerts.length) caught++;
              guardInfo();
            }
            if (!r.transcript) return;
            if (GUARD && !(r.alerts && r.alerts.length)) return; // guard mode shows only what raised an alert
            const sev = r.results && r.results[0] && r.results[0].severity;
            const time = new Date().toLocaleTimeString(S.lang === 'ar' ? 'ar-AE' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            lines.prepend(el('div', { class: 'bubble live-line' + (r.alerts && r.alerts.length ? ' flagged' : '') }, el('div', { class: 'bubble-head' }, el('span', { class: 'muted' }, time), sev && sev !== 'none' && sev !== 'low' ? sevBadge(sev) : null), r.transcript));
            while (lines.childNodes.length > 200) lines.lastChild.remove();
          } catch (e) {
            say(e.status === 503 ? `${t('whisper')}: ${t('not_configured')} (AMAN_WHISPER_CMD)` : errMsg(e), 'error');
            if (e.status === 503) liveStop && liveStop();
          }
        });
      };
      proc.onaudioprocess = (ev) => {
        if (stopped) return;
        const d = new Float32Array(ev.inputBuffer.getChannelData(0));
        let sq = 0; for (let i = 0; i < d.length; i++) sq += d[i] * d[i];
        const rms = Math.sqrt(sq / d.length);
        bar.style.width = Math.min(100, Math.round(rms * 600)) + '%';
        if (rms > 0.015) { loud++; quietRun = 0; } else quietRun++;
        chunks.push(d); collected += d.length;
        // send at a pause after speech, or every 8 seconds
        if (collected >= CHUNK || (collected >= MIN && loud >= 3 && quietRun >= 6)) flush();
        else if (!loud && collected >= MIN) { chunks = []; collected = 0; }
      };
      src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
      const autoOff = setTimeout(() => liveStop && liveStop(), (GUARD ? 8 * 60 : 30) * 60 * 1000);
      document.body.classList.add('rec-on');
      const banner = el('div', { class: 'rec-banner' + (GUARD ? ' guard' : ''), role: 'status' }, el('span', { class: 'rec-dot' }), t(GUARD ? 'guard_on' : 'live_on'));
      document.body.prepend(banner);
      startB.hidden = true; stopB.hidden = false; child.disabled = true; guard.disabled = true; noSave.disabled = true;
      if (GUARD) guardInfo(); else say(t('live_listening'));
      liveStop = () => {
        if (stopped) return; stopped = true; liveStop = null;
        flush(); clearTimeout(autoOff);
        sending.then(() => { if (pending) saveEvidence(pending); });
        try { wake && wake.release(); } catch {}
        try { proc.disconnect(); src.disconnect(); } catch {}
        stream.getTracks().forEach((tr) => tr.stop()); ctx.close();
        banner.remove(); document.body.classList.remove('rec-on');
        startB.hidden = false; stopB.hidden = true; child.disabled = false; guard.disabled = false; noSave.disabled = false; bar.style.width = '0';
        say(t('live_stopped'));
      };
    }
    return card(t('live_title'), el('p', { class: 'muted' }, t('live_help')),
      el('div', { class: 'row gap wrap' }, field(t('for_child'), child)),
      el('label', { class: 'check guard-opt' }, guard, ' ', el('span', {}, el('strong', {}, t('guard_label')), el('span', { class: 'muted small' }, ' — ', t('guard_help')))),
      el('label', { class: 'check guard-opt sub' }, noSave, ' ', el('span', {}, el('strong', {}, t('nosave_label')), el('span', { class: 'muted small' }, ' — ', t('nosave_help')))),
      el('label', { class: 'check' }, consent, ' ', t('live_consent')),
      el('div', { class: 'row gap wrap' }, startB, stopB, meter),
      status, lines);
  }

  // ─── analyze ─────────────────────────────────────────────────
  async function viewAnalyze() {
    const ta = el('textarea', { rows: 8, class: 'mono-ish', placeholder: 'Name: message' });
    const childSel = el('select', {}, el('option', { value: '' }, t('none_selected')), S.children.map((c) => el('option', { value: c.id }, c.name)));
    const save = el('input', { type: 'checkbox' });
    const out = el('div');
    const run = async () => {
      if (!ta.value.trim()) return;
      out.replaceChildren(el('p', { class: 'muted' }, t('loading')));
      try {
        const r = await api('POST', '/api/analyze', { text: ta.value, child_id: childSel.value ? Number(childSel.value) : undefined, save: save.checked && !!childSel.value });
        out.replaceChildren(renderAnalysis(r));
      } catch (e) { out.replaceChildren(el('p', { class: 'error' }, errMsg(e))); }
    };
    // audio
    const file = el('input', { type: 'file', accept: 'audio/*,video/*' });
    const consent = el('input', { type: 'checkbox' });
    const audioChild = el('select', {}, S.children.map((c) => el('option', { value: c.id }, c.name)));
    const audioOut = el('div');
    const upload = async () => {
      const f = file.files[0];
      if (!f || !audioChild.value) return;
      if (!consent.checked) return needConsent(consent, 'upload_need_consent');
      audioOut.replaceChildren(el('p', { class: 'muted' }, t('loading')));
      try {
        const r = await api('POST', `/api/audio/analyze?child_id=${audioChild.value}&consent=yes`, f, { type: f.type || 'application/octet-stream' });
        audioOut.replaceChildren(...K(el('h4', {}, t('transcript')), el('div', { class: 'bubble' }, r.transcript || '—'), el('p', {}, `${t('alerts')}: ${r.alerts.length}`), r.results[0] ? sevBadge(r.results[0].severity) : null,
          r.deepfake ? el('p', { class: r.deepfake.synthetic ? 'df-warn' : 'muted small' }, r.deepfake.synthetic ? '⚠ ' + t('df_synthetic').replace('{p}', Math.round(r.deepfake.score * 100)) : t('df_real').replace('{p}', Math.round((1 - r.deepfake.score) * 100))) : null));
      } catch (e) { audioOut.replaceChildren(el('p', { class: 'error' }, e.status === 503 ? `${t('whisper')}: ${t('not_configured')} (AMAN_WHISPER_CMD)` : errMsg(e))); }
    };
    return el('div', { class: 'stack' },
      card(t('analyze_title'), el('p', { class: 'muted' }, t('analyze_help')),
        el('div', { class: 'chips' }, el('span', { class: 'muted' }, t('samples') + ': '), SAMPLES.map((s) => btn(L({ ar: s.label_ar, en: s.label_en }), () => { ta.value = s.text; run(); }, 'chip chip-btn'))),
        ta,
        el('div', { class: 'row gap wrap' }, field(t('for_child'), childSel), el('label', { class: 'check' }, save, ' ', t('save_alerts')), btn(t('analyze_btn'), run, 'btn btn-primary', 'scan')),
        out),
      liveListenCard(),
      card(t('audio_title'), el('p', { class: 'muted' }, t('audio_help')),
        el('div', { class: 'row gap wrap' }, field(t('for_child'), audioChild), field(t('audio_file'), file)),
        el('label', { class: 'check' }, consent, ' ', t('consent')),
        btn(t('upload'), upload, 'btn btn-primary', 'mic'), audioOut),
      imageCheckCard());
  }

  // Optional on-device image check ("is this safe to send?"). Needs a local classifier (AMAN_NSFW_CMD).
  function imageCheckCard() {
    const imgFile = el('input', { type: 'file', accept: 'image/*' });
    const imgOut = el('div');
    const check = async () => {
      const f = imgFile.files[0]; if (!f) return;
      imgOut.replaceChildren(el('p', { class: 'muted' }, t('loading')));
      try {
        const r = await api('POST', '/api/analyze/image', f, { type: f.type || 'application/octet-stream' });
        const pct = r.score == null ? '—' : Math.round(r.score * 100) + '%';
        imgOut.replaceChildren(r.unsafe
          ? el('p', { class: 'df-warn' }, '⚠ ' + t('img_unsafe').replace('{p}', pct))
          : el('p', { class: 'ok' }, '✓ ' + t('img_safe').replace('{p}', pct)));
      } catch (e) { imgOut.replaceChildren(el('p', { class: 'muted' }, e.status === 503 ? t('img_not_configured') : errMsg(e))); }
    };
    return card(t('img_title'), el('p', { class: 'muted' }, t('img_help')),
      el('div', { class: 'row gap wrap' }, field(t('img_file'), imgFile), btn(t('img_check'), check, 'btn btn-primary', 'scan')),
      imgOut);
  }

  function renderAnalysis(r) {
    const wrap = el('div', { class: 'analysis' });
    wrap.append(el('div', { class: 'row gap center' }, el('strong', {}, t('overall') + ': '), sevBadge(r.severity), r.category ? el('span', {}, catLabel(r.category)) : null, el('span', { class: 'muted' }, `score ${Number(r.score).toFixed(2)}`), r.saved ? el('span', { class: 'pill pill-new' }, `${t('alerts')}: ${r.alerts.length}`) : null));
    for (const e of r.escalations || []) {
      wrap.append(el('div', { class: 'escalation' }, el('strong', {}, ic('alert', 16), ` ${t('escalation')} — ${e.sender}`), el('div', { class: 'stages' }, e.stages.map((s) => el('span', { class: 'chip' }, L(S.meta.stages[s]))))));
    }
    if (r.llm) wrap.append(el('div', { class: 'advice' }, el('strong', {}, ic('cpu', 16), ' ' + t('llm_opinion') + ': '), `${catLabel(r.llm.category)} · ${Math.round(r.llm.risk * 100)}% — `, S.lang === 'ar' ? r.llm.explanation_ar : r.llm.explanation_en));
    else if (r.score >= 0.25) wrap.append(el('p', { class: 'muted small' }, t('llm_unavailable')));
    wrap.append(el('div', { class: 'chat' }, r.messages.map((m) => el('div', { class: `bubble ${m.direction === 'out' ? 'out' : ''} sev-bg-${m.result.severity}` },
      el('div', { class: 'bubble-head' }, el('b', {}, m.sender), m.result.severity !== 'none' ? sevBadge(m.result.severity) : null),
      el('div', {}, m.text),
      m.result.matches.length ? el('div', { class: 'reasons-inline' }, m.result.matches.map((x) => el('span', { class: 'chip' }, ic(AmanIcon.CATEGORY[x.cat] || 'shield', 13), ` ${catLabel(x.cat)}: ${S.lang === 'ar' ? x.d_ar : x.d_en}`))) : null,
      m.result.context.gaming && m.result.matches.some((x) => x.cat === 'threat') ? el('small', { class: 'muted' }, S.lang === 'ar' ? 'سياق ألعاب — خُفّضت الخطورة' : 'Gaming context — risk reduced') : null))));
    return wrap;
  }


  // ─── home map: internet → router → AMAN, then every device by room (or by child) ───
  const KIND_RULES = [
    [/iphone|ios/i, 'phone'], [/ipad|tablet|tab-|galaxy-?tab|kindle|fire-?hd/i, 'tablet'],
    [/android|galaxy|sm-[a-z]\d|redmi|xiaomi|huawei|honor|oppo|vivo|pixel|oneplus|realme|nokia/i, 'android'],
    [/ps[345]|playstation|xbox|nintendo|switch|steam-?deck/i, 'gamepad'],
    [/tv|bravia|roku|fire-?stick|chromecast|shield|apple-?tv|webos|tizen|lg-|samsung-?tv/i, 'monitor'],
    [/print|canon|epson|brother|laserjet|officejet|deskjet/i, 'printer'], [/^\s*apple\s*$/i, 'phone'],
    [/cam|ring|ezviz|hikvision|dahua|imou|yi-|wyze|doorbell/i, 'eye'],
    [/echo|alexa|google-?home|nest|homepod|sonos/i, 'mic'],
    [/macbook|laptop|desktop|pc|windows|win-|imac|thinkpad|probook|elitebook|dell|lenovo|asus|surface/i, 'monitor'],
    [/watch/i, 'clock'],
  ];
  function deviceKind(c) {
    const txt = `${c.name || ''} ${c.hostname || ''} ${c.vendor || ''}`;
    for (const [re, k] of KIND_RULES) if (re.test(txt)) return k;
    return c.private_mac ? 'phone' : 'devices';
  }
  const INFRA_IC = { camera: 'eye', ap: 'wifi', switch: 'server', nas: 'server', iot: 'bulb' };
  async function viewMap() {
    const [n, ctl] = await Promise.all([api('GET', '/api/network'), api('GET', '/api/controls')]);
    const p = n.protect;
    const G = ctl.groups;
    const gName = (id) => id === 'infra' ? t('grp_infra') : (G.find((g) => g.id === id)?.[S.lang === 'ar' ? 'ar' : 'en'] || t('grp_none'));
    const list = p.clients.filter((c) => !c.router);
    let groupBy = localStorage.getItem('aman_map_group') || 'room';
    const box = el('div');
    const detail = el('div', { class: 'map-detail', hidden: true });
    const rooms = () => Array.from(new Set([...t('map_rooms').split('|'), ...list.map((c) => c.room).filter(Boolean)]));
    const label = (c) => c.name || c.hostname || (c.private_mac ? t('maybe_phone') : t('unknown_device'));

    const openDevice = (c) => {
      const nm = el('input', { value: c.name || '', placeholder: c.hostname || t('unknown_device'), maxlength: 60 });
      const kid = el('select', {}, el('option', { value: '' }, '—'), S.children.map((k) => el('option', { value: k.id, selected: c.child_id === k.id }, k.name)));
      const dl = el('datalist', { id: 'map-rooms' }, rooms().map((r) => el('option', { value: r })));
      const room = el('input', { value: c.room || '', list: 'map-rooms', maxlength: 40, placeholder: t('map_room_ph') });
      const grp = el('select', {}, el('option', { value: '' }, t('grp_none')), G.map((g) => el('option', { value: g.id, selected: c.grp === g.id }, gName(g.id))), el('option', { value: 'infra', selected: c.grp === 'infra' }, t('grp_infra')));
      const save = async () => {
        try {
          await api('PATCH', '/api/lan/' + encodeURIComponent(c.ip), { name: nm.value.trim() || null, child_id: kid.value ? Number(kid.value) : null, room: room.value.trim() || null, grp: grp.value || null });
          toast(t('saved'), 'ok'); render();
        } catch (e) { toast(errMsg(e), 'warn'); }
      };
      detail.hidden = false;
      detail.replaceChildren(...K(
        el('div', { class: 'row gap center' }, el('span', { class: 'map-big-ic ' + (c.protected ? 'ok' : 'warn') }, ic(deviceKind(c), 28)), el('div', {}, el('h3', {}, label(c)), protBadge(c))),
        el('div', { class: 'kv-grid' },
          el('div', { class: 'kv' }, el('span', { class: 'muted' }, 'IP'), el('strong', { dir: 'ltr' }, c.ip)),
          c.mac ? el('div', { class: 'kv' }, el('span', { class: 'muted' }, 'MAC'), el('strong', { dir: 'ltr' }, c.mac)) : null,
          c.hostname ? el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('map_router_name')), el('strong', { dir: 'ltr' }, c.hostname)) : null,
          el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('last_seen')), el('strong', {}, c.last_seen ? ago(c.last_seen) : '—'))),
        c.risks?.length ? el('ul', { class: 'check-list' }, c.risks.map((r) => el('li', { class: 'todo' }, ic('alert', 16), ' ', t('risk_' + r)))) : null,
        el('div', { class: 'row gap wrap' }, field(t('device'), nm), field(t('child'), kid), field(t('map_room'), room), field(t('grp_label'), grp), dl),
        el('div', { class: 'row gap' }, btn(t('save'), save, 'btn btn-primary', 'check'), btn(t('close'), () => { detail.hidden = true; }, 'btn btn-ghost'))));
      detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    const importForm = () => {
      const user = el('input', { value: 'admin', autocomplete: 'off', dir: 'ltr', maxlength: 64 });
      const pass = el('input', { type: 'password', autocomplete: 'new-password', dir: 'ltr', maxlength: 128 });
      const go = async (ev) => {
        if (!pass.value) return pass.focus();
        const b = ev.currentTarget; b.disabled = true;
        try {
          const r = await api('POST', '/api/lan/import-router', { user: user.value.trim(), pass: pass.value });
          pass.value = '';
          toast(t('import_done').replace('{n}', r.total).replace('{h}', r.named).replace('{a}', r.added), 'ok'); render();
        } catch (e) { b.disabled = false; toast(errMsg(e), 'warn'); }
      };
      detail.hidden = false;
      detail.replaceChildren(el('h3', {}, ic('download', 18), ' ', t('import_router')), el('p', { class: 'muted small' }, t('import_help')),
        el('div', { class: 'row gap wrap' }, field(t('router_user'), user), field(t('router_pass'), pass)),
        el('div', { class: 'row gap' }, btn(t('import_go'), go, 'btn btn-primary', 'download'), btn(t('close'), () => { pass.value = ''; detail.hidden = true; }, 'btn btn-ghost')));
      pass.focus();
    };
    const patch = async (c, body) => {
      try { await api('PATCH', '/api/lan/' + encodeURIComponent(c.ip), body); Object.assign(c, body); if ('child_id' in body) c.child_name = S.children.find((k) => k.id === body.child_id)?.name || null; draw(); toast(t('saved'), 'ok'); }
      catch (e) { toast(errMsg(e), 'warn'); }
    };
    // what dropping a device into a box means, for the current view
    const dropBody = (key) => key === 'infra' ? { grp: 'infra' } : groupBy === 'room' ? { room: key || null } : groupBy === 'child' ? { child_id: key ? Number(key) : null } : { grp: key || null };
    const chip = (c) => el('button', { type: 'button', draggable: 'true', class: 'map-dev ' + (c.protected ? 'ok' : 'warn') + (c.grp === 'infra' ? ' infra' : ''), title: `${label(c)} · ${c.ip}`, onclick: () => openDevice(c),
      ondragstart: (ev) => { ev.dataTransfer.setData('text/plain', c.ip); ev.dataTransfer.effectAllowed = 'move'; ev.currentTarget.classList.add('dragging'); },
      ondragend: (ev) => ev.currentTarget.classList.remove('dragging') },
      el('span', { class: 'map-dev-ic' }, ic(c.infra_kind ? INFRA_IC[c.infra_kind] : deviceKind(c), 20)), el('span', { class: 'map-dev-name', dir: 'auto' }, label(c)),
      c.risks?.length ? el('span', { class: 'map-risk', title: c.risks.map((r) => t('risk_' + r)).join(' · ') }, ic('alert', 14)) : null,
      c.child_name && groupBy !== 'child' ? el('span', { class: 'map-dev-sub' }, c.child_name) : (c.room && groupBy === 'child' ? el('span', { class: 'map-dev-sub' }, c.room) : null),
      el('span', { class: 'map-dot', 'aria-label': c.protected ? t('dev_protected') : t('dev_unprotected') }));

    const mins = (m) => m >= 60 ? `${Math.floor(m / 60)}${t('h_short')}${m % 60 ? ' ' + (m % 60) + t('m_short') : ''}` : `${m} ${t('m_short')}`;
    const ruleLine = (r) => el('div', { class: 'grp-rule muted small' },
      el('span', {}, ic('clock', 13), ' ', r.bedtime.on ? `${t('bedtime')} ${r.bedtime.from}–${r.bedtime.to}` : t('grp_no_bedtime')),
      el('span', {}, ic('gamepad', 13), ' ', r.game_limit ? mins(r.game_limit) : t('grp_no_limit')),
      el('span', {}, ic('ban', 13), ' ', `${r.blocked.length} ${t('grp_blocked_n')}`));
    const zone = (key, head, items, cls = '', extra = null) => el('section', { class: 'map-room ' + cls,
      ondragover: (ev) => { ev.preventDefault(); ev.currentTarget.classList.add('drop'); },
      ondragleave: (ev) => { if (!ev.currentTarget.contains(ev.relatedTarget)) ev.currentTarget.classList.remove('drop'); },
      ondrop: (ev) => { ev.preventDefault(); ev.currentTarget.classList.remove('drop'); const c = list.find((x) => x.ip === ev.dataTransfer.getData('text/plain')); if (c) patch(c, dropBody(key)); } },
      head, extra, el('div', { class: 'map-devs' }, items.sort((a, b) => label(a).localeCompare(label(b))).map(chip), items.length ? null : el('span', { class: 'map-empty muted small' }, t('map_drop_here'))));
    const h3 = (icon, txt, n) => el('h3', {}, ic(icon, 16), ' ', txt, el('span', { class: 'map-count' }, n));
    const draw = () => {
      if (groupBy === 'age') {
        const by = (id) => list.filter((c) => (c.grp || '') === id);
        const kidsIn = (g) => S.children.filter((k) => k.age != null && k.age >= g.min && k.age <= (g.max ?? 200)).map((k) => k.name);
        box.replaceChildren(el('div', { class: 'map-rooms' },
          zone('infra', h3('lock', t('grp_infra'), by('infra').length), by('infra'), 'infra-zone wide', el('p', { class: 'muted small' }, t('grp_infra_help'))),
          G.map((g) => zone(g.id, h3('users', gName(g.id), by(g.id).length), by(g.id), 'age-zone', el('div', {}, ruleLine(g.rule), kidsIn(g).length ? el('div', { class: 'muted small' }, ic('users', 13), ' ', kidsIn(g).join('، ')) : null))),
          zone('', h3('devices', t('grp_none'), by('').length), by(''), 'unassigned', el('p', { class: 'muted small' }, t('grp_none_help')))),
          el('p', { class: 'muted small' }, ic('info', 13), ' ', t('grp_law_note')));
        return;
      }
      // cameras, access points and switches always sit in their own box, apart from the family's devices
      const gear = list.filter((c) => c.grp === 'infra');
      const fam = list.filter((c) => c.grp !== 'infra');
      const gearZone = zone('infra', h3('lock', t('grp_infra'), gear.length), gear, 'infra-zone wide', el('p', { class: 'muted small' }, t('grp_infra_help')));
      const groups = new Map();
      const keyOf = (c) => groupBy === 'room' ? (c.room || '') : (c.child_id ? String(c.child_id) : '');
      if (groupBy === 'child') for (const k of S.children) groups.set(String(k.id), []);
      else for (const r of rooms()) groups.set(r, []);
      for (const c of fam) { const k = keyOf(c); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
      if (!groups.has('')) groups.set('', []);
      const nameOfKey = (k) => groupBy === 'room' ? (k || t('map_no_room')) : (S.children.find((x) => String(x.id) === k)?.name || t('map_no_child'));
      // rooms with nobody in them are shown small, so a device can still be dropped there
      const order = [...groups.keys()].sort((a, b) => (a === '') - (b === '') || (groups.get(b).length > 0) - (groups.get(a).length > 0) || nameOfKey(a).localeCompare(nameOfKey(b), 'ar'));
      box.replaceChildren(list.length ? el('div', { class: 'map-rooms' }, gearZone, order.map((k) => zone(k, h3(groupBy === 'room' ? 'home' : 'users', nameOfKey(k), groups.get(k).length), groups.get(k), (k ? '' : 'unassigned') + (groups.get(k).length ? '' : ' empty')))) : el('p', { class: 'muted' }, t('no_home_devices')));
    };
    const seg = (v, txt) => el('button', { type: 'button', class: 'seg-btn' + (groupBy === v ? ' on' : ''), onclick: (ev) => { groupBy = v; localStorage.setItem('aman_map_group', v); ev.currentTarget.parentNode.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('on', b === ev.currentTarget)); draw(); } }, txt);
    draw();

    const prot = list.filter((c) => c.protected).length;
    const hub = el('div', { class: 'map-hub' },
      el('div', { class: 'hub-node' }, el('span', { class: 'hub-ic' }, ic('globe', 26)), el('strong', {}, t('map_internet'))),
      el('div', { class: 'hub-link on' }),
      el('div', { class: 'hub-node' }, el('span', { class: 'hub-ic' }, ic('wifi', 26)), el('strong', {}, t('map_router')), el('span', { class: 'muted small', dir: 'ltr' }, p.clients.find((c) => c.router)?.ip || '')),
      el('div', { class: 'hub-link' + (p.via_router || p.dns_on_53 ? ' on' : '') }),
      el('div', { class: 'hub-node aman' }, el('span', { class: 'hub-ic' }, ic('shieldCheck', 26)), el('strong', {}, 'AMAN'), el('span', { class: 'muted small', dir: 'ltr' }, p.server_ip)),
      el('div', { class: 'hub-stats' },
        el('div', {}, el('strong', {}, list.length), el('span', { class: 'muted small' }, t('map_devices'))),
        el('div', { class: 'ok' }, el('strong', {}, prot), el('span', { class: 'muted small' }, t('dev_protected'))),
        el('div', { class: prot < list.length ? 'warn' : '' }, el('strong', {}, list.length - prot), el('span', { class: 'muted small' }, t('dev_unprotected')))));

    return el('div', { class: 'stack' },
      icard('home', t('map_title'), el('p', { class: 'muted' }, t('map_help')), hub,
        el('div', { class: 'row gap center wrap map-tools' }, el('div', { class: 'row gap wrap' }, discoverBtn(), btn(t('import_router'), () => importForm(), 'btn btn-sm', 'download')), el('div', { class: 'seg' }, seg('age', t('map_by_age')), seg('room', t('map_by_room')), seg('child', t('map_by_child')))),
        el('div', { class: 'row gap center wrap' }, btn(t('grp_auto'), async () => {
          // put each child's devices in the age group that matches the child's age
          let n = 0;
          for (const c of list) {
            const k = S.children.find((x) => x.id === c.child_id); const g = k && ctl.children.find((x) => x.id === k.id)?.age_group;
            if (g && !c.grp) { await api('PATCH', '/api/lan/' + encodeURIComponent(c.ip), { grp: g }); c.grp = g; n++; }
          }
          toast(t('grp_auto_done').replace('{n}', n), 'ok'); groupBy = 'age'; localStorage.setItem('aman_map_group', 'age'); render();
        }, 'btn btn-sm btn-ghost', 'sparkles'), el('span', { class: 'muted small' }, t('map_drag_hint'))),
        detail, box));
  }

  // ─── suspicious sites opened on the home network, with their links ───
  async function viewSites() {
    const st = JSON.parse(sessionStorage.getItem('aman_sites_q') || '{"days":"7","category":"","child":""}');
    const qs = () => new URLSearchParams(Object.entries(st).filter(([, v]) => v)).toString();
    const r = await api('GET', '/api/sites?' + qs());
    const setQ = (k, v) => { st[k] = v; sessionStorage.setItem('aman_sites_q', JSON.stringify(st)); render(); };
    const days = el('select', { onchange: (e) => setQ('days', e.target.value) }, [['1', t('sites_d1')], ['7', t('sites_d7')], ['30', t('sites_d30')], ['90', t('sites_d90')]].map(([v, l]) => el('option', { value: v, selected: st.days === v }, l)));
    const cat = el('select', { onchange: (e) => setQ('category', e.target.value) }, el('option', { value: '' }, t('sites_all_cats')),
      Object.keys(S.meta.dns_categories).filter((c) => !['bedtime', 'app_blocked', 'time_limit', 'bypass', 'paused', 'focus'].includes(c)).map((c) => el('option', { value: c, selected: st.category === c }, L(S.meta.dns_categories[c]))));
    const kid = el('select', { onchange: (e) => setQ('child', e.target.value) }, el('option', { value: '' }, t('whole_family')), S.children.map((k) => el('option', { value: k.id, selected: String(k.id) === st.child }, k.name)));
    const sev = (c) => ['adult', 'extremism', 'selfharm'].includes(c) ? 'sev-high' : ['phishing', 'malware', 'drugs', 'anonchat'].includes(c) ? 'sev-medium' : 'sev-low';
    const allow = async (d) => {
      if (!confirm(t('sites_allow_confirm').replace('{d}', d))) return;
      try { await api('POST', '/api/network/rules', { domain: d, action: 'allow' }); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); }
    };
    const row = (x) => el('tr', {},
      el('td', {}, el('span', { class: 'badge ' + sev(x.category) }, ic(AmanIcon.CATEGORY[x.category] || 'globe', 16), ' ', L(S.meta.dns_categories[x.category]) || x.category)),
      el('td', {}, el('div', { class: 'site-link' }, el('code', { class: 'mono', dir: 'ltr' }, x.url),
        btn('', () => { navigator.clipboard?.writeText(x.url); toast(t('copied'), 'ok'); }, 'btn btn-sm btn-ghost btn-icon', 'copy'))),
      el('td', {}, el('span', { class: 'cell-l' }, t('sites_times') + ': '), String(x.count)),
      el('td', {}, el('span', { class: 'cell-l' }, t('sites_who') + ': '), x.devices.map((d) => el('div', { class: 'small' }, d.child_name ? el('strong', {}, d.child_name + ' · ') : null, d.name || t('unknown_device'), ' ', el('span', { class: 'muted', dir: 'ltr' }, d.ip)))),
      el('td', {}, el('div', {}, el('span', { class: 'cell-l' }, t('when') + ': '), ago(x.last)), x.count > 1 ? el('div', { class: 'muted small' }, t('sites_first') + ' ' + ago(x.first)) : null),
      el('td', {}, btn(t('sites_allow'), () => allow(x.domain), 'btn btn-sm btn-ghost', 'unlock')));
    return el('div', { class: 'stack' },
      icard('globe', t('sites_title'), el('p', { class: 'muted' }, t('sites_help')),
        el('div', { class: 'row gap center wrap' }, days, cat, kid,
          el('a', { class: 'btn btn-sm', href: BASE + '/api/sites.csv?' + qs(), download: true }, ic('download', 15), t('sites_csv'))),
        Object.keys(r.categories).length ? el('div', { class: 'chips' }, Object.entries(r.categories).map(([c, n]) => el('button', { type: 'button', class: 'chip cat-chip' + (st.category === c ? ' on' : ''), onclick: () => setQ('category', st.category === c ? '' : c) }, ic(AmanIcon.CATEGORY[c] || 'globe', 16), ' ', `${L(S.meta.dns_categories[c]) || c}: ${n}`))) : null,
        r.sites.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'table sites-table' },
          el('thead', {}, el('tr', {}, el('th', {}, t('category')), el('th', {}, t('sites_link')), el('th', {}, t('sites_times')), el('th', {}, t('sites_who')), el('th', {}, t('when')), el('th', {}, ''))),
          el('tbody', {}, r.sites.map(row)))) : el('p', { class: 'muted' }, t('sites_none')),
        el('p', { class: 'muted small' }, ic('info', 13), ' ', t('sites_note'))));
  }

  // ─── network ─────────────────────────────────────────────────
  // Smart-device security report (idea 8): cameras / APs / switches / IoT, risks and firmware age.
  async function iotCard() {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    let r; try { r = await api('GET', '/api/iot-report'); } catch { return null; }
    if (!r.total) return null;
    const K = { camera: ['كاميرا', 'Camera'], ap: ['نقطة وصول', 'Access point'], switch: ['سويتش', 'Switch'], nas: ['تخزين', 'Storage'], iot: ['جهاز ذكي', 'Smart device'] };
    const row = (d) => el('li', { class: 'iot-row' + (d.risks.length || d.fw_stale ? ' risk' : '') },
      el('span', { class: 'iot-dot ' + (d.risks.length || d.fw_stale ? 'warn' : (d.online ? 'ok' : 'idle')) }),
      el('div', {}, el('b', {}, d.name), el('span', { class: 'muted small' }, ' · ' + L({ ar: K[d.kind]?.[0] || 'جهاز', en: K[d.kind]?.[1] || 'device' }) + (d.vendor ? ' · ' + d.vendor : '')),
        d.risks.length ? el('div', { class: 'warn small' }, d.risks.map((x) => L(x) || x.id || x).join(' · ')) : null,
        d.fw_stale ? el('div', { class: 'warn small' }, P('قد يحتاج تحديث (آخر فحص ' + (d.fw_days == null ? 'غير معروف' : 'قبل ' + d.fw_days + ' يوم') + ')', 'May need an update (last checked ' + (d.fw_days == null ? 'never' : d.fw_days + ' days ago') + ')')) : null));
    return icard('wifi', P('تقرير أمان الأجهزة الذكية', 'Smart-device security report'),
      el('p', { class: 'muted small' }, L(r.advice)),
      el('div', { class: 'row gap wrap iot-sum' },
        el('span', { class: 'chip' }, P('الأجهزة', 'Devices') + ': ' + r.total),
        el('span', { class: 'chip' + (r.summary.risky ? ' chip-warn' : '') }, P('تحتاج انتباه', 'Need attention') + ': ' + r.summary.risky),
        el('span', { class: 'chip' }, P('كاميرات', 'Cameras') + ': ' + r.summary.cameras)),
      el('ul', { class: 'iot-list' }, r.devices.map(row)));
  }
  function homeBlockCard(hb) {
    const blocked = new Set(hb.blocked);
    const POP = ['youtube', 'tiktok', 'snapchat', 'instagram', 'netflix', 'discord', 'twitch', 'facebook', 'x', 'roblox', 'whatsapp', 'telegram'];
    const nameOf = (id) => { const a = hb.apps.find((x) => x.id === id); return a ? (S.lang === 'ar' ? a.ar : a.en) : id; };
    const wrap = el('div', { class: 'hb-grid' });
    const draw = () => wrap.replaceChildren(...POP.map((id) => {
      const on = blocked.has(id);
      return el('button', { type: 'button', class: 'hb-chip' + (on ? ' on' : ''), onclick: async (ev) => {
        const b = ev.currentTarget; b.disabled = true;
        if (on) blocked.delete(id); else blocked.add(id);
        try { const r = await api('PUT', '/api/home-block', { blocked: [...blocked] }); blocked.clear(); r.blocked.forEach((x) => blocked.add(x)); toast(on ? t('allow') : t('blocked'), 'ok'); }
        catch (e) { if (on) blocked.add(id); else blocked.delete(id); toast(errMsg(e), 'warn'); }
        draw();
      } }, ic(on ? 'ban' : 'check', 18), el('span', { class: 'hb-name' }, nameOf(id)), el('span', { class: 'hb-state' }, on ? t('blocked') : t('allow')));
    }));
    draw();
    return icard('ban', t('home_block_title'), el('p', { class: 'muted small' }, t('home_block_help')), wrap);
  }

  async function viewNetwork() {
    const [n, cons, ngd, iot, hb] = await Promise.all([api('GET', '/api/network'), api('GET', '/api/consents'), api('GET', '/api/netguard').catch(() => null), iotCard(), api('GET', '/api/home-block')]);
    const domain = el('input', { placeholder: 'example.com', dir: 'ltr' });
    const checkOut = el('span');
    const ruleDomain = el('input', { placeholder: 'example.com', dir: 'ltr' });
    const ruleAction = el('select', {}, el('option', { value: 'block' }, t('block')), el('option', { value: 'allow' }, t('allow')));
    const kv = (k, v) => el('div', { class: 'kv' }, el('span', { class: 'muted' }, k), el('strong', {}, v));
    return el('div', { class: 'stack' },
      protectCard(n.protect),
      homeBlockCard(hb),
      routerCard(n.protect),
      ngd ? netguardCard(ngd) : null,
      iot,
      icard('globe', t('away_title'), el('p', { class: 'muted small' }, t('away_help')),
        el('ol', { class: 'steps small' }, el('li', {}, t('away_s1'), ' ', el('code', { class: 'mono', dir: 'ltr' }, 'sudo bash ~/aman-ai/deploy/enable-away.sh')), el('li', {}, t('away_s2')), el('li', {}, t('away_s3')))),
      portalCard(cons),
      icard('wifi', t('net_title'),
        el('div', { class: 'kv-grid' },
          kv(t('status'), el('span', { class: 'st ' + (n.dns.running ? 'st-on' : 'st-off') }, n.dns.running ? t('dns_running') : t('dns_stopped') + (n.dns.error ? ` (${n.dns.error})` : ''))),
          kv(t('dns_port'), `UDP ${n.dns.port}`), kv(t('upstream'), n.dns.upstream), kv(t('blocklist_size'), n.dns.blocklist_size),
          kv(t('queries'), n.dns.queries), kv(t('blocked'), n.dns.blocked)),
        el('div', { class: 'chips' }, Object.entries(n.dns.categories).map(([c, k]) => el('span', { class: 'chip' }, `${L(S.meta.dns_categories[c]) || c}: ${k}`))),
        el('details', {}, el('summary', {}, t('dns_setup')), el('p', {}, t('dns_setup_text')))),
      el('div', { class: 'grid-2' },
        icard('scan', t('check_domain'), el('div', { class: 'row gap' }, domain, btn(t('check'), async () => {
          const r = await api('GET', '/api/network/check?domain=' + encodeURIComponent(domain.value));
          checkOut.replaceChildren(r.blocked ? el('span', { class: 'badge sev-high' }, ic('octagon', 14), `${t('blocked')} — ${L(S.meta.dns_categories[r.category]) || r.category}`) : el('span', { class: 'badge sev-none' }, ic('check', 14), t('allow')));
        }, 'btn')), checkOut),
        icard('shield', t('family_rules'), el('p', { class: 'muted small' }, t('family_rules_help')), el('div', { class: 'row gap' }, ruleDomain, ruleAction, btn(t('add'), async () => {
          try { await api('POST', '/api/network/rules', { domain: ruleDomain.value, action: ruleAction.value }); render(); } catch (e) { toast(errMsg(e), 'warn'); }
        }, 'btn btn-primary')),
        el('ul', { class: 'rules' }, n.rules.map((r) => el('li', {}, el('span', { class: 'badge ' + (r.action === 'block' ? 'sev-high' : 'sev-none') }, t(r.action)), ' ', el('code', {}, r.domain), ' ', btn('', async () => { await api('DELETE', '/api/network/rules/' + r.id); render(); }, 'btn btn-sm btn-ghost btn-icon', 'x')))))),
      icard('octagon', t('recent_blocks'), n.recent.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, t('when')), el('th', {}, t('domain')), el('th', {}, t('category')), el('th', {}, t('child')), el('th', {}, t('device_ip')))),
        el('tbody', {}, n.recent.map((r) => el('tr', {}, el('td', {}, ago(r.created_at)), el('td', { dir: 'ltr' }, r.domain), el('td', {}, el('span', { class: 'cat-mini' }, ic(AmanIcon.CATEGORY[r.category] || 'globe', 16), ' ', L(S.meta.dns_categories[r.category]) || r.category)), el('td', {}, r.child_name || r.device_name || t('unknown_device')), el('td', { dir: 'ltr' }, r.client_ip)))))) : el('p', { class: 'muted' }, '—')));
  }


  // ── Time & games: AI analysis, time online, home devices, internet rules per child ──
  async function viewGames() {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    const kids = S.children || [];
    const sel = el('select', { class: 'inp' },
      el('option', { value: '' }, P('كل الأطفال', 'All children')),
      kids.map((k) => el('option', { value: String(k.id) }, k.name)));
    const body = el('div', {});
    const RISK = { high: ['خطر عالٍ', 'High risk', 'sev-high'], medium: ['خطر متوسط', 'Medium risk', 'sev-medium'], low: ['خطر منخفض', 'Low risk', 'sev-none'] };
    const LV = { high: ['عالٍ', 'High'], medium: ['متوسط', 'Medium'], low: ['منخفض', 'Low'] };
    const mins = (m) => m >= 60 ? `${Math.floor(m / 60)}${t('h_short')} ${m % 60}${t('m_short')}` : `${m} ${t('m_short')}`;
    const load = async () => {
      body.replaceChildren(el('div', { class: 'loading' }, t('loading')));
      const q = sel.value ? ('?child=' + encodeURIComponent(sel.value)) : '';
      let g; try { g = await api('GET', '/api/games' + q); } catch (e) { body.replaceChildren(el('p', { class: 'warn' }, errMsg(e))); return; }
      const s = g.summary;
      const tile = (v, l) => el('div', { class: 'kpi' }, el('b', {}, String(v)), el('span', { class: 'kpi-l' }, l));
      const summary = el('div', { class: 'pitch-kpis' },
        tile(s.played_today, P('ألعاب اليوم', 'Games today')),
        tile(mins(s.minutes_today), P('وقت اللعب اليوم', 'Play time today')),
        tile(s.high_risk_played, P('عالية الخطورة', 'High-risk played')),
        tile(s.alerts_30d, P('تنبيهات (٣٠ يوم)', 'Alerts (30d)')));
      const chatMark = (r) => r === false ? el('span', { class: 'badge sev-medium' }, '🔒 ' + P('الدردشة لا تُقرأ', 'Chat not readable'))
        : r === 'partial' ? el('span', { class: 'badge sev-none' }, '◐ ' + P('تغطية جزئية', 'Partial'))
        : el('span', { class: 'badge sev-none' }, '— ' + P('بلا دردشة', 'No chat'));
      const gcard = (x) => el('div', { class: 'game-card' + (x.seen ? ' played' : '') },
        el('div', { class: 'game-head' },
          el('b', {}, L({ ar: x.ar, en: x.en })),
          el('span', { class: 'badge ' + RISK[x.risk][2] }, L({ ar: RISK[x.risk][0], en: RISK[x.risk][1] }))),
        el('div', { class: 'game-chips' },
          x.seen ? el('span', { class: 'chip chip-ok' }, '🎮 ' + mins(x.minutes_today)) : null,
          el('span', { class: 'chip' }, P('العمر', 'Age') + ' ' + x.age + '+'),
          el('span', { class: 'chip' }, P('غرباء', 'Strangers') + ': ' + L({ ar: LV[x.strangers][0], en: LV[x.strangers][1] })),
          el('span', { class: 'chip' }, P('إنفاق', 'Spending') + ': ' + L({ ar: LV[x.spend][0], en: LV[x.spend][1] })),
          x.alerts ? el('span', { class: 'chip chip-warn' }, '⚠ ' + x.alerts + ' ' + P('تنبيه', 'alerts')) : null),
        el('p', { class: 'muted small' }, L(x.risk_note)),
        el('div', { class: 'row gap wrap' }, chatMark(x.chat_readable), x.family_link ? el('a', { class: 'btn btn-sm btn-ghost', href: x.family_link, target: '_blank', rel: 'noopener' }, ic('external', 14), ' ', P('الضوابط الرسمية', 'Official controls')) : null));
      const played = g.games.filter((x) => x.seen);
      const rest = g.games.filter((x) => !x.seen);
      body.replaceChildren(
        card(P('ملخص الألعاب', 'Games summary'), summary),
        icard('shieldAlert', P('ما الذي يراه أمان؟', 'What AMAN can see'), el('p', { class: 'muted small' }, L(g.note))),
        played.length ? card(P('ألعاب لُعبت اليوم', 'Played today'), el('div', { class: 'game-grid' }, played.map(gcard))) : null,
        card(P('ألعاب معروفة أخرى', 'Other known games'), el('div', { class: 'game-grid' }, rest.map(gcard))));
    };
    sel.addEventListener('change', load);
    const head = card(P('حماية الألعاب', 'Games protection'),
      el('p', { class: 'muted small' }, P('ملف أمان لكل لعبة: الوقت، ومستوى الخطر، والدردشة مع الغرباء، والإنفاق — مع رابط الضوابط الرسمية. والتنبيهات تأتي من الأماكن التي يمكن تحليلها قانونياً.', 'A safety profile per game: time, risk level, stranger chat, spending — with the official-controls link. Alerts come from places that can be analysed lawfully.')),
      el('div', { class: 'row gap wrap' }, el('label', { class: 'muted small' }, P('اعرض لـ:', 'Show for:')), sel));
    await load();
    return el('div', { class: 'stack' }, head, body);
  }

  async function viewTime() {
    const [u, c, n, f] = await Promise.all([api('GET', '/api/usage'), api('GET', '/api/controls'), api('GET', '/api/network'), api('GET', '/api/family')]);
    const appName = (id) => { const a = u.apps.find((x) => x.id === id); return a ? (S.lang === 'ar' ? a.ar : a.en) : id; };
    const mins = (m) => m >= 60 ? `${Math.floor(m / 60)} ${t('h_short')} ${m % 60} ${t('m_short')}` : `${m} ${t('m_short')}`;
    // per child today: total online minutes and apps
    const kids = c.children.map((k) => {
      const devs = u.devices.filter((d) => d.child_id === k.id);
      const appsToday = {};
      for (const d of devs) for (const [a, m] of Object.entries(d.apps_today)) appsToday[a] = Math.max(appsToday[a] || 0, m);
      return { ...k, today: devs.reduce((s, d) => s + d.today, 0), apps: Object.entries(appsToday).sort((a, b) => b[1] - a[1]), devices: devs.length };
    });
    const maxMin = Math.max(60, ...kids.flatMap((k) => k.apps.map((a) => a[1])));
    const bar = (label, m) => el('div', { class: 'ubar' }, el('span', { class: 'ubar-l' }, label), el('span', { class: 'ubar-t' }, el('span', { class: 'ubar-f', style: `width:${Math.round((m / maxMin) * 100)}%` })), el('span', { class: 'ubar-v' }, mins(m)));

    // AI analysis
    const aiTarget = el('select', {}, el('option', { value: '' }, t('whole_family')), c.children.map((k) => el('option', { value: k.id }, k.name)));
    const aiOut = el('div', { class: 'ai-out' });
    const runAi = async () => {
      aiOut.replaceChildren(el('p', { class: 'muted' }, ic('sparkles', 16), ' ', t('ai_thinking')));
      try {
        const r = await api('POST', '/api/insights', aiTarget.value ? { child_id: Number(aiTarget.value) } : {});
        const lv = { high: 'sev-high', medium: 'sev-medium', low: 'sev-low' };
        aiOut.replaceChildren(
          el('p', { class: 'ai-summary' }, S.lang === 'ar' ? r.summary_ar : r.summary_en),
          r.risks.length ? el('div', {}, el('h4', {}, ic('alert', 15), ' ', t('ai_risks')), el('ul', { class: 'check-list' }, r.risks.map((x) => el('li', {}, el('span', { class: 'badge ' + (lv[x.level] || '') }, t('sev_' + x.level)), ' ', S.lang === 'ar' ? x.ar : x.en)))) : null,
          r.tips.length ? el('div', {}, el('h4', {}, ic('bulb', 15), ' ', t('ai_tips')), el('ul', { class: 'check-list' }, r.tips.map((x) => el('li', {}, ic('check', 16), ' ', S.lang === 'ar' ? x.ar : x.en)))) : null,
          el('p', { class: 'muted small' }, r.source === 'ai' ? `${t('ai_local')} (${r.model})` : t('ai_fallback')));
      } catch (e) { aiOut.replaceChildren(el('p', { class: 'notice' }, errMsg(e))); }
    };

    // home devices: name + child
    const devRow = (cl) => {
      const nm = el('input', { value: cl.name || '', placeholder: cl.private_mac ? t('maybe_phone') : t('unknown_device'), maxlength: 60, class: 'input-sm' });
      const sel = el('select', { class: 'input-sm' }, el('option', { value: '' }, '—'), c.children.map((k) => el('option', { value: k.id, selected: cl.child_id === k.id }, k.name)));
      const save = async () => { try { await api('PATCH', '/api/lan/' + encodeURIComponent(cl.ip), { name: nm.value.trim() || null, child_id: sel.value ? Number(sel.value) : null }); toast(t('saved'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); } };
      nm.addEventListener('change', save); sel.addEventListener('change', save);
      const ud = u.devices.find((d) => d.ip === cl.ip);
      const top = ud ? Object.entries(ud.apps_today).sort((a, b) => b[1] - a[1])[0] : null;
      return el('tr', {}, el('td', {}, nm), el('td', {}, protBadge(cl)), el('td', {}, sel), el('td', { dir: 'ltr' }, cl.ip), el('td', {}, ud ? mins(ud.today) : '—'), el('td', {}, top ? `${appName(top[0])} (${mins(top[1])})` : '—'), el('td', {}, cl.last_seen ? ago(cl.last_seen) : '—'));
    };

    // rules editor
    const target = el('select', {}, el('option', { value: 'default' }, t('rules_default')),
      el('optgroup', { label: t('children') }, c.children.map((k) => el('option', { value: k.id }, k.name))),
      el('optgroup', { label: t('grp_age_groups') }, c.groups.map((g) => el('option', { value: g.id }, S.lang === 'ar' ? g.ar : g.en))));
    const want = sessionStorage.getItem('aman_rules_for'); if (want) { target.value = want; sessionStorage.removeItem('aman_rules_for'); }
    const box = el('div');
    const drawRules = () => {
      const key = target.value;
      const grp = c.groups.find((g) => g.id === key);
      const r = (grp ? grp.rule : key === 'default' ? c.default : c.children.find((k) => String(k.id) === key)?.rule) || c.default_rule;
      const on = el('input', { type: 'checkbox', checked: r.bedtime.on, class: 'switch' });
      const from = el('input', { type: 'time', value: r.bedtime.from, class: 'input-sm' });
      const to = el('input', { type: 'time', value: r.bedtime.to, class: 'input-sm' });
      const lim = el('input', { type: 'number', min: 0, max: 1440, step: 15, value: r.game_limit, class: 'input-sm' });
      const limW = el('input', { type: 'number', min: 0, max: 1440, step: 15, value: r.game_limit_weekend || 0, class: 'input-sm' });
      const st = r.study || { on: false, from: '16:00', to: '19:00' };
      const stOn = el('input', { type: 'checkbox', checked: st.on, class: 'switch' });
      const stFrom = el('input', { type: 'time', value: st.from, class: 'input-sm' });
      const stTo = el('input', { type: 'time', value: st.to, class: 'input-sm' });
      const checks = u.apps.map((a) => el('label', { class: 'app-chk' }, el('input', { type: 'checkbox', value: a.id, checked: r.blocked.includes(a.id) }), ' ', S.lang === 'ar' ? a.ar : a.en));
      const groups = ['game', 'social', 'video', 'chat', 'vpn'].map((ty) => el('div', { class: 'app-group' }, el('h4', {}, t('apptype_' + ty)), el('div', { class: 'app-grid' }, checks.filter((_, i) => u.apps[i].type === ty))));
      const save = async () => {
        try {
          const blocked = checks.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
          await api('PUT', '/api/controls/' + key, { bedtime: { on: on.checked, from: from.value, to: to.value }, game_limit: Number(lim.value) || 0, game_limit_weekend: Number(limW.value) || 0, study: { on: stOn.checked, from: stFrom.value, to: stTo.value }, blocked });
          toast(t('saved'), 'ok'); sessionStorage.setItem('aman_rules_for', key); render();
        } catch (e) { toast(errMsg(e), 'warn'); }
      };
      box.replaceChildren(
        el('div', { class: 'kv-grid' },
          el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('bedtime')), el('div', { class: 'row gap center wrap' }, el('label', { class: 'toggle' }, on, el('span', { class: 'toggle-ui', 'aria-hidden': 'true' })), t('from'), from, t('to'), to)),
          el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('game_limit')), el('div', { class: 'row gap center' }, lim, t('m_short'), el('span', { class: 'muted small' }, t('zero_no_limit')))),
          el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('game_limit_weekend')), el('div', { class: 'row gap center' }, limW, t('m_short'), el('span', { class: 'muted small' }, t('weekend_hint')))),
          el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('study_window')), el('div', { class: 'row gap center wrap' }, el('label', { class: 'toggle' }, stOn, el('span', { class: 'toggle-ui', 'aria-hidden': 'true' })), t('from'), stFrom, t('to'), stTo, el('span', { class: 'muted small' }, t('study_hint'))))),
        el('h4', {}, ic('ban', 15), ' ', t('blocked_apps')), el('p', { class: 'muted small' }, t('blocked_apps_help')), ...groups,
        grp ? el('p', { class: 'muted small' }, ic('info', 13), ' ', grp.custom ? t('grp_custom') : t('grp_preset')) : null,
        el('div', { class: 'row gap' }, btn(t('save'), save, 'btn btn-primary', 'check'),
          grp && grp.custom ? btn(t('grp_reset'), async () => { try { await api('DELETE', '/api/controls/' + key); sessionStorage.setItem('aman_rules_for', key); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-ghost', 'refresh') : null));
    };
    target.addEventListener('change', drawRules); drawRules();

    return el('div', { class: 'stack' },
      scheduleCard(f),
      icard('sparkles', t('ai_title'), el('p', { class: 'muted' }, t('ai_help')), el('div', { class: 'row gap center wrap' }, aiTarget, btn(t('ai_run'), runAi, 'btn btn-primary', 'sparkles')), aiOut),
      icard('clock', t('time_today'), kids.length ? el('div', { class: 'kid-usage' }, kids.map((k) => el('div', { class: 'card inner' },
        el('h3', {}, k.name, ' · ', el('span', { class: 'muted' }, mins(k.today))),
        k.game_minutes_today ? el('p', { class: 'muted small' }, `${t('games_today')}: ${mins(k.game_minutes_today)}`) : null,
        k.apps.length ? el('div', {}, k.apps.slice(0, 8).map(([a, m]) => bar(appName(a), m))) : el('p', { class: 'muted small' }, k.devices ? t('no_usage_yet') : t('assign_devices_hint'))))) : el('p', { class: 'muted' }, '—'),
        el('p', { class: 'muted small' }, t('usage_note'))),
      icard('devices', t('home_devices'), el('p', { class: 'muted' }, t('home_devices_help')), el('div', { class: 'row gap center wrap' }, discoverBtn(), n.protect.via_router ? el('span', { class: 'muted small' }, t('via_router_note')) : null), n.protect.clients.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, t('device')), el('th', {}, t('status')), el('th', {}, t('child')), el('th', {}, 'IP'), el('th', {}, t('online_today')), el('th', {}, t('top_app')), el('th', {}, t('last_seen')))),
        el('tbody', {}, n.protect.clients.map(devRow)))) : el('p', { class: 'muted' }, t('no_home_devices'))),
      icard('shield', t('rules_title'), el('p', { class: 'muted' }, t('rules_help')), el('div', { class: 'row gap center' }, el('span', {}, t('rules_for')), target), box));
  }

  // ─── family schedule: school days / weekend / holiday, Ramadan, prayer times ───
  const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  function scheduleCard(f) {
    const s = f.schedule;
    const put = async (b) => { try { await api('PUT', '/api/family/schedule', b); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } };
    const sw = (checked, onchange) => el('label', { class: 'toggle' }, el('input', { type: 'checkbox', class: 'switch', checked, onchange: (e) => onchange(e.target.checked) }), el('span', { class: 'toggle-ui', 'aria-hidden': 'true' }));
    const row = (icon, title, help, control) => el('div', { class: 'sch-row' }, el('span', { class: 'sch-ic' }, ic(icon, 18)), el('div', { class: 'sch-tx' }, el('strong', {}, title), el('span', { class: 'muted small' }, help)), control);
    const shift = el('select', { class: 'input-sm', onchange: (e) => put({ ramadan_shift: Number(e.target.value) }) }, [30, 60, 90, 120].map((m) => el('option', { value: m, selected: s.ramadan_shift === m }, `+${m} ${t('m_short')}`)));
    const pm = el('select', { class: 'input-sm', onchange: (e) => put({ prayer: { minutes: Number(e.target.value) } }) }, [10, 15, 20, 30].map((m) => el('option', { value: m, selected: s.prayer.minutes === m }, `${m} ${t('m_short')}`)));
    return icard('calendar', t('sch_title'),
      el('div', { class: 'day-type' }, el('span', { class: 'pill dt-' + f.day_type }, t('dt_' + f.day_type)), el('span', { class: 'muted small' }, t('sch_daytype_help'))),
      row('sun', t('sch_vacation'), t('sch_vacation_help'), sw(s.vacation, (v) => put({ vacation: v }))),
      row('moon', t('sch_ramadan'), t('sch_ramadan_help'), el('div', { class: 'row gap center' }, s.ramadan ? shift : null, sw(s.ramadan, (v) => put({ ramadan: v })))),
      row('clock', t('sch_prayer'), t('sch_prayer_help'), el('div', { class: 'row gap center' }, s.prayer.on ? pm : null, sw(s.prayer.on, (v) => put({ prayer: { on: v } })))),
      s.prayer.on ? el('div', { class: 'prayer-times' }, PRAYERS.map((k) => el('div', { class: 'pt' + (f.prayer_now?.prayer === k ? ' now' : '') + (k === 'fajr' && !s.prayer.fajr ? ' off' : '') }, el('span', {}, t('pr_' + k)), el('b', { dir: 'ltr' }, f.prayer_times[k]))),
        el('label', { class: 'check small' }, el('input', { type: 'checkbox', checked: s.prayer.fajr, onchange: (e) => put({ prayer: { fajr: e.target.checked } }) }), ' ', t('sch_fajr'))) : null,
      row('moon', t('sch_late'), t('sch_late_help'), sw(s.late_alerts, (v) => put({ late_alerts: v }))),
      row('sparkles', t('sch_newapp'), t('sch_newapp_help'), sw(s.new_app_alerts, (v) => put({ new_app_alerts: v }))));
  }

  // ─── today: time left, rewards, children's requests ───
  function familyToday(f) {
    const mins = (m) => `${m} ${t('m_short')}`;
    const act = async (fn) => { try { await fn(); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } };
    const pending = f.requests.filter((r) => r.status === 'pending');
    const kidName2 = (id) => S.children.find((c) => c.id === id)?.name || '';
    return icard('gift', t('ft_title'),
      pending.length ? el('div', { class: 'req-list' }, pending.map((r) => el('div', { class: 'req' },
        el('span', { class: 'req-ic' }, { more_time: '⏳', homework: '📚', reading: '📖', chores: '🧹' }[r.kind] || '⏳'),
        el('div', { class: 'req-tx' }, el('strong', {}, `${kidName2(r.child_id)} ${t('rq_' + r.kind)}`), el('span', { class: 'muted small' }, `${ago(r.created_at)} · ${t('ft_asks')} ${mins(r.minutes)}`)),
        el('div', { class: 'row gap' }, btn(`${t('ft_approve')} +${r.minutes}`, () => act(() => api('POST', '/api/family/requests/' + r.id, { approve: true })), 'btn btn-primary btn-sm', 'check'),
          btn(t('ft_decline'), () => act(() => api('POST', '/api/family/requests/' + r.id, { approve: false })), 'btn btn-ghost btn-sm'))))) : null,
      f.today.length ? el('div', { class: 'ft-kids' }, f.today.map((k) => {
        const pct = k.limit ? Math.min(100, Math.round((k.used / (k.limit + k.bonus)) * 100)) : 0;
        return el('div', { class: 'ft-kid' },
          el('div', { class: 'ft-head' }, el('span', { class: 'ft-av' }, k.avatar || '🙂'), el('div', {}, el('strong', {}, k.name), el('span', { class: 'muted small' }, k.limit ? `${t('ft_games')}: ${mins(k.used)} / ${mins(k.limit + k.bonus)}${k.bonus ? ` (${t('ft_incl_bonus')} +${k.bonus})` : ''}` : t('ft_no_limit'))),
            k.limit ? el('span', { class: 'ft-left' + (k.left === 0 ? ' out' : '') }, el('b', {}, String(k.left)), el('span', {}, t('ft_left'))) : null),
          k.limit ? el('div', { class: 'ft-bar' }, el('span', { style: `width:${pct}%` })) : null,
          el('div', { class: 'row gap wrap' }, [['📚', 'homework', 20], ['📖', 'reading', 15], ['⭐', 'reward', 30]].map(([e, why, m]) => el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => act(() => api('POST', '/api/family/bonus', { child_id: k.child_id, minutes: m, reason: why })) }, `${e} +${m} ${t('rw_' + why)}`))));
      })) : el('p', { class: 'muted' }, t('no_children')),
      el('p', { class: 'muted small' }, ic('info', 13), ' ', t('ft_note')));
  }
  const ACT_IC = { new_app: 'sparkles', late_night: 'moon', request: 'clock', bonus: 'gift' };
  function activityCard(f) {
    const kidName2 = (id) => S.children.find((c) => c.id === id)?.name || '';
    const label = (a) => a.kind === 'new_app' ? t('act_new_app').replace('{app}', appLabel(a.detail)) : a.kind === 'late_night' ? t('act_late').replace('{dev}', a.detail || a.ip) : a.kind === 'request' ? t('rq_' + a.detail) : a.kind === 'outage' ? t('act_outage').replace('{m}', a.detail) : a.kind === 'bonus' ? (() => { const [m, why] = String(a.detail).split('|'); const k = 'rw_' + (why || 'reward'); return `${t('act_bonus')} +${m} ${t('m_short')} · ${t(k) !== k ? t(k) : why}`; })() : a.detail;
    return icard('pulse', t('act_title'), f.activity.length ? el('ul', { class: 'act-list' }, f.activity.slice(0, 12).map((a) => el('li', { class: 'act-' + a.kind },
      el('span', { class: 'act-ic' }, ic(ACT_IC[a.kind] || 'info', 15)), el('span', { class: 'act-tx' }, el('strong', {}, kidName2(a.child_id)), ' ', label(a)), el('span', { class: 'muted small' }, ago(a.created_at))))) : el('p', { class: 'muted' }, t('act_none')));
  }
  function moodCard(f) {
    const kidName2 = (id) => S.children.find((c) => c.id === id)?.name || '';
    return icard('heart', t('mood_title'), el('p', { class: 'muted small' }, t('mood_help')), el('div', { class: 'mood-list' }, f.mood.map((m) => {
      const max = Math.max(1, ...m.weeks.map((w) => w.bullying + w.selfharm + w.grooming));
      return el('div', { class: 'mood mood-' + m.level },
        el('div', { class: 'mood-head' }, el('strong', {}, kidName2(m.child_id)), el('span', { class: 'pill mood-pill' }, t('mood_' + m.level))),
        el('div', { class: 'mood-bars', title: t('mood_bars') }, m.weeks.map((w, i) => {
          const h = (n) => Math.round((n / max) * 100);
          return el('div', { class: 'mood-col' }, el('div', { class: 'mood-stack' }, el('span', { class: 'mb-g', style: `height:${h(w.grooming)}%` }), el('span', { class: 'mb-s', style: `height:${h(w.selfharm)}%` }), el('span', { class: 'mb-b', style: `height:${h(w.bullying)}%` })), el('small', {}, i === 3 ? t('mood_this_week') : `-${3 - i}`));
        })),
        el('p', { class: 'small' }, t('mood_advice_' + m.level)), m.late_nights ? el('p', { class: 'muted small' }, ic('moon', 13), ' ', t('mood_late').replace('{n}', m.late_nights)) : null);
    })), el('div', { class: 'mood-legend muted small' }, el('span', { class: 'lg lg-b' }), t('mood_l_bullying'), el('span', { class: 'lg lg-s' }), t('mood_l_selfharm'), el('span', { class: 'lg lg-g' }), t('mood_l_grooming')));
  }
  let APPS_META = null;
  const appLabel = (id) => { const a = APPS_META?.find((x) => x.id === id); return a ? (S.lang === 'ar' ? a.ar : a.en) : id; };

  const protBadge = (c) => c.router ? el('span', { class: 'badge sev-none' }, '✓ ', t('dev_router')) :
    c.protected ? el('span', { class: 'badge sev-none', title: c.via_router ? t('dev_via_router_tip') : '' }, '✓ ', t(c.via_router ? 'dev_via_router' : 'dev_protected')) :
    el('span', { class: 'badge sev-medium', title: t('dev_unprotected_tip') }, t('dev_unprotected'));
  const discoverBtn = () => btn(t('discover_all'), async (ev) => {
    const b = ev.currentTarget; b.disabled = true; const old = b.textContent; b.textContent = t('discovering');
    try { const r = await api('POST', '/api/lan/discover'); toast(t('discover_done').replace('{n}', r.found).replace('{a}', r.added).replace('{h}', r.named), 'ok'); render(); }
    catch (e) { toast(errMsg(e), 'warn'); b.disabled = false; b.textContent = old; }
  }, 'btn btn-primary btn-sm', 'devices');

  // How a new device joins the home Wi-Fi: at once (default), or after the person on it agrees on a page
  function admitChoice(portalOn, title = true) {
    const opt = (v, title, help, icon) => el('label', { class: 'admit-opt' + ((v === 'consent') === Boolean(portalOn) ? ' on' : '') },
      el('input', { type: 'radio', name: 'admit-mode', value: v, checked: (v === 'consent') === Boolean(portalOn), onchange: async () => {
        try { await api('PATCH', '/api/portal/settings', { enabled: v === 'consent' }); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); }
      } }), el('span', { class: 'admit-ic' }, ic(icon, 20)), el('span', {}, el('strong', {}, title), el('span', { class: 'muted small' }, help)));
    return el('div', { class: 'admit' }, title ? el('h4', {}, ic('userCheck', 16), ' ', t('admit_title')) : null,
      el('div', { class: 'admit-opts' }, opt('instant', t('admit_instant'), t('admit_instant_help'), 'check'), opt('consent', t('admit_consent'), t('admit_consent_help'), 'userCheck')));
  }
  // Whole-home protection: every device that uses the home Wi-Fi goes through AMAN's filter (via the router's DNS)
  function protectCard(p) {
    const all = p.safe_search && p.block_bypass && p.new_device_alerts;
    const sw = el('input', { type: 'checkbox', checked: all, class: 'switch' });
    sw.addEventListener('change', async () => {
      try { await api('PATCH', '/api/portal/settings', { safe_search: sw.checked, block_bypass: sw.checked, new_device_alerts: sw.checked }); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); }
    });
    const ok = (b, yes, no) => el('li', { class: b ? 'ok' : 'todo' }, ic(b ? 'check' : 'clock', 16), ' ', b ? yes : no);
    const learning = p.new_device_alerts && p.protect_since && Date.now() - p.protect_since < 86400000;
    return el('section', { class: 'card portal-card' + (all ? ' on' : '') },
      el('div', { class: 'portal-head' },
        el('div', { class: 'portal-badge' }, ic('home', 28)),
        el('div', { class: 'portal-title' }, el('h2', { class: 'card-title' }, t('protect_title')), el('p', { class: 'muted' }, t('protect_help'))),
        el('label', { class: 'toggle' }, sw, el('span', { class: 'toggle-ui', 'aria-hidden': 'true' }), el('span', {}, all ? t('layer_on') : t('layer_off')))),
      admitChoice(p.portal_enabled),
      el('ul', { class: 'check-list' },
        ok(p.safe_search, t('protect_safe_on'), t('protect_safe_off')),
        ok(p.block_bypass, t('protect_bypass_on'), t('protect_bypass_off')),
        ok(p.new_device_alerts, learning ? t('protect_newdev_learning') : t('protect_newdev_on'), t('protect_newdev_off')),
        ok(p.dns_on_53, t('protect_dns_on'), t('protect_dns_off')),
        ok((p.active_last_hour > 0 && p.dns_on_53) || p.via_router, p.via_router ? t('protect_via_router') : t('protect_using').replace('{n}', p.active_last_hour), t('protect_router_todo').replace('{ip}', p.server_ip))),
      el('details', { class: 'how', open: !p.dns_on_53 || !p.active_last_hour }, el('summary', {}, t('protect_steps')),
        el('ol', {}, [1, 2, 3, 4, 5].map((i) => el('li', {}, t('protect_step_' + i).replaceAll('{ip}', p.server_ip))))),
      el('div', { class: 'row gap center wrap' }, discoverBtn(), p.via_router ? el('span', { class: 'muted small' }, t('via_router_note')) : null),
      p.clients.length ? el('div', {}, el('h4', {}, ic('devices', 15), ' ', t('home_devices')), el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, t('device')), el('th', {}, t('status')), el('th', {}, t('child')), el('th', {}, 'IP'), el('th', {}, t('last_seen')))),
        el('tbody', {}, p.clients.map((c) => el('tr', {}, el('td', {}, c.name || (c.private_mac ? t('maybe_phone') : t('unknown_device'))), el('td', {}, protBadge(c)), el('td', {}, c.child_name || '—'), el('td', { dir: 'ltr' }, c.ip), el('td', {}, c.last_seen ? ago(c.last_seen) : '—'))))))) : null);
  }

  // Router security checklist (protection against break-ins from outside happens on the router)
  const ng_fw = (k) => ['router', 'camera', 'ap', 'switch', 'nas'].includes(k);
  function netguardCard(g) {
    const sw = (checked, onchange) => el('label', { class: 'toggle' }, el('input', { type: 'checkbox', class: 'switch', checked, onchange: (e) => onchange(e.target.checked) }), el('span', { class: 'toggle-ui', 'aria-hidden': 'true' }));
    const inet = g.internet;
    const KIND = { router: '📡', camera: '📷', ap: '📶', switch: '🔀', nas: '🗄', iot: '💡', other: '🔌' };
    const feeds = el('div', { class: 'feed-list' }, g.feeds.map((f) => el('div', { class: 'sch-row' },
      el('span', { class: 'sch-ic' }, ic(f.id === 'ads' ? 'eye' : 'shield', 18)),
      el('div', { class: 'sch-tx' }, el('b', {}, L(f)),
        el('span', { class: 'muted small' }, f.on ? (f.count ? t('ng_feed_count').replace('{n}', f.count.toLocaleString()) + (f.updated_at ? ' · ' + ago(f.updated_at) : '') : t('ng_feed_pending')) : t('ng_feed_off'), f.error ? el('span', { class: 'warn-tx', title: f.error }, ' · ' + t('ng_feed_error')) : null, f.error ? el('small', { class: 'feed-err', dir: 'ltr' }, f.error) : null)),
      sw(f.on, async (on) => { try { await api('PUT', '/api/netguard/feeds/' + f.id, { on }); toast(t('saved'), 'ok'); setTimeout(render, 1500); } catch (e) { toast(errMsg(e), 'warn'); } }))));
    const upd = btn(t('ng_update_now'), async () => { upd.disabled = true; try { const r = await api('POST', '/api/netguard/feeds/update'); const bad = Object.entries(r.result).filter(([, v]) => v === 'error').map(([k]) => k); toast(bad.length ? t('ng_update_partial').replace('{l}', bad.join(', ')) : t('ng_updated').replace('{n}', r.blocklist_size.toLocaleString()), bad.length ? 'warn' : 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); upd.disabled = false; } }, 'btn-ghost btn-sm', 'refresh');
    const due = (x) => !x || Date.now() - x > g.fw_days * 86400000;
    const ORDER = ['router', 'camera', 'ap', 'switch', 'nas', 'iot', 'other'];
    const groups = ORDER.map((k) => [k, g.gear.filter((d) => d.kind === k)]).filter(([, l]) => l.length);
    const devRow = (d) => el('div', { class: 'gear' + (d.fw && due(d.fw_checked) ? ' due' : '') },
      el('span', { class: 'gear-ic' }, KIND[d.kind] || '🔌'),
      el('div', { class: 'gear-tx' }, el('b', {}, d.name || d.ip), el('span', { class: 'muted small', dir: 'ltr' }, d.ip),
        d.fw ? el('span', { class: 'small' }, d.fw_checked ? t('ng_fw_last').replace('{d}', ago(d.fw_checked)) : t('ng_fw_never')) : null,
        d.services ? el('span', { class: 'muted small' }, t('ng_services').replace('{n}', d.services)) : null),
      d.fw ? (due(d.fw_checked) ? btn('', async () => { await api('POST', '/api/lan/' + d.ip + '/fw-checked'); toast(t('saved'), 'ok'); render(); }, 'btn btn-sm btn-ghost btn-icon', 'check') : el('span', { class: 'st st-on' }, '✓')) : null);
    const gear = groups.length ? el('div', { class: 'gear-groups' }, groups.map(([k, list]) => {
      const fw = ng_fw(k); const late = fw ? list.filter((d) => due(d.fw_checked)).length : 0;
      return el('details', { class: 'gear-group', open: late > 0 && list.length <= 8 },
        el('summary', {}, el('span', { class: 'gg-ic' }, KIND[k] || '🔌'), el('b', {}, t('gk_' + k)), el('span', { class: 'pill' }, String(list.length)),
          fw ? (late ? el('span', { class: 'pill warn' }, t('ng_fw_due').replace('{n}', late)) : el('span', { class: 'pill ok' }, '✓ ' + t('ng_fw_ok'))) : el('span', { class: 'muted small' }, t('ng_fw_self')),
          fw && late ? btn(t('ng_fw_all'), async (e) => { e.preventDefault(); e.stopPropagation(); if (!confirm(t('ng_fw_all_confirm').replace('{n}', list.length))) return; const r = await api('POST', '/api/netguard/fw-checked', { kind: k }); toast(t('ng_fw_all_done').replace('{n}', r.count), 'ok'); render(); }, 'btn btn-sm', 'check') : null),
        el('div', { class: 'gear-list' }, list.map(devRow)));
    })) : el('p', { class: 'muted small' }, t('ng_no_gear'));
    return icard('shield', t('ng_title'),
      el('p', { class: 'muted small' }, t('ng_help')),
      el('div', { class: 'net-status ' + (inet.online ? 'on' : 'off') },
        el('span', { class: 'ns-dot' }),
        el('div', {}, el('b', {}, inet.online ? t('ng_online') : t('ng_offline')),
          el('span', { class: 'muted small' }, [inet.latency_ms != null ? t('ng_latency').replace('{ms}', inet.latency_ms) : null, inet.uptime != null ? t('ng_uptime').replace('{p}', inet.uptime) : null, inet.slow ? t('ng_slow') : null].filter(Boolean).join(' · ') || t('ng_measuring'))),
        inet.outages.length ? el('span', { class: 'pill' }, t('ng_outages').replace('{n}', inet.outages.length)) : null),
      el('h3', { class: 'sub-title' }, t('ng_feeds')), feeds, el('div', { class: 'row-end' }, upd),
      el('h3', { class: 'sub-title' }, t('ng_gear')), el('p', { class: 'muted small' }, t('ng_gear_help')), gear,
      el('div', { class: 'note' }, ic('info', 14), ' ', g.gateway ? t('ng_gw_watch').replace('{ip}', g.gateway.ip) : t('ng_gw_wait')));
  }
  function routerCard() {
    return icard('shieldCheck', t('router_title'), el('p', { class: 'muted' }, t('router_help')),
      el('ol', { class: 'steps' }, [1, 2, 3, 4, 5, 6, 7, 8].map((i) => el('li', {}, t('router_' + i)))),
      el('p', { class: 'notice' }, ic('lock', 16), t('router_aman')));
  }

  function portalCard(c) {
    const enabled = el('input', { type: 'checkbox', checked: c.settings.enabled, class: 'switch' });
    const days = el('input', { type: 'number', min: 1, max: 365, value: c.settings.consent_days, class: 'input-sm' });
    const hours = el('input', { type: 'number', min: 1, max: 720, value: c.settings.offline_hours, class: 'input-sm' });
    const save = async () => { try { await api('PATCH', '/api/portal/settings', { enabled: enabled.checked, consent_days: Number(days.value), offline_hours: Number(hours.value) }); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } };
    enabled.addEventListener('change', save);
    const exIp = el('input', { placeholder: '192.168.1.50', dir: 'ltr' });
    const exName = el('input', { placeholder: t('exempt_name_ph'), maxlength: 60 });
    const exempt = async (ip, name) => { try { await api('POST', '/api/consents/exempt', { ip, name }); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } };
    const active = c.consents.filter((x) => x.active);
    const roleIc = { child: 'gamepad', adult: 'userCheck', guest: 'users', device: 'server' };
    return el('section', { class: 'card portal-card' + (c.settings.enabled ? ' on' : '') },
      el('div', { class: 'portal-head' },
        el('div', { class: 'portal-badge' }, ic('userCheck', 28)),
        el('div', { class: 'portal-title' }, el('h2', { class: 'card-title' }, t('portal_title')), el('p', { class: 'muted' }, t('portal_help'))),
        el('label', { class: 'toggle' }, enabled, el('span', { class: 'toggle-ui', 'aria-hidden': 'true' }), el('span', {}, c.settings.enabled ? t('layer_on') : t('layer_off')))),
      el('div', { class: 'kv-grid' },
        el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('portal_url')), el('a', { href: c.portal_url, target: '_blank', rel: 'noopener', dir: 'ltr' }, c.portal_url)),
        el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('consent_days')), el('div', { class: 'row gap center' }, days, btn(t('save'), save, 'btn btn-sm'))),
        el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('offline_hours')), el('div', { class: 'row gap center' }, hours, btn(t('save'), save, 'btn btn-sm'))),
        el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('consented_devices')), el('strong', {}, String(active.length))),
        el('div', { class: 'kv' }, el('span', { class: 'muted' }, t('pending_devices')), el('strong', {}, String(c.pending.length)))),
      c.dns_port !== 53 || c.portal_port !== 80 ? el('p', { class: 'notice' }, ic('info', 16), t('portal_ports_note').replace('{dns}', c.dns_port).replace('{http}', c.portal_port)) : null,
      el('details', { class: 'how' }, el('summary', {}, t('portal_how')), el('ol', {}, [1, 2, 3, 4].map((i) => el('li', {}, t('portal_how_' + i))))),
      c.pending.length ? el('div', {}, el('h4', {}, ic('clock', 15), ' ', t('pending_devices')), el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'IP'), el('th', {}, t('first_seen')), el('th', {}, t('queries')), el('th', {}, ''))),
        el('tbody', {}, c.pending.map((p) => el('tr', {}, el('td', { dir: 'ltr' }, p.ip), el('td', {}, ago(p.first_seen)), el('td', {}, String(p.queries)), el('td', {}, btn(t('exempt'), () => exempt(p.ip, t('exempt_device')), 'btn btn-sm', 'check')))))))) : null,
      el('h4', {}, ic('shieldCheck', 15), ' ', t('consents_list')),
      c.consents.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, t('name')), el('th', {}, t('role')), el('th', {}, 'IP'), el('th', {}, t('when')), el('th', {}, t('status')), el('th', {}, ''))),
        el('tbody', {}, c.consents.slice(0, 50).map((x) => el('tr', { class: x.active ? '' : 'dim' },
          el('td', {}, x.name || '—', x.child_name ? el('small', { class: 'muted' }, ` → ${x.child_name}`) : null),
          el('td', {}, el('span', { class: 'role-tag' }, ic(roleIc[x.role] || 'users', 14), t('role_' + x.role))),
          el('td', { dir: 'ltr' }, x.ip), el('td', {}, ago(x.accepted_at)),
          el('td', {}, x.active ? el('span', { class: 'badge sev-none' }, ic('check', 13), x.kind === 'exempt' ? t('exempt') : x.kind === 'parent' ? t('by_parent') : t('active')) : el('span', { class: 'pill' }, x.revoked_at ? t('revoked') : t('expired'))),
          el('td', {}, x.active ? btn(t('revoke'), async () => { if (confirm(t('revoke') + '?')) { await api('DELETE', '/api/consents/' + x.id); render(); } }, 'btn btn-sm btn-ghost', 'x') : null)))))) : el('p', { class: 'muted' }, '—'),
      el('details', { class: 'how' }, el('summary', {}, t('exempt_add')), el('p', { class: 'muted small' }, t('exempt_help')),
        el('div', { class: 'row gap wrap' }, exIp, exName, btn(t('exempt'), () => exempt(exIp.value.trim(), exName.value.trim() || t('exempt_device')), 'btn btn-primary', 'plus'))));
  }

  // ─── download / install ──────────────────────────────────────
  function publicTop() {
    return el('header', { class: 'public-top' }, el('a', { class: 'brand', href: '#/' }, el('img', { src: BASE + '/icon.svg', alt: '', width: 36, height: 36 }), el('div', {}, el('strong', {}, t('app')), el('small', {}, 'AMAN AI'))),
      el('div', { class: 'row gap' }, btn(t('lang_switch'), switchLang, 'btn btn-ghost btn-sm', 'languages'), el('a', { class: 'btn btn-primary btn-sm', href: '#/login' }, ic('userCheck', 16), t('login'))));
  }
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  async function viewDownload() {
    const info = await api('GET', '/api/download/info');
    const ua = navigator.userAgent;
    const mine = /iPad|Macintosh.*Mobile/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ipad' : /iPhone/.test(ua) ? 'iphone' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : 'other';
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches;
    const install = async () => {
      if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; if (r.outcome === 'accepted') toast(t('installed'), 'ok'); installEvt = null; }
      else toast(t('install_manual'), 'info');
    };
    const steps = (k) => el('ol', { class: 'steps' }, (DL_STEPS[k][S.lang] || DL_STEPS[k].en).map((x) => el('li', {}, x.replace('{url}', info.app_url).replace('{ip}', info.server_ip))));
    const plat = (k, icon, title, actions) => el('section', { class: 'card dl-card' + (mine === k ? ' mine' : '') },
      el('div', { class: 'dl-head' }, el('span', { class: 'dl-ic' }, ic(icon, 30)), el('div', {}, el('h2', {}, title), mine === k ? el('span', { class: 'pill pill-new' }, t('this_device')) : null)),
      el('div', { class: 'dl-actions' }, actions), steps(k));
    return el('div', { class: 'stack' },
      el('section', { class: 'dl-hero' },
        el('div', { class: 'dl-hero-ic' }, ic('download', 40)),
        el('div', {}, el('h2', {}, t('dl_title')), el('p', {}, t('dl_sub')),
          el('div', { class: 'row gap wrap' },
            standalone ? el('span', { class: 'badge sev-none' }, ic('check', 14), t('installed')) : btn(t('install_app'), install, 'btn btn-light', 'download'),
            el('span', { class: 'dl-addr', dir: 'ltr' }, ic('server', 16), info.app_url)))),
      el('div', { class: 'dl-grid' },
        plat('windows', 'windows', 'Windows', [el('a', { class: 'btn btn-primary', href: BASE + '/download/windows-setup.cmd', download: 'AMAN-Setup.cmd' }, ic('download', 16), t('dl_windows')), btn(t('install_app'), install, 'btn', 'monitor')]),
        plat('browser', 'globe', t('dl_browser_title'), [el('a', { class: 'btn btn-primary', href: BASE + '/download/aman-browser.zip', download: 'aman-browser.zip' }, ic('download', 16), t('dl_browser')), el('a', { class: 'btn', href: BASE + '/download/windows-browser-safety.cmd', download: 'AMAN-Browser-Safety.cmd' }, ic('lock', 16), t('dl_browser_policy'))]),
        plat('android', 'android', 'Android', [btn(t('install_app'), install, 'btn btn-primary', 'download')]),
        plat('iphone', 'phone', 'iPhone', [el('a', { class: 'btn btn-primary', href: BASE + '/download/aman.mobileconfig' }, ic('download', 16), t('dl_profile'))]),
        plat('ipad', 'tablet', 'iPad', [el('a', { class: 'btn btn-primary', href: BASE + '/download/aman.mobileconfig' }, ic('download', 16), t('dl_profile'))])),
      el('section', { class: 'card dl-note' }, el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('lock', 18)), t('dl_trust_title')), el('ul', { class: 'check-list' }, [1, 2, 3, 4].map((i) => el('li', {}, ic('check', 16), t('dl_trust_' + i))))));
  }
  const DL_STEPS = {
    windows: { ar: ['نزّل ملف الإعداد AMAN-Setup.cmd وافتحه (زر يمين ← تشغيل كمسؤول إذا طُلب).', 'الملف يعرض ما سيفعله قبل التنفيذ: ضبط DNS على سيرفر أمان {ip} (عند تفعيل المنفذ 53)، وإنشاء اختصار على سطح المكتب.', 'سجّل دخول الطفل في التطبيق، ثم ثبّته من قائمة المتصفح "تثبيت التطبيق".', 'للإلغاء: احذف الاختصار وأعد DNS إلى تلقائي.'], en: ['Download AMAN-Setup.cmd and open it (right-click → Run as administrator if asked).', 'The file shows what it will do first: set DNS to the AMAN server {ip} (when port 53 is enabled) and create a desktop shortcut.', 'Sign the child in, then install from the browser menu "Install app".', 'To undo: delete the shortcut and set DNS back to automatic.'] },
    android: { ar: ['افتح {url} في Chrome على جهاز الطفل.', 'اضغط "تثبيت التطبيق" (أو القائمة ⋮ ← تثبيت / إضافة إلى الشاشة الرئيسية).', 'سجّل دخول الطفل برمز العائلة والرمز السري.', 'عند الاتصال بشبكة المنزل ستظهر صفحة الموافقة تلقائياً.'], en: ['Open {url} in Chrome on the child\'s device.', 'Tap "Install app" (or menu ⋮ → Install / Add to Home screen).', 'Sign the child in with the family code and PIN.', 'When joining the home Wi-Fi the consent page appears automatically.'] },
    iphone: { ar: ['افتح هذه الصفحة في Safari واضغط "تنزيل ملف التعريف".', 'الإعدادات ← تم تنزيل ملف التعريف ← تثبيت. يضيف أيقونة أمان فقط ويمكن حذفه.', 'أو: مشاركة ← "إضافة إلى الشاشة الرئيسية".', 'فعّل "مدة استخدام الجهاز" و"أمان التواصل" من Apple لحماية إضافية.'], en: ['Open this page in Safari and tap "Download profile".', 'Settings → Profile Downloaded → Install. It only adds the AMAN icon and can be removed.', 'Or: Share → "Add to Home Screen".', 'Enable Apple Screen Time and Communication Safety for extra protection.'] },
  };
  DL_STEPS.browser = {
    ar: ['على كمبيوتر الطفل: نزّل aman-browser.zip وفك الضغط (زر يمين ← استخراج الكل).', 'افتح edge://extensions (أو chrome://extensions) وفعّل "وضع المطور".', 'اضغط "تحميل غير مضغوط" واختر مجلد aman-browser.', 'اضغط أيقونة أمان في المتصفح واكتب كود ربط من صفحة الأجهزة.', 'اختياري ومهم: شغّل AMAN-Browser-Safety.cmd كمسؤول لتفعيل البحث الآمن الإجباري في Google وBing وYouTube وإيقاف التصفح الخاص (InPrivate).', 'يقرأ كلمات البحث فقط (Google وBing وYouTube) ويظهر للطفل شرح واضح؛ عند البحث عن إيذاء النفس يرى صفحة دعم وأرقام المساعدة ويصلك تنبيه.'],
    en: ['On the child\'s computer: download aman-browser.zip and extract it.', 'Open edge://extensions (or chrome://extensions) and turn on "Developer mode".', 'Click "Load unpacked" and choose the aman-browser folder.', 'Click the AMAN icon and enter a pairing code from the Devices page.', 'Optional but important: run AMAN-Browser-Safety.cmd as administrator to force SafeSearch on Google, Bing and YouTube and turn off private windows.', 'Reads search words only (Google, Bing, YouTube) with a clear notice for the child; a self-harm search shows a support page with helplines and alerts you.'],
  };
  DL_STEPS.ipad = DL_STEPS.iphone; DL_STEPS.other = DL_STEPS.android;

  // ─── pairing by parent code ──────────────────────────────────
  function pairingCard(fixedChild) {
    const childSel = fixedChild ? null : el('select', {}, S.children.map((c) => el('option', { value: c.id }, c.name)));
    const pw = el('input', { type: 'password', minlength: 4, maxlength: 64, autocomplete: 'new-password', placeholder: t('removal_pw_ph') });
    const out = el('div');
    let timer = null;
    const make = async () => {
      try {
        const r = await api('POST', '/api/pairing', { child_id: Number(fixedChild?.id || childSel.value), removal_password: pw.value || undefined });
        const left = el('span', { class: 'mono' });
        clearInterval(timer);
        const tick = () => { const s = Math.max(0, Math.round((r.expires_at - Date.now()) / 1000)); left.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (!s) { clearInterval(timer); out.replaceChildren(el('p', { class: 'muted' }, t('code_expired'))); } };
        timer = setInterval(tick, 1000); tick();
        out.replaceChildren(el('div', { class: 'pair-box' },
          el('div', { class: 'pair-code', dir: 'ltr' }, r.code.slice(0, 3), el('span', {}, ' '), r.code.slice(3)),
          el('p', { class: 'muted' }, `${r.child_name} · ${t('valid_for')} `, left, ` · ${t('one_time')}`),
          el('ol', { class: 'steps' }, el('li', {}, t('pair_step_1')), el('li', {}, t('pair_step_2'), ' ', el('code', { dir: 'ltr' }, r.portal_url)), el('li', {}, t('pair_step_3')), r.with_profile ? el('li', {}, t('pair_step_ios')) : null)));
        pw.value = '';
      } catch (e) { toast(errMsg(e), 'warn'); }
    };
    return el('section', { class: 'card pair-card' },
      el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('key', 18)), t('pair_title')),
      el('p', { class: 'muted' }, t('pair_help')),
      el('div', { class: 'row gap wrap' }, childSel ? field(t('child'), childSel) : null, field(t('removal_pw'), pw, t('removal_pw_hint')), btn(t('pair_btn'), make, 'btn btn-primary', 'key')),
      out,
      el('details', { class: 'how' }, el('summary', {}, t('lock_title')), el('ul', { class: 'check-list' }, ['lock_ios', 'lock_android', 'lock_windows', 'lock_router'].map((k) => el('li', {}, ic('lock', 16), t(k))))));
  }

  // ─── devices ─────────────────────────────────────────────────
  const DEVICE_STEPS = {
    windows: { ar: ['افتح رابط أمان في Edge/Chrome على جهاز الطفل وسجّل دخوله كطفل.', 'من قائمة المتصفح اختر "تثبيت التطبيق" ليظهر أمان مع زر الاستغاثة.', 'اضبط DNS في إعدادات الشبكة على عنوان السيرفر (أو من الراوتر).'], en: ['Open the AMAN link in Edge/Chrome on the child\'s PC and sign in as the child.', 'From the browser menu choose "Install app" to get AMAN with the SOS button.', 'Set DNS in network settings to the server address (or via the router).'] },
    android: { ar: ['افتح رابط أمان في Chrome وسجّل دخول الطفل.', 'اختر "إضافة إلى الشاشة الرئيسية".', 'الإعدادات ← Wi-Fi ← الشبكة ← IP ثابت/DNS: عنوان السيرفر.'], en: ['Open the AMAN link in Chrome and sign in as the child.', 'Choose "Add to Home screen".', 'Settings → Wi-Fi → network → static IP/DNS: server address.'] },
    iphone: { ar: ['افتح رابط أمان في Safari وسجّل دخول الطفل.', 'مشاركة ← "إضافة إلى الشاشة الرئيسية".', 'الإعدادات ← Wi-Fi ← (i) ← تكوين DNS ← يدوي: عنوان السيرفر.', 'فعّل "مدة استخدام الجهاز" و"أمان التواصل" من Apple.'], en: ['Open the AMAN link in Safari and sign in as the child.', 'Share → "Add to Home Screen".', 'Settings → Wi-Fi → (i) → Configure DNS → Manual: server address.', 'Enable Apple Screen Time and Communication Safety.'] },
    connector: { ar: ['استخدم الرمز في موصل Minecraft أو Discord (راجع docs/INTEGRATIONS.md).', 'يرسل الموصل الرسائل إلى /api/ingest مع ترويسة Authorization: Bearer <الرمز>.'], en: ['Use the token in the Minecraft or Discord connector (see docs/INTEGRATIONS.md).', 'The connector posts messages to /api/ingest with header Authorization: Bearer <token>.'] },
  };
  DEVICE_STEPS.ipad = DEVICE_STEPS.iphone; DEVICE_STEPS.mac = DEVICE_STEPS.windows;

  async function viewDevices() {
    const devices = await api('GET', '/api/devices');
    const result = el('div');
    const kinds = ['windows', 'android', 'iphone', 'ipad', 'mac', 'console', 'connector', 'other'];
    const form = el('form', { class: 'form grid-form', onsubmit: async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      d.child_id = Number(d.child_id); if (!d.ip) delete d.ip;
      try {
        const r = await api('POST', '/api/devices', d);
        const steps = DEVICE_STEPS[r.kind];
        result.replaceChildren(el('div', { class: 'token-box' }, el('p', {}, t('token_once')), el('code', { class: 'mono token' }, r.token), btn(t('copy'), () => { navigator.clipboard?.writeText(r.token); toast(t('copied'), 'ok'); }, 'btn btn-sm')),
          steps ? el('div', {}, el('h4', {}, t('device_steps_title')), el('ol', {}, (steps[S.lang] || steps.en).map((s) => el('li', {}, s)))) : null);
        e.target.reset();
        const list = await api('GET', '/api/devices'); listBox.replaceChildren(deviceTable(list));
      } catch (err) { toast(errMsg(err), 'warn'); }
    } },
    field(t('child'), el('select', { name: 'child_id', required: true }, S.children.map((c) => el('option', { value: c.id }, c.name)))),
    field(t('name'), el('input', { name: 'name', required: true, maxlength: 60, placeholder: 'iPad' })),
    field(t('kind'), el('select', { name: 'kind' }, kinds.map((k) => el('option', { value: k }, k)))),
    field(t('ip_optional'), el('input', { name: 'ip', dir: 'ltr', placeholder: '192.168.1.23' })),
    el('div', { class: 'form-actions' }, el('button', { class: 'btn btn-primary', type: 'submit' }, t('add_device'))));
    const deviceTable = (list) => list.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, el('th', {}, t('name')), el('th', {}, t('child')), el('th', {}, t('kind')), el('th', {}, 'IP'), el('th', {}, t('last_seen')), el('th', {}, t('protection')), el('th', {}, ''))),
      el('tbody', {}, list.map((d) => {
        const ip = el('input', { value: d.ip || '', dir: 'ltr', class: 'input-sm', placeholder: '192.168.x.x' });
        return el('tr', {}, el('td', {}, d.name), el('td', {}, childName(d.child_id)), el('td', {}, d.kind),
          el('td', {}, ip, btn('', async () => { try { await api('PATCH', '/api/devices/' + d.id, { ip: ip.value }); toast(t('saved'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-sm btn-ghost btn-icon', 'check')),
          el('td', {}, d.last_seen ? ago(d.last_seen) : t('never')),
          el('td', {}, d.watch ? (d.offline ? el('span', { class: 'badge sev-high' }, ic('shieldAlert', 13), t('dev_offline')) : el('span', { class: 'badge sev-none' }, ic('shieldCheck', 13), t('dev_watched'))) : el('span', { class: 'pill' }, '—')),
          el('td', {}, btn('', async () => { if (confirm(t('delete') + '?')) { await api('DELETE', '/api/devices/' + d.id); render(); } }, 'btn btn-sm btn-ghost btn-icon', 'trash')));
      })))) : el('p', { class: 'muted' }, '—');
    const listBox = el('div', {}, deviceTable(devices));
    return el('div', { class: 'stack' }, S.children.length ? pairingCard() : null, icard('devices', t('devices'), listBox), el('details', { class: 'card how' }, el('summary', {}, t('add_device_manual')), S.children.length ? form : el('p', { class: 'muted' }, t('no_children')), result));
  }

  // ─── integrations ────────────────────────────────────────────
  async function viewIntegrations() {
    const list = await api('GET', '/api/integrations');
    const cls = { working: 'sev-none', ready: 'sev-low', partner: 'sev-medium', native: 'sev-medium' };
    return el('div', { class: 'stack' }, el('div', { class: 'int-grid' }, list.map((p) => el('section', { class: 'card int-card' },
      el('div', { class: 'row gap center' }, el('span', { class: 'int-icon' }, ic(PLATFORM_ICON[p.id] || 'plug', 26)), el('h2', { class: 'card-title' }, p.name), el('span', { class: 'badge ' + cls[p.status] }, t('int_' + p.status))),
      el('h4', {}, t('official')), el('p', {}, S.lang === 'ar' ? p.official_ar : p.official_en),
      el('h4', {}, t('aman_now')), el('p', {}, S.lang === 'ar' ? p.aman_ar : p.aman_en),
      el('h4', {}, t('needs')), el('p', {}, S.lang === 'ar' ? p.needs_ar : p.needs_en)))));
  }

  // ─── reports ─────────────────────────────────────────────────
  async function viewReports() {
    const period = el('select', {}, el('option', { value: 'daily' }, t('daily')), el('option', { value: 'weekly' }, t('weekly')));
    const today = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10);
    const start = el('input', { type: 'date', value: today });
    period.onchange = () => { if (period.value === 'weekly') start.value = new Date(Date.now() + 4 * 3600000 - 6 * 86400000).toISOString().slice(0, 10); else start.value = today; };
    const out = el('div');
    const show = async (data) => out.replaceChildren(renderReport(data));
    const load = async () => show(await api('GET', `/api/reports?period=${period.value}&start=${start.value}`));
    const saved = await api('GET', '/api/reports/saved');
    await load();
    return el('div', { class: 'stack' },
      el('a', { class: 'week-cta no-print', href: '#/weekly' }, el('span', { class: 'sch-ic' }, ic('calendar', 18)), el('div', {}, el('b', {}, t('wk_title')), el('span', { class: 'muted small' }, t('wk_cta'))), ic('chevron', 16)),
      card(t('reports_title'), el('div', { class: 'row gap wrap no-print' }, field(t('nav_reports'), period), field(t('start_date'), start), btn(t('generate'), load, 'btn btn-primary'), btn(t('print'), () => window.print(), 'btn', 'printer')), out),
      el('div', { class: 'no-print' }, card(t('saved_reports'), saved.length ? el('ul', { class: 'rules' }, saved.map((r) => el('li', {}, btn(`${t(r.period)} · ${r.period_start}`, async () => show(await api('GET', '/api/reports/saved/' + r.id)), 'btn btn-sm btn-ghost')))) : el('p', { class: 'muted' }, '—'))));
  }

  function renderReport(r) {
    const total = r.children.reduce((a, c) => a + c.alerts, 0);
    return el('div', { class: 'report' },
      el('h3', {}, `${t(r.period)} · ${r.start}${r.end !== r.start ? ' → ' + r.end : ''}`),
      r.period === 'weekly' ? barChart(r.daily.map((d) => ({ label: d.day.slice(5), value: d.alerts }))) : null,
      !total && !r.children.some((c) => c.analyzed || c.dns_blocked) ? el('p', { class: 'muted' }, t('no_activity')) : null,
      r.children.map((c) => el('div', { class: 'report-child' },
        el('div', { class: 'row gap center' }, el('span', { class: 'avatar' }, c.child.avatar), el('h4', {}, c.child.name), el('span', { class: 'muted' }, `${t('risk_level')}:`), sevBadge(c.level)),
        el('div', { class: 'kv-grid' }, [[t('analyzed'), c.analyzed], [t('flagged'), c.flagged], [t('alerts'), c.alerts], [t('sites_blocked'), c.dns_blocked], ['SOS', c.sos]].map(([k, v]) => el('div', { class: 'kv' }, el('span', { class: 'muted' }, k), el('strong', {}, String(v))))),
        Object.keys(c.by_category).length ? hbars(Object.entries(c.by_category).map(([k, v]) => ({ label: catLabel(k), value: v }))) : null,
        c.recommendations.length ? el('div', {}, el('h5', {}, ic('bulb', 15), ' ' + t('recommendations')), el('ul', {}, c.recommendations.map((x) => el('li', {}, L(x))))) : null)),
      r.unassigned_dns_blocks ? el('p', { class: 'muted' }, `${t('unknown_device')}: ${r.unassigned_dns_blocks} ${t('sites_blocked')}`) : null);
  }

  // ─── settings ────────────────────────────────────────────────
  function skinCard() {
    const defs = [
      ['blue', t('skin_blue'), t('skin_blue_sub'), 'linear-gradient(135deg,#1E63C8,#2E7CF6)'],
      ['green', t('skin_green'), t('skin_green_sub'), 'linear-gradient(135deg,#0f766e,#14b8a6)'],
      ['flag', t('skin_flag'), t('skin_flag_sub'), 'linear-gradient(135deg,#00843D,#00A651)'],
      ['desert', t('skin_desert'), t('skin_desert_sub'), 'linear-gradient(135deg,#B4731F,#E0A33A)'],
      ['mosque', t('skin_mosque'), t('skin_mosque_sub'), 'linear-gradient(135deg,#0E6E78,#B8923A)'],
      ['burj', t('skin_burj'), t('skin_burj_sub'), 'linear-gradient(135deg,#2746B8,#4F79FF)'],
    ];
    const cur = skin();
    return icard('sparkles', t('skin_title'),
      el('p', { class: 'muted small' }, t('skin_help')),
      el('div', { class: 'skin-grid' }, defs.map(([id, name, sub, sw]) =>
        el('button', { type: 'button', class: 'skin-opt' + (cur === id ? ' on' : ''), onclick: () => setSkin(id) },
          el('span', { class: 'skin-sw', style: 'background:' + sw }),
          el('span', {}, el('b', {}, name), el('span', {}, sub))))));
  }

  async function viewSettings() {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    const [sys, audit, parents, me] = await Promise.all([api('GET', '/api/system'), api('GET', '/api/audit'), api('GET', '/api/parents'), api('GET', '/api/me')]);
    const ok = (b) => el('span', { class: 'st ' + (b ? 'st-on' : 'st-idle') }, b ? t('configured') : t('not_configured'));
    const kv = (k, v) => el('div', { class: 'kv' }, el('span', { class: 'muted' }, k), el('strong', {}, v));
    const pw = el('form', { class: 'form', onsubmit: async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); try { await api('PATCH', '/api/me', d); toast(t('saved'), 'ok'); e.target.reset(); } catch (err) { toast(errMsg(err), 'warn'); } } },
      field(t('current_password'), el('input', { type: 'password', name: 'current_password', required: true, autocomplete: 'current-password' })),
      field(t('new_password'), el('input', { type: 'password', name: 'new_password', required: true, minlength: 10, autocomplete: 'new-password' })),
      el('button', { class: 'btn', type: 'submit' }, t('save')));
    const co = el('form', { class: 'form', onsubmit: async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); try { await api('POST', '/api/parents', d); toast(t('saved'), 'ok'); render(); } catch (err) { toast(errMsg(err), 'warn'); } } },
      field(t('name'), el('input', { name: 'name', required: true })), field(t('email'), el('input', { name: 'email', type: 'email', required: true })),
      field(t('password'), el('input', { name: 'password', type: 'password', required: true, minlength: 10, autocomplete: 'new-password' })), el('button', { class: 'btn', type: 'submit' }, t('add')));
    const del = el('form', { class: 'form', onsubmit: async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); try { await api('POST', '/api/family/delete', d); S.me = null; go('#/'); } catch (err) { toast(errMsg(err), 'warn'); } } },
      field(t('family_name'), el('input', { name: 'confirm', required: true })), field(t('password'), el('input', { name: 'password', type: 'password', required: true })), el('button', { class: 'btn btn-danger', type: 'submit' }, t('delete_family')));
    const portalNow = await api('GET', '/api/network').then((x) => x.protect.portal_enabled).catch(() => sys.portal.enabled);
    const [tg, scr, ntfy, pk] = await Promise.all([api('GET', '/api/telegram').catch(() => ({ on: false })), api('GET', '/api/screen').catch(() => ({ on: false })), api('GET', '/api/ntfy').catch(() => ({ on: false })), api('GET', '/api/passkey').catch(() => ({ passkeys: [] }))]);
    const escMin = el('input', { type: 'number', min: 0, max: 1440, value: sys.portal.escalate_minutes ?? 30, style: 'max-width:7rem' });
    const helpC = el('input', { type: 'text', maxlength: 64, value: sys.portal.help_contact || '', placeholder: '+9715… / https://…' });
    const escCard = icard('bell', t('escalate_title'), el('p', { class: 'muted small' }, t('escalate_help')),
      el('div', { class: 'row gap wrap center' }, field(t('escalate_minutes'), escMin),
        btn(t('save'), async () => { try { await api('PATCH', '/api/portal/settings', { escalate_minutes: Number(escMin.value) }); toast(t('saved'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-primary')),
      el('p', { class: 'muted small' }, t('escalate_zero')),
      el('hr', { class: 'soft' }),
      el('p', { class: 'muted small' }, t('help_contact_help')),
      el('div', { class: 'row gap wrap center' }, field(t('help_contact'), helpC),
        btn(t('save'), async () => { try { await api('PATCH', '/api/portal/settings', { help_contact: helpC.value.trim() }); toast(t('saved'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-primary')),
      el('hr', { class: 'soft' }),
      el('p', { class: 'muted small' }, t('region_help')),
      (() => { const regC = el('input', { type: 'text', maxlength: 48, value: sys.portal.region || '', placeholder: t('region_ph') });
        return el('div', { class: 'row gap wrap center' }, field(t('region'), regC),
          btn(t('save'), async () => { try { await api('PATCH', '/api/portal/settings', { region: regC.value.trim() }); toast(t('saved'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-primary')); })());
    const gUntil = sys.portal.guest_until || 0;
    const gActive = gUntil > Date.now();
    const gLeft = gActive ? Math.max(1, Math.round((gUntil - Date.now()) / 60000)) : 0;
    const setGuest = async (hours) => { try { await api('POST', '/api/guest', { hours }); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } };
    const guestCard = icard('users', t('guest_title'),
      el('p', { class: 'muted small' }, t('guest_help')),
      gActive ? el('p', { class: 'ok' }, '🟢 ' + t('guest_on').replace('{m}', gLeft < 90 ? gLeft + ' ' + t('minutes_short') : Math.round(gLeft / 60) + ' ' + t('hours_short'))) : null,
      el('div', { class: 'row gap wrap' },
        [2, 4, 8].map((h) => btn(h + ' ' + t('hours_short'), () => setGuest(h), 'btn btn-sm' + (gActive ? ' btn-ghost' : ' btn-primary'))),
        gActive ? btn(t('guest_stop'), () => setGuest(0), 'btn btn-sm btn-primary', 'x') : null));
    const tUntil = sys.portal.travel_until || 0;
    const tActive = tUntil > Date.now();
    const tLeftD = tActive ? Math.max(1, Math.round((tUntil - Date.now()) / 86400000)) : 0;
    const setTravel = async (days) => { try { await api('POST', '/api/travel', { days }); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } };
    const travelCard = icard('wifi', t('travel_title'),
      el('p', { class: 'muted small' }, t('travel_help')),
      tActive ? el('p', { class: 'ok' }, '🟢 ' + t('travel_on').replace('{d}', tLeftD)) : null,
      el('div', { class: 'row gap wrap' },
        [1, 3, 7].map((d) => btn(d + ' ' + t('days'), () => setTravel(d), 'btn btn-sm' + (tActive ? ' btn-ghost' : ' btn-primary'))),
        tActive ? btn(t('guest_stop'), () => setTravel(0), 'btn btn-sm btn-primary', 'x') : null));
    const demoState = await api('GET', '/api/demo').catch(() => ({ active: false }));
    const demoCard = icard('radar', t('demo_title'),
      el('p', { class: 'muted small' }, t('demo_help')),
      demoState.active ? el('p', { class: 'ok' }, '🟢 ' + t('demo_on')) : null,
      el('div', { class: 'row gap wrap' },
        btn(t('demo_seed'), async () => { try { const r = await api('POST', '/api/demo/seed'); toast(t('demo_seeded').replace('{a}', r.alerts).replace('{c}', r.children), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn' + (demoState.active ? ' btn-ghost' : ' btn-primary'), 'radar'),
        demoState.active ? btn(t('demo_clear'), async () => { if (!confirm(t('demo_clear_confirm'))) return; try { await api('POST', '/api/demo/clear'); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-danger', 'trash') : null));
    const bk = await api('GET', '/api/backups').catch(() => null);
    const reliabilityCard = icard('check', t('ops_title'),
      el('p', { class: 'muted small' }, t('ops_help')),
      el('div', { class: 'kv-grid' },
        kv(t('ops_last_backup'), bk && bk.last
          ? el('span', { class: 'st ' + (bk.stale ? 'st-off' : 'st-on') }, ago(bk.last.at) + ' · ' + Math.round(bk.last.bytes / 1024) + ' KB')
          : el('span', { class: 'st st-off' }, t('ops_no_backup'))),
        kv(t('ops_kept'), bk ? String(bk.backups.length) + ' / ' + bk.keep : '—')),
      el('div', { class: 'row gap wrap' },
        btn(t('ops_backup_now'), async () => { try { await api('POST', '/api/backups'); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-ghost', 'check'),
        btn(t('ops_selftest'), async (ev) => {
          const host = ev.target.closest('.card').querySelector('.selftest-out'); host.textContent = '…';
          try {
            const r = await api('GET', '/api/selftest');
            host.textContent = '';
            host.appendChild(el('div', { class: r.ok ? 'ok' : 'warn' }, (r.ok ? '✓ ' : '! ') + P(`${r.passed} نجح، ${r.failed} فشل`, `${r.passed} passed, ${r.failed} failed`)));
            host.appendChild(el('ul', { class: 'selftest-list' }, r.checks.map((c) => el('li', { class: c.ok ? 'ok' : 'warn' }, (c.ok ? '✓ ' : '✗ ') + (SELFTEST[c.id] ? L(SELFTEST[c.id]) : c.id) + (c.detail ? el('span', { class: 'muted small' }, ' — ' + c.detail) : '')))));
          } catch (e) { host.textContent = errMsg(e); }
        }, 'btn btn-primary', 'scan')),
      el('div', { class: 'selftest-out small' }));
    return el('div', { class: 'stack' },
      skinCard(),
      card(t('admit_title'), admitChoice(portalNow, false)),
      el('div', { class: 'grid-2' }, soundCard(), escCard),
      el('div', { class: 'grid-2' }, guestCard, travelCard),
      el('div', { class: 'grid-2' }, demoCard, reliabilityCard),
      el('div', { class: 'grid-2' }, ntfyCard(ntfy), telegramCard(tg)),
      el('div', { class: 'grid-2' }, screenCard(scr), passkeyCard(pk)),
      card(t('system_status'), el('div', { class: 'kv-grid' },
        kv(t('ollama'), el('span', { class: 'st ' + (sys.ollama.ok ? 'st-on' : 'st-off') }, `${sys.ollama.model} (${sys.ollama.mode})${sys.ollama.error ? ' — ' + sys.ollama.error : ''}`)),
        kv('DNS', el('span', { class: 'st ' + (sys.dns.running ? 'st-on' : 'st-off') }, sys.dns.running ? `UDP ${sys.dns.port}` : (sys.dns.error || ''))), kv(t('layer_portal'), ok(sys.portal.enabled)),
        kv(t('whisper'), ok(sys.whisper.configured)), kv(t('push'), ok(sys.notifications.ntfy)),
        sys.models ? kv(t('model_image'), ok(sys.models.image)) : null, sys.models ? kv(t('model_deepfake'), ok(sys.models.deepfake)) : null,
        kv(t('live_updates'), el('span', { class: 'st st-on' }, t('live'))), kv(t('version'), sys.version))),
      card(t('privacy'), el('p', {}, t('privacy_text')), el('div', { class: 'kv-grid' }, kv(t('retention'), `${sys.privacy.retention_days} ${t('days')}`), kv(t('layer_crypto'), sys.privacy.encryption)),
        el('a', { class: 'btn', href: BASE + '/api/export', download: true }, ic('download', 16), t('export'))),
      el('div', { class: 'grid-2' },
        card(t('co_parent'), el('p', { class: 'muted small' }, t('co_parent_help')), el('ul', { class: 'parent-list' }, parents.map((p) => el('li', {}, el('span', {}, `${p.name} — `, el('span', { dir: 'ltr' }, p.email)), p.id === S.me.id ? el('span', { class: 'pill' }, t('you')) : btn(t('remove'), async () => { if (!confirm(t('co_remove_confirm').replace('{n}', p.name))) return; try { await api('DELETE', '/api/parents/' + p.id); toast(t('saved'), 'ok'); render(); } catch (err) { toast(errMsg(err), 'warn'); } }, 'btn btn-sm btn-ghost', 'trash')))), co),
        card(t('change_password'), el('p', { class: 'muted' }, `${t('family_code_label')}: `, el('code', { class: 'mono' }, me.family.family_code)), pw)),
      (() => {
        const badge = el('span', { class: 'muted small' });
        const verify = async () => { badge.textContent = '…'; try { const v = await api('GET', '/api/audit/verify'); badge.replaceChildren(v.ok ? el('span', { class: 'ok' }, `✓ ${t('audit_ok').replace('{n}', v.checked)}`) : el('span', { class: 'err' }, `✗ ${t('audit_broken')}`)); } catch (e) { toast(errMsg(e), 'warn'); } };
        return card(t('audit'),
          el('div', { class: 'row gap center wrap' }, el('p', { class: 'muted small', style: 'flex:1 1 16rem' }, t('audit_chain_help')), btn(t('audit_verify'), verify, 'btn btn-sm', 'lock'), badge),
          el('div', { class: 'table-wrap' }, el('table', { class: 'table small' }, el('tbody', {}, audit.slice(0, 60).map((a) => el('tr', {}, el('td', {}, fmtTime(a.created_at)), el('td', {}, a.user_name || '—'), el('td', {}, a.action), el('td', { dir: 'ltr' }, a.detail || ''), el('td', { dir: 'ltr' }, a.ip || '')))))));
      })(),
      card(t('danger'), el('p', { class: 'muted' }, t('delete_family_help')), del));
  }

  function passkeyCard(pk) {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    const list = (pk.passkeys || []);
    const add = btn(P('تفعيل على هذا الجهاز', 'Enable on this device'), async () => {
      add.disabled = true;
      try { await passkeyRegister(); toast(P('تم التفعيل ✓', 'Enabled ✓'), 'ok'); render(); }
      catch (e) { if (e && e.name === 'NotAllowedError') { add.disabled = false; return; } toast(errMsg(e), 'warn'); add.disabled = false; }
    }, 'btn btn-primary', 'scan');
    return icard('scan', P('تسجيل الدخول ببصمة الوجه', 'Login with Face ID'),
      el('p', { class: 'muted small' }, P('فعّلها على جوالك، وبعدها تدخل أمان ببصمة الوجه أو بصمة الإصبع بدل كتابة كلمة السر. المفتاح الخاص يبقى داخل جوالك ولا يخرج منه.', 'Enable it on your phone, then sign in with Face ID or your fingerprint instead of typing the password. The private key never leaves your phone.')),
      list.length ? el('div', { class: 'stack-sm' },
        el('ul', { class: 'pk-list' }, ...list.map((p) => el('li', { class: 'pk-row' },
          ic('scan', 16), el('span', { class: 'pk-lbl' }, p.label || 'Face ID'),
          el('span', { class: 'muted small' }, p.last_used ? P('آخر دخول ', 'last used ') + ago(p.last_used) : ago(p.created_at)),
          btn('', async () => { if (!confirm(P('إزالة هذا الجهاز؟', 'Remove this device?'))) return; await api('DELETE', '/api/passkey/' + p.id); render(); }, 'btn btn-sm btn-ghost', 'trash')))),
        waOk() ? add : el('p', { class: 'muted small' }, P('لإضافة جهاز آخر، افتح أمان عليه وفعّلها من هنا.', 'To add another device, open AMAN on it and enable it there.')))
        : el('div', { class: 'stack-sm' },
          waOk() ? add : el('p', { class: 'warn-text small' }, P('هذا المتصفح لا يدعم بصمة الوجه. افتح أمان من جوالك.', 'This browser does not support passkeys. Open AMAN on your phone.'))));
  }
  function ntfyCard(n) {
    const P = (ar, en) => (S.lang === 'ar' ? ar : en);
    const topic = el('input', { placeholder: 'aman-xxxxxx', dir: 'ltr', autocomplete: 'off', value: n.suggest || '' });
    const save = btn(P('ربط الإشعارات', 'Connect alerts'), async () => {
      save.disabled = true;
      try { await api('PUT', '/api/ntfy', { topic: topic.value }); toast(P('تم الربط ✓', 'Connected ✓'), 'ok'); render(); }
      catch (e) { toast(errMsg(e), 'warn'); save.disabled = false; }
    }, 'btn btn-primary', 'bell');
    return icard('bell', P('إشعارات الجوال (ntfy)', 'Phone alerts (ntfy)'),
      el('p', { class: 'muted small' }, P('تصلك التنبيهات على جوالك حتى لو أمان مسكّر. مجاني، وبدون أي محتوى محادثة — فقط اسم الطفل ونوع الخطر.', 'Alerts reach your phone even when AMAN is closed. Free, and with no chat text — only the child name and risk type.')),
      n.on ? el('div', { class: 'stack-sm' },
        el('p', {}, el('span', { class: 'st st-on' }, '✓ ' + P('مفعّل', 'On')), n.topic ? el('span', { class: 'muted small', dir: 'ltr' }, '  · ' + n.topic) : null),
        el('div', { class: 'row gap wrap' },
          btn(P('إرسال تجربة', 'Send test'), async () => { try { await api('POST', '/api/ntfy/test'); toast(P('أُرسلت', 'Sent'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-sm', 'bell'),
          n.from_env ? null : btn(P('إيقاف', 'Turn off'), async () => { await api('PUT', '/api/ntfy', { off: true }); render(); }, 'btn btn-sm btn-ghost', 'x')))
        : el('div', { class: 'stack-sm' },
          el('ol', { class: 'steps small' },
            el('li', {}, P('نزّل تطبيق ', 'Install the ') , el('b', {}, 'ntfy'), P(' من App Store أو Google Play.', ' app from the App Store or Google Play.')),
            el('li', {}, P('في التطبيق اضغط + واشترك بهذا الاسم (الموضوع):', 'In the app tap + and subscribe to this topic:')),
            el('li', {}, P('ثم اضغط «ربط الإشعارات» هنا.', "Then tap 'Connect alerts' here."))),
          field(P('اسم الموضوع (topic)', 'Topic name'), topic),
          el('p', { class: 'muted small', dir: 'ltr' }, (n.server || 'https://ntfy.sh') + '/' + P('‹الاسم أعلاه›', '‹topic above›')),
          save));
  }
  function telegramCard(tg) {
    const token = el('input', { placeholder: '123456789:AA…', dir: 'ltr', autocomplete: 'off' });
    const chat = el('input', { placeholder: '123456789', dir: 'ltr', inputmode: 'numeric' });
    const save = btn(t('tg_connect'), async () => { save.disabled = true; try { await api('PUT', '/api/telegram', { token: token.value, chat: chat.value }); toast(t('tg_ok'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); save.disabled = false; } }, 'btn btn-primary', 'send');
    return icard('send', t('tg_title'),
      el('p', { class: 'muted small' }, t('tg_help')),
      tg.on ? el('div', { class: 'stack-sm' },
        el('p', {}, el('span', { class: 'st st-on' }, '✓ ' + t('tg_on')), tg.chat && tg.chat !== 'env' ? el('span', { class: 'muted small', dir: 'ltr' }, '  · ' + tg.chat) : null),
        el('div', { class: 'row gap wrap' },
          btn(t('tg_test'), async () => { try { await api('POST', '/api/telegram/test'); toast(t('tg_sent'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-sm', 'send'),
          tg.from_env ? null : btn(t('tg_off'), async () => { await api('PUT', '/api/telegram', { off: true }); render(); }, 'btn btn-sm btn-ghost', 'x')))
        : el('div', { class: 'stack-sm' },
          el('ol', { class: 'steps small' }, el('li', {}, t('tg_s1')), el('li', {}, t('tg_s2')), el('li', {}, t('tg_s3'))),
          field(t('tg_token'), token), field(t('tg_chat'), chat), save));
  }
  function screenCard(scr) {
    const out = el('div');
    const make = btn(scr.on ? t('scr_new') : t('scr_make'), async () => {
      if (scr.on && !confirm(t('scr_new_confirm'))) return;
      const r = await api('POST', '/api/screen', {});
      const url = location.origin + BASE + '/#/screen/' + r.key;
      out.replaceChildren(el('div', { class: 'token-box' }, el('p', { class: 'small' }, t('scr_once')), el('code', { class: 'mono token', dir: 'ltr' }, url),
        el('div', { class: 'row gap' }, btn(t('copy'), () => { navigator.clipboard?.writeText(url); toast(t('copied'), 'ok'); }, 'btn btn-sm', 'copy'), el('a', { class: 'btn btn-sm btn-ghost', href: url, target: '_blank', rel: 'noopener' }, t('scr_open')))));
    }, 'btn btn-primary', 'monitor');
    return icard('monitor', t('scr_title'), el('p', { class: 'muted small' }, t('scr_help')),
      scr.on ? el('p', {}, el('span', { class: 'st st-on' }, '✓ ' + t('scr_on'))) : null,
      el('div', { class: 'row gap wrap' }, make, scr.on ? btn(t('scr_off'), async () => { await api('POST', '/api/screen', { off: true }); render(); }, 'btn btn-ghost', 'x') : null), out);
  }

  // ─── family screen (kiosk: a tablet or TV in the living room; read-only, time left only) ───
  async function viewScreen(key) {
    document.body.classList.add('kiosk');
    const root = el('div', { class: 'screen' });
    $('#app').replaceChildren(root);
    const clock = () => new Date().toLocaleTimeString(S.lang === 'ar' ? 'ar-AE' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
    const paint = async () => {
      let d;
      try { d = await api('GET', '/api/screen/' + encodeURIComponent(key)); } catch { root.replaceChildren(el('div', { class: 'screen-gone' }, ic('lock', 40), el('h1', {}, t('scr_gone')))); return false; }
      root.replaceChildren(
        el('header', { class: 'scr-top' }, el('div', {}, el('h1', {}, d.family || t('app_name')), el('span', { class: 'dt-pill dt-' + d.day_type }, t('dt_' + d.day_type))),
          el('div', { class: 'scr-clock' }, el('b', {}, clock()), d.prayer_now ? el('span', {}, '🕌 ' + t('pr_' + d.prayer_now.prayer)) : d.next_prayer ? el('span', {}, `🕌 ${t('pr_' + d.next_prayer.prayer)} ${d.next_prayer.at}`) : null)),
        el('div', { class: 'scr-kids' }, d.kids.map((k) => {
          const pct = k.limit ? Math.max(0, Math.min(100, Math.round(100 * k.left / (k.limit + k.bonus)))) : 100;
          return el('div', { class: 'scr-kid' + (k.limit && k.left === 0 ? ' out' : '') + (k.paused ? ' paused' : '') },
            el('div', { class: 'scr-av' }, k.avatar || '🙂'), el('h2', {}, k.name),
            el('div', { class: 'scr-ring', style: `--p:${pct}` }, el('div', {}, k.paused ? el('b', {}, '⏸') : k.limit ? el('b', {}, String(k.left)) : el('b', {}, '∞'), el('span', {}, k.paused ? t('scr_paused') : k.limit ? t('scr_min_left') : t('scr_no_limit')))),
            k.bonus ? el('p', { class: 'scr-bonus' }, '⭐ +' + k.bonus) : null,
            k.bedtime ? el('p', { class: 'scr-bed' }, '🌙 ' + k.bedtime.from) : null);
        })),
        el('footer', { class: 'scr-foot' }, ic('shield', 14), ' ', t('scr_foot')));
      return true;
    };
    if (await paint()) { const tm = setInterval(async () => { if (!document.body.classList.contains('kiosk') || !(await paint())) clearInterval(tm); }, 60000); }
  }

  // ─── weekly summary (print or share) ───
  async function viewWeekly() {
    const w = await api('GET', '/api/weekly');
    const d = (ts) => new Date(ts).toLocaleDateString(S.lang === 'ar' ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'Asia/Dubai' });
    const sev = w.severity; const total = Object.values(sev).reduce((a, b) => a + b, 0);
    const MOOD = { calm: '🟢', check_in: '🟡', talk_now: '🔴' };
    const text = () => [
      `🛡 ${t('wk_title')} — ${w.family || ''}`, `${d(w.from)} – ${d(w.to)}`, '',
      w.narrative ? (S.lang === 'ar' ? w.narrative.ar : w.narrative.en) : '', w.narrative ? '' : null,
      `${t('wk_alerts')}: ${total} (${t('sev_critical')} ${sev.critical || 0} · ${t('sev_high')} ${sev.high || 0})`, `${t('wk_sites')}: ${w.sites.domains}`, '',
      ...w.kids.map((k) => `${k.avatar || '🙂'} ${k.name}: ${t('wk_games')} ${k.games.reduce((a, b) => a + b, 0)} ${t('m_short')} · ${t('wk_alerts')} ${k.alerts} · ${t('wk_late')} ${k.late_nights} · ${MOOD[k.mood] || ''} ${t('mood_' + k.mood)}`),
      '', t('wk_foot')].join('\n');
    const share = async () => { const tx = text(); try { if (navigator.share) await navigator.share({ title: t('wk_title'), text: tx }); else { await navigator.clipboard.writeText(tx); toast(t('copied'), 'ok'); } } catch { /* cancelled */ } };
    const maxG = Math.max(30, ...w.kids.flatMap((k) => k.games));
    const dayName = (day) => new Date(day + 'T12:00:00+04:00').toLocaleDateString(S.lang === 'ar' ? 'ar-AE' : 'en-GB', { weekday: 'short', timeZone: 'Asia/Dubai' });
    return el('div', { class: 'stack weekly' },
      el('section', { class: 'card wk-head' },
        el('div', {}, el('h1', {}, t('wk_title')), el('p', { class: 'muted' }, `${w.family || ''} · ${d(w.from)} – ${d(w.to)}`)),
        el('div', { class: 'row gap no-print' }, btn(t('wk_share'), share, 'btn btn-primary', 'send'), el('a', { class: 'btn', href: BASE + '/api/weekly/report.html', target: '_blank', rel: 'noopener' }, ic('download', 16), ' ', t('wk_download')), btn(t('print'), () => window.print(), 'btn', 'printer'), el('a', { class: 'btn btn-ghost', href: '#/reports' }, t('wk_details')))),
      w.narrative ? el('section', { class: 'card wk-narrative' }, el('div', { class: 'coach-ic' }, '📝'), el('p', {}, S.lang === 'ar' ? w.narrative.ar : (w.narrative.en || w.narrative.ar))) : null,
      el('div', { class: 'wk-stats' },
        [[total, t('wk_alerts'), 'bell'], [(sev.critical || 0) + (sev.high || 0), t('wk_serious'), 'alert'], [w.sites.domains, t('wk_sites'), 'globe'], [w.internet.uptime != null ? w.internet.uptime + '%' : '—', t('wk_internet'), 'wifi']].map(([v, l, i]) => el('div', { class: 'card wk-stat' }, el('span', { class: 'sch-ic' }, ic(i, 18)), el('b', {}, String(v)), el('span', { class: 'muted small' }, l)))),
      ...w.kids.map((k) => el('section', { class: 'card wk-kid' },
        el('div', { class: 'ft-head' }, el('span', { class: 'ft-av' }, k.avatar || '🙂'), el('div', {}, el('b', {}, k.name), el('span', { class: 'muted small' }, k.age ? `${k.age} ${t('years')}` : '')), el('span', { class: 'mood-pill pill mood-' + k.mood }, `${MOOD[k.mood] || ''} ${t('mood_' + k.mood)}`)),
        el('div', { class: 'wk-chart' }, k.games.map((m, i) => el('div', { class: 'wk-col' }, el('span', { class: 'wk-v' }, m ? String(m) : ''), el('div', { class: 'wk-bar', style: `height:${Math.round(100 * m / maxG)}%` }), el('small', {}, dayName(w.days[i]))))),
        el('div', { class: 'wk-facts' },
          el('span', {}, '🎮 ', t('wk_games'), ': ', el('b', {}, `${k.games.reduce((a, b) => a + b, 0)} ${t('m_short')}`)),
          k.top.length ? el('span', {}, '⭐ ', k.top.map((x) => `${L(x)} (${x.m})`).join('، ')) : null,
          el('span', {}, '🔔 ', t('wk_alerts'), ': ', el('b', {}, String(k.alerts)), k.high ? ` (${k.high} ${t('wk_serious')})` : ''),
          el('span', {}, '🌙 ', t('wk_late'), ': ', el('b', {}, String(k.late_nights))),
          k.new_apps ? el('span', {}, '✨ ', t('wk_new_apps'), ': ', el('b', {}, String(k.new_apps))) : null,
          el('span', {}, '🎁 ', t('wk_rewards'), ': ', el('b', {}, String(k.rewards)))),
        el('p', { class: 'wk-advice' }, t('mood_advice_' + k.mood)))),
      w.categories.length ? icard('alert', t('wk_kinds'), el('ul', { class: 'act-list' }, w.categories.map((c) => el('li', {}, el('span', { class: 'act-tx' }, catLabel(c.category)), el('b', {}, String(c.n)))))) : null,
      el('p', { class: 'muted small center' }, t('wk_foot')));
  }

  // ─── child (kid) view ────────────────────────────────────────
  async function viewKid() {
    const [h, tm, charter] = await Promise.all([api('GET', '/api/child/home'), api('GET', '/api/child/time').catch(() => null), api('GET', '/api/charter').catch(() => null)]);
    const c = h.child;
    const band = h.age_band === 'young' ? 'young' : h.age_band === 'middle' ? 'mid' : 'teen';
    const n = band === 'young' ? 3 : 4;
    const msg = el('textarea', { rows: 2, placeholder: t('sos_msg'), maxlength: 1000 });
    const loc = el('input', { type: 'checkbox' });
    const status = el('p', { id: 'sos-ack', class: 'sos-status', 'aria-live': 'polite' });
    let holdTimer = null; let progress = null;
    const sosBtn = el('button', { class: 'sos-btn', type: 'button', 'aria-label': t('sos') + ' — ' + t('sos_hold') }, el('span', { class: 'sos-ring' }), el('span', { class: 'sos-text' }, 'SOS'), el('small', {}, t('sos_hold')));
    const fire = async () => {
      sosBtn.classList.remove('holding');
      let location = null;
      if (loc.checked && navigator.geolocation) {
        location = await new Promise((res) => navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), () => res(null), { timeout: 8000, enableHighAccuracy: true }));
      }
      try { await api('POST', '/api/child/sos', { message: msg.value || null, location }); status.textContent = t('sos_sent'); sosBtn.classList.add('sent'); if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { toast(errMsg(e), 'warn'); }
    };
    const startHold = (e) => { e.preventDefault(); sosBtn.classList.add('holding'); holdTimer = setTimeout(fire, 2000); };
    const endHold = () => { clearTimeout(holdTimer); sosBtn.classList.remove('holding'); };
    ['pointerdown'].forEach((ev) => sosBtn.addEventListener(ev, startHold));
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => sosBtn.addEventListener(ev, endHold));
    sosBtn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) startHold(e); });
    sosBtn.addEventListener('keyup', endHold);
    void progress;

    const repText = el('textarea', { rows: 4, maxlength: 8000, placeholder: t('report_help') });
    const repPlat = el('select', {}, ['roblox', 'minecraft', 'fortnite', 'discord', 'pubg', 'other'].map((p) => el('option', { value: p }, p)));
    const report = async () => {
      if (!repText.value.trim()) return;
      try { await api('POST', '/api/child/report', { text: repText.value, platform: repPlat.value }); repText.value = ''; toast(t('report_sent'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); }
    };
    const content = el('div', { class: 'kid' },
      el('header', { class: 'kid-top' }, el('div', { class: 'row gap center' }, el('span', { class: 'avatar big' }, c.avatar), el('h1', {}, `${t('hi')} ${c.name}!`)), el('div', { class: 'row gap' }, btn(t('lang_switch'), switchLang, 'btn btn-ghost btn-sm', 'languages'), btn(t('logout'), logout, 'btn btn-ghost btn-sm', 'logout'))),
      el('div', { class: 'kid-shield' }, ic('shieldCheck', 22), t('kid_protected')),
      h.today ? el('section', { class: 'card kid-today' },
        el('div', { class: 'row gap center between' }, el('b', {}, t('kid_today')), h.today.minutes ? el('span', { class: 'muted small' }, t('kid_today_mins').replace('{m}', h.today.minutes)) : null),
        el('p', {}, L(h.today.note))) : null,
      h.coach ? el('section', { class: 'card coach-card' }, el('div', { class: 'coach-ic' }, '💡'), el('p', {}, S.lang === 'ar' ? h.coach.ar : (h.coach.en || h.coach.ar))) : null,
      tm ? el('section', { class: 'card kid-time' },
        el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('clock', 18)), t('kt_title')),
        tm.limit ? el('div', { class: 'kt-big' + (tm.left === 0 ? ' out' : '') }, el('b', {}, String(tm.left)), el('span', {}, t('kt_left'))) : el('p', { class: 'muted' }, t('kt_no_limit')),
        tm.bonus ? el('p', { class: 'small kt-bonus' }, '⭐ ', t('kt_bonus').replace('{m}', tm.bonus)) : null,
        tm.prayer_now ? el('p', { class: 'small' }, '🕌 ', t('kt_prayer')) : null,
        el('p', { class: 'muted small' }, t('kt_ask')),
        el('div', { class: 'kt-asks' }, [['more_time', '⏳'], ['homework', '📚'], ['reading', '📖'], ['chores', '🧹']].map(([k, e]) => {
          const pend = tm.requests.find((r) => r.kind === k && r.status === 'pending');
          return el('button', { type: 'button', class: 'kt-ask' + (pend ? ' sent' : ''), disabled: Boolean(pend), onclick: async () => { try { await api('POST', '/api/child/request', { kind: k }); toast(t('kt_sent'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } } },
            el('span', { class: 'kt-e' }, e), el('span', {}, t('kq_' + k)), pend ? el('small', {}, t('kt_waiting')) : null);
        }))) : null,
      el('section', { class: 'card sos-card' }, sosBtn, status, msg, el('label', { class: 'check' }, loc, ic('pin', 16), t('share_location'))),
      (() => {
        const talkMsg = el('textarea', { rows: 2, maxlength: 500, placeholder: t('talk_ph') });
        const talkStatus = el('p', { class: 'muted small', 'aria-live': 'polite' });
        const talk = async () => { try { await api('POST', '/api/child/talk', { message: talkMsg.value || null }); talkMsg.value = ''; talkStatus.textContent = t('talk_sent'); if (navigator.vibrate) navigator.vibrate(120); } catch (e) { toast(errMsg(e), 'warn'); } };
        return el('section', { class: 'card talk-card' },
          el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('chat', 18)), t('talk_title')),
          el('p', { class: 'muted' }, t('talk_help')),
          talkMsg,
          el('div', { class: 'row gap wrap' },
            btn(t('talk_btn'), talk, 'btn btn-primary', 'chat'),
            h.help_contact ? el('a', { class: 'btn btn-ghost', href: (/^[+\d][\d\s-]+$/.test(h.help_contact) ? 'tel:' : '') + h.help_contact }, ic('phoneCall', 16), t('talk_contact')) : null),
          talkStatus);
      })(),
      el('section', { class: 'card' }, el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('flag', 18)), t('report_title')), el('p', { class: 'muted' }, t('report_help')), repText, el('div', { class: 'row gap' }, field(t('platform'), repPlat), btn(t('report_btn'), report, 'btn btn-primary', 'flag'))),
      el('section', { class: 'card' }, el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('shieldCheck', 18)), t('how_protects')), el('ul', { class: 'kid-list' }, Array.from({ length: n }, (_, i) => el('li', {}, t(`kid_${band}_${i + 1}`))))),
      charter ? el('section', { class: 'card charter-kid' }, el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('handshake', 18)), t('charter_title')),
        el('ol', { class: 'charter-clauses' }, ((S.lang === 'ar' ? charter.clauses_ar : charter.clauses_en) || charter.clauses_ar || []).map((x) => el('li', {}, x))),
        charter.me_signed
          ? el('p', { class: 'ok' }, '✓ ' + t('charter_you_signed'))
          : btn(t('charter_sign_me'), async () => { try { await api('POST', '/api/charter/sign'); toast(t('charter_signed'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-primary', 'check')) : null,
      el('section', { class: 'card' }, el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('phoneCall', 18)), t('helplines')), el('div', { class: 'helplines' }, h.helplines.map((x) => el('a', { class: 'helpline', href: 'tel:' + x.number }, el('strong', {}, x.number), el('span', {}, S.lang === 'ar' ? x.name_ar : x.name_en))))),
      h.my_alerts ? el('section', { class: 'card' }, el('h2', { class: 'card-title' }, el('span', { class: 'title-ic' }, ic('bell', 18)), t('my_alerts')), h.my_alerts.length ? el('ul', { class: 'kid-alerts' }, h.my_alerts.map((a) => el('li', {}, sevBadge(a.severity), ' ', catLabel(a.category), ' · ', ago(a.created_at), ' · ', t('st_' + a.status)))) : el('p', { class: 'muted' }, t('no_alerts'))) : null);
    shell(null, content);
  }

  // ─── boot ────────────────────────────────────────────────────
  applyLang();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(BASE + '/sw.js', { scope: BASE + '/' }).catch(() => {});
  render();
})();
