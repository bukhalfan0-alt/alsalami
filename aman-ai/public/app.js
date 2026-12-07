'use strict';
/* global I18N, ADVICE, SAMPLES */
(() => {
  // ─── state & utils ────────────────────────────────────────────
  const S = { me: null, family: null, meta: null, lang: localStorage.getItem('aman_lang') || 'ar', es: null, live: false, children: [] };
  const $ = (sel, root = document) => root.querySelector(sel);
  const t = (k) => (I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || k;
  const L = (obj) => (obj ? obj[S.lang] || obj.en || obj.ar || '' : '');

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
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return e;
  }

  async function api(method, path, body, opts = {}) {
    const headers = { 'X-Aman': '1' };
    let payload;
    if (body instanceof Blob || body instanceof ArrayBuffer) { headers['Content-Type'] = opts.type || 'application/octet-stream'; payload = body; }
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(path, { method, headers, body: payload, credentials: 'same-origin' });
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
  const SEV_ICON = { none: '✓', low: 'ℹ', medium: '!', high: '▲', critical: '⛔' };
  const sevBadge = (s) => el('span', { class: `badge sev-${s}` }, el('span', { 'aria-hidden': 'true' }, SEV_ICON[s] + ' '), t('sev_' + s));
  const catLabel = (c) => { const x = (S.meta?.categories || {})[c]; return x ? `${x.icon} ${L(x)}` : c; };
  const field = (label, input, hint) => el('label', { class: 'field' }, el('span', { class: 'field-label' }, label), input, hint ? el('small', { class: 'hint' }, hint) : null);
  const card = (title, ...body) => el('section', { class: 'card' }, title ? el('h2', { class: 'card-title' }, title) : null, ...body);
  const btn = (label, onclick, cls = 'btn') => el('button', { class: cls, type: 'button', onclick }, label);
  const childName = (id) => S.children.find((c) => c.id === id)?.name || '—';

  // ─── routing ─────────────────────────────────────────────────
  const PARENT_NAV = [
    ['dashboard', '🏠'], ['alerts', '🔔'], ['children', '👧'], ['analyze', '🔍'], ['network', '🌐'], ['devices', '📱'], ['reports', '📊'], ['integrations', '🧩'], ['settings', '⚙️'],
  ];
  function go(hash) { if (location.hash !== hash) location.hash = hash; else render(); }
  window.addEventListener('hashchange', render);

  function applyLang() {
    document.documentElement.lang = S.lang;
    document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('app_full');
  }
  async function switchLang() {
    S.lang = S.lang === 'ar' ? 'en' : 'ar';
    localStorage.setItem('aman_lang', S.lang);
    applyLang();
    if (S.me) api('PATCH', '/api/me', { lang: S.lang }).catch(() => {});
    render();
  }

  function shell(active, content) {
    const app = $('#app'); app.replaceChildren();
    if (!S.me || S.me.role !== 'parent') { app.append(content); return; }
    const nav = el('nav', { class: 'sidenav', 'aria-label': 'main' },
      el('div', { class: 'brand' }, el('img', { src: '/icon.svg', alt: '', width: 34, height: 34 }), el('div', {}, el('strong', {}, t('app')), el('small', {}, 'AMAN AI'))),
      PARENT_NAV.map(([k, ic]) => el('a', { href: '#/' + k, class: 'nav-item' + (active === k ? ' active' : ''), 'aria-current': active === k ? 'page' : null }, el('span', { class: 'nav-ic', 'aria-hidden': 'true' }, ic), el('span', { class: 'nav-tx' }, t('nav_' + k)))));
    const top = el('header', { class: 'topbar' },
      el('div', { class: 'topbar-title' }, el('h1', {}, t('nav_' + active))),
      el('div', { class: 'topbar-actions' },
        el('span', { class: 'live ' + (S.live ? 'on' : 'off'), title: S.live ? t('live') : t('offline') }, el('span', { class: 'dot' }), S.live ? t('live') : t('offline')),
        'Notification' in window && Notification.permission !== 'granted' ? btn('🔔 ' + t('enable_notif'), async () => { await Notification.requestPermission(); render(); }, 'btn btn-ghost btn-sm') : null,
        btn(t('lang_switch'), switchLang, 'btn btn-ghost btn-sm'),
        btn(t('logout'), logout, 'btn btn-ghost btn-sm')));
    app.append(el('div', { class: 'layout' }, nav, el('div', { class: 'main' }, top, el('main', { id: 'page', class: 'page' }, content))));
  }

  async function render() {
    applyLang();
    const hash = location.hash || '#/';
    const [, page, arg] = hash.split('/');
    try {
      if (!S.meta) S.meta = await api('GET', '/api/meta');
      if (!S.me) {
        try { const r = await api('GET', '/api/me'); S.me = r.user; S.family = r.family; if (r.user.lang && !localStorage.getItem('aman_lang')) { S.lang = r.user.lang; applyLang(); } connectEvents(); } catch { /* not logged in */ }
      }
      if (!S.me) {
        const st = await api('GET', '/api/setup/status');
        return st.needsSetup ? viewSetup() : viewLogin();
      }
      if (S.me.role === 'child') return viewKid();
      S.children = await api('GET', '/api/children');
      const views = { dashboard: viewDashboard, alerts: viewAlerts, children: viewChildren, child: viewChild, analyze: viewAnalyze, network: viewNetwork, devices: viewDevices, integrations: viewIntegrations, reports: viewReports, settings: viewSettings };
      const v = views[page] || viewDashboard;
      shell(views[page] ? (page === 'child' ? 'children' : page) : 'dashboard', el('div', { class: 'loading' }, t('loading')));
      const content = await v(arg);
      const p = $('#page'); if (p) p.replaceChildren(content);
    } catch (e) {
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
    const es = new EventSource('/api/events');
    S.es = es;
    es.addEventListener('hello', () => { S.live = true; const l = $('.live'); if (l) { l.className = 'live on'; l.lastChild.textContent = t('live'); } });
    es.onerror = () => { S.live = false; const l = $('.live'); if (l) { l.className = 'live off'; l.lastChild.textContent = t('offline'); } };
    es.addEventListener('alert', (ev) => {
      const a = JSON.parse(ev.data);
      const msg = `${t('new_alert')}: ${a.child_name || ''} — ${catLabel(a.category)} (${t('sev_' + a.severity)})`;
      toast(msg, a.severity === 'critical' ? 'critical' : a.severity === 'high' ? 'warn' : 'info');
      if (a.severity === 'critical') beep();
      if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
        try { new Notification('AMAN – ' + t('sev_' + a.severity), { body: msg, icon: '/icon.svg', tag: 'aman-' + a.id, requireInteraction: a.severity === 'critical' }); } catch { /* ignore */ }
      }
      const page = (location.hash || '').split('/')[1];
      if (['dashboard', 'alerts', '', undefined].includes(page)) render();
    });
    es.addEventListener('sos_ack', (ev) => {
      const a = JSON.parse(ev.data);
      if (S.me?.role === 'child') { toast(t('sos_ack'), 'ok'); const n = $('#sos-ack'); if (n) n.textContent = `${t('sos_ack')} (${a.by})`; }
    });
    es.addEventListener('report', () => toast(t('nav_reports') + ' ✓'));
  }
  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.35, 0.7].forEach((d) => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.2); });
    } catch { /* ignore */ }
  }

  // ─── auth views ──────────────────────────────────────────────
  function authFrame(...content) {
    return el('div', { class: 'auth' },
      el('div', { class: 'auth-hero' },
        el('img', { src: '/icon.svg', alt: '', width: 72, height: 72 }),
        el('h1', {}, t('app_full')), el('p', {}, t('tagline')),
        btn(t('lang_switch'), switchLang, 'btn btn-ghost btn-sm')),
      el('div', { class: 'auth-card card' }, ...content));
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

  function viewLogin() {
    let mode = 'parent';
    const body = el('div');
    const tabs = el('div', { class: 'tabs', role: 'tablist' });
    const draw = () => {
      tabs.replaceChildren(
        el('button', { class: 'tab' + (mode === 'parent' ? ' active' : ''), role: 'tab', type: 'button', onclick: () => { mode = 'parent'; draw(); } }, '👨‍👩‍👧 ' + t('parent')),
        el('button', { class: 'tab' + (mode === 'child' ? ' active' : ''), role: 'tab', type: 'button', onclick: () => { mode = 'child'; draw(); } }, '🧒 ' + t('child')));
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
          el('button', { class: 'btn btn-primary', type: 'submit' }, t('login')))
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
    const d = await api('GET', '/api/dashboard');
    const kpi = (label, value, cls = '') => el('div', { class: 'kpi ' + cls }, el('div', { class: 'kpi-value' }, String(value)), el('div', { class: 'kpi-label' }, label));
    return el('div', { class: 'stack' },
      el('div', { class: 'kpis' },
        kpi(t('kpi_open'), d.totals.open, d.totals.open ? 'kpi-warn' : ''),
        kpi(t('kpi_critical'), d.totals.critical_open, d.totals.critical_open ? 'kpi-crit' : ''),
        kpi(t('kpi_analyzed'), d.totals.analyzed_7d),
        kpi(t('kpi_blocked'), d.totals.dns_blocked_7d)),
      card(t('children'), d.children.length ? el('div', { class: 'child-grid' }, d.children.map((c) =>
        el('a', { class: 'child-card', href: '#/child/' + c.id },
          el('div', { class: 'avatar' }, c.avatar),
          el('div', { class: 'child-meta' }, el('strong', {}, c.name), el('small', {}, `${c.age} ${t('years')} · ${t('open_alerts')}: ${c.open_alerts} · 📱 ${c.devices}`)),
          sevBadge(c.worst)))) : el('p', { class: 'muted' }, t('no_children'), ' ', el('a', { href: '#/children' }, t('add_child')))),
      el('div', { class: 'grid-2' },
        card(t('alerts_7d'), barChart(d.days.map((x) => ({ label: x.day.slice(5), value: x.alerts })))),
        card(t('by_category'), d.by_category.length ? hbars(d.by_category.map((x) => ({ label: catLabel(x.category), value: x.n }))) : el('p', { class: 'muted' }, t('no_alerts')))),
      card(t('recent_alerts'), d.recent.length ? el('div', { class: 'alert-list' }, d.recent.map((a) => alertRow(a, true))) : el('p', { class: 'muted' }, t('no_alerts'))));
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
      return el('div', { class: 'hbar' }, el('span', { class: 'hbar-label' }, d.label), el('div', { class: 'hbar-track' }, fill), el('span', { class: 'hbar-val' }, String(d.value)));
    }));
  }

  // ─── alerts ──────────────────────────────────────────────────
  function alertRow(a, compact = false) {
    const head = el('div', { class: 'alert-head' },
      sevBadge(a.severity),
      el('strong', { class: 'alert-cat' }, catLabel(a.category)),
      el('span', { class: 'muted' }, `${childName(a.child_id)} · ${t('src_' + a.source)}${a.platform && a.platform !== a.source && a.source !== 'dns' ? ' · ' + a.platform : ''}`),
      el('span', { class: 'alert-time', title: fmtTime(a.created_at) }, ago(a.created_at)),
      a.status !== 'new' ? el('span', { class: 'pill' }, t('st_' + a.status)) : el('span', { class: 'pill pill-new' }, t('st_new')));
    if (compact) return el('a', { class: `alert-row sev-border-${a.severity}`, href: '#/alerts/' + a.id }, head);
    const body = el('div', { class: 'alert-body' });
    const details = el('details', { class: `alert-row sev-border-${a.severity}`, open: String(location.hash).endsWith('/' + a.id) }, el('summary', {}, head), body);
    const reasons = el('ul', { class: 'reasons' }, (a.reasons || []).map((r) => el('li', {}, L(r) || r.id, r.stages ? el('div', { class: 'stages' }, r.stages.map((s) => el('span', { class: 'chip' }, L(S.meta.stages[s])))) : null)));
    body.append(el('h4', {}, t('why')), reasons);
    if (a.excerpt) {
      const ex = a.excerpt;
      if (ex.domain) body.append(el('p', {}, el('code', { class: 'mono' }, ex.domain), ' — ', L(S.meta.dns_categories[ex.category]) || ex.category));
      if (ex.message) {
        body.append(el('h4', {}, t('excerpt')), el('div', { class: 'chat' },
          (ex.context || []).map((c) => el('div', { class: 'bubble ctx' }, c)),
          el('div', { class: 'bubble flagged' + (ex.message.direction === 'out' ? ' out' : '') }, ex.message.sender ? el('b', {}, ex.message.sender + ': ') : null, ex.message.text)));
      }
    }
    if (a.location) body.append(el('h4', {}, t('location')), el('p', {}, el('a', { href: `geo:${a.location.lat},${a.location.lng}` }, `📍 ${a.location.lat.toFixed(5)}, ${a.location.lng.toFixed(5)}`), a.location.accuracy ? ` (±${Math.round(a.location.accuracy)}m)` : ''));
    else if (a.source === 'sos') body.append(el('p', { class: 'muted' }, t('no_location')));
    const adv = ADVICE[a.category];
    if (adv) body.append(el('div', { class: 'advice' }, el('strong', {}, '💡 ' + t('advice') + ' '), L(adv)));
    const note = el('textarea', { rows: 2, maxlength: 2000, placeholder: t('note'), class: 'note' });
    note.value = a.note || '';
    const update = async (patch) => { try { await api('PATCH', '/api/alerts/' + a.id, patch); toast(t('saved'), 'ok'); render(); } catch (e) { toast(errMsg(e), 'warn'); } };
    body.append(el('div', { class: 'row gap' },
      a.status === 'new' ? btn('👁 ' + t('ack'), () => update({ status: 'ack' }), 'btn btn-sm') : null,
      a.status !== 'resolved' ? btn('✓ ' + t('resolve'), () => update({ status: 'resolved' }), 'btn btn-sm btn-primary') : btn(t('reopen'), () => update({ status: 'new' }), 'btn btn-sm')),
    field(t('note'), note), btn(t('save_note'), () => update({ note: note.value }), 'btn btn-sm btn-ghost'));
    return details;
  }

  async function viewAlerts(focusId) {
    const params = new URLSearchParams(sessionStorage.getItem('aman_alert_filter') || '');
    const list = el('div', { class: 'alert-list' });
    const load = async () => {
      sessionStorage.setItem('aman_alert_filter', params.toString());
      const rows = await api('GET', '/api/alerts?' + params.toString());
      list.replaceChildren(...(rows.length ? rows.map((a) => alertRow(a)) : [el('p', { class: 'muted' }, t('no_alerts'))]));
      if (focusId) list.querySelector('details[open]')?.scrollIntoView({ block: 'center' });
    };
    const sel = (name, options) => {
      const s = el('select', { onchange: (e) => { if (e.target.value) params.set(name, e.target.value); else params.delete(name); load(); } },
        el('option', { value: '' }, t('all')), options.map(([v, l]) => el('option', { value: v }, l)));
      s.value = params.get(name) || '';
      return s;
    };
    const filters = el('div', { class: 'filters' },
      field(t('children'), sel('child', S.children.map((c) => [c.id, c.name]))),
      field(t('severity'), sel('severity', ['critical', 'high', 'medium', 'low'].map((s) => [s, t('sev_' + s)]))),
      field(t('status'), sel('status', ['new', 'ack', 'resolved'].map((s) => [s, t('st_' + s)]))),
      field(t('category'), sel('category', Object.keys(S.meta.categories).map((c) => [c, catLabel(c)]))));
    await load();
    return el('div', { class: 'stack' }, card(null, filters), list);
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
    field(existing ? t('reset_pin') : t('pin'), el('input', { name: 'pin', inputmode: 'numeric', pattern: '[0-9]{4,8}', required: !existing, type: 'password', autocomplete: 'new-password' })),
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
        card(t('edit'), childForm(() => render(), c), el('hr'), btn('🗑 ' + t('delete'), async () => { if (confirm(t('delete_child_confirm'))) { await api('DELETE', '/api/children/' + c.id); go('#/children'); } }, 'btn btn-danger btn-sm')),
        card(t('how_protects'), el('p', { class: 'muted' }, t('child_view_note')), el('ul', { class: 'kid-list' }, Array.from({ length: n }, (_, i) => el('li', {}, t(`kid_${band}_${i + 1}`)))),
          el('h3', {}, t('devices')), myDevices.length ? el('ul', {}, myDevices.map((d) => el('li', {}, `${d.name} (${d.kind}) ${d.ip ? '· ' + d.ip : ''}`))) : el('p', { class: 'muted' }, '—'), el('a', { href: '#/devices', class: 'btn btn-sm btn-ghost' }, t('add_device')))),
      card(t('nav_alerts'), alerts.length ? el('div', { class: 'alert-list' }, alerts.map((a) => alertRow(a))) : el('p', { class: 'muted' }, t('no_alerts'))));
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
      if (!consent.checked) return toast(t('err_consent_required'), 'warn');
      audioOut.replaceChildren(el('p', { class: 'muted' }, t('loading')));
      try {
        const r = await api('POST', `/api/audio/analyze?child_id=${audioChild.value}&consent=yes`, f, { type: f.type || 'application/octet-stream' });
        audioOut.replaceChildren(el('h4', {}, t('transcript')), el('div', { class: 'bubble' }, r.transcript || '—'), el('p', {}, `${t('alerts')}: ${r.alerts.length}`), r.results[0] ? sevBadge(r.results[0].severity) : null);
      } catch (e) { audioOut.replaceChildren(el('p', { class: 'error' }, e.status === 503 ? `${t('whisper')}: ${t('not_configured')} (AMAN_WHISPER_CMD)` : errMsg(e))); }
    };
    return el('div', { class: 'stack' },
      card(t('analyze_title'), el('p', { class: 'muted' }, t('analyze_help')),
        el('div', { class: 'chips' }, el('span', { class: 'muted' }, t('samples') + ': '), SAMPLES.map((s) => btn(L({ ar: s.label_ar, en: s.label_en }), () => { ta.value = s.text; run(); }, 'chip chip-btn'))),
        ta,
        el('div', { class: 'row gap wrap' }, field(t('for_child'), childSel), el('label', { class: 'check' }, save, ' ', t('save_alerts')), btn('🔍 ' + t('analyze_btn'), run, 'btn btn-primary')),
        out),
      card(t('audio_title'), el('p', { class: 'muted' }, t('audio_help')),
        el('div', { class: 'row gap wrap' }, field(t('for_child'), audioChild), field('🎙', file)),
        el('label', { class: 'check' }, consent, ' ', t('consent')),
        btn(t('upload'), upload, 'btn btn-primary'), audioOut));
  }

  function renderAnalysis(r) {
    const wrap = el('div', { class: 'analysis' });
    wrap.append(el('div', { class: 'row gap center' }, el('strong', {}, t('overall') + ': '), sevBadge(r.severity), r.category ? el('span', {}, catLabel(r.category)) : null, el('span', { class: 'muted' }, `score ${Number(r.score).toFixed(2)}`), r.saved ? el('span', { class: 'pill pill-new' }, `${t('alerts')}: ${r.alerts.length}`) : null));
    for (const e of r.escalations || []) {
      wrap.append(el('div', { class: 'escalation' }, el('strong', {}, `⚠ ${t('escalation')} — ${e.sender}`), el('div', { class: 'stages' }, e.stages.map((s) => el('span', { class: 'chip' }, L(S.meta.stages[s]))))));
    }
    if (r.llm) wrap.append(el('div', { class: 'advice' }, el('strong', {}, '🤖 ' + t('llm_opinion') + ': '), `${catLabel(r.llm.category)} · ${Math.round(r.llm.risk * 100)}% — `, S.lang === 'ar' ? r.llm.explanation_ar : r.llm.explanation_en));
    else if (r.score >= 0.25) wrap.append(el('p', { class: 'muted small' }, t('llm_unavailable')));
    wrap.append(el('div', { class: 'chat' }, r.messages.map((m) => el('div', { class: `bubble ${m.direction === 'out' ? 'out' : ''} sev-bg-${m.result.severity}` },
      el('div', { class: 'bubble-head' }, el('b', {}, m.sender), m.result.severity !== 'none' ? sevBadge(m.result.severity) : null),
      el('div', {}, m.text),
      m.result.matches.length ? el('div', { class: 'reasons-inline' }, m.result.matches.map((x) => el('span', { class: 'chip' }, `${catLabel(x.cat)}: ${S.lang === 'ar' ? x.d_ar : x.d_en}`))) : null,
      m.result.context.gaming && m.result.matches.some((x) => x.cat === 'threat') ? el('small', { class: 'muted' }, S.lang === 'ar' ? '🎮 سياق ألعاب — خُفّضت الخطورة' : '🎮 Gaming context — risk reduced') : null))));
    return wrap;
  }

  // ─── network ─────────────────────────────────────────────────
  async function viewNetwork() {
    const n = await api('GET', '/api/network');
    const domain = el('input', { placeholder: 'example.com', dir: 'ltr' });
    const checkOut = el('span');
    const ruleDomain = el('input', { placeholder: 'example.com', dir: 'ltr' });
    const ruleAction = el('select', {}, el('option', { value: 'block' }, t('block')), el('option', { value: 'allow' }, t('allow')));
    const kv = (k, v) => el('div', { class: 'kv' }, el('span', { class: 'muted' }, k), el('strong', {}, v));
    return el('div', { class: 'stack' },
      card(t('net_title'),
        el('div', { class: 'kv-grid' },
          kv(t('status'), n.dns.running ? '🟢 ' + t('dns_running') : '🔴 ' + t('dns_stopped') + (n.dns.error ? ` (${n.dns.error})` : '')),
          kv(t('dns_port'), `UDP ${n.dns.port}`), kv(t('upstream'), n.dns.upstream), kv(t('blocklist_size'), n.dns.blocklist_size),
          kv(t('queries'), n.dns.queries), kv(t('blocked'), n.dns.blocked)),
        el('div', { class: 'chips' }, Object.entries(n.dns.categories).map(([c, k]) => el('span', { class: 'chip' }, `${L(S.meta.dns_categories[c]) || c}: ${k}`))),
        el('details', {}, el('summary', {}, t('dns_setup')), el('p', {}, t('dns_setup_text')))),
      el('div', { class: 'grid-2' },
        card(t('check_domain'), el('div', { class: 'row gap' }, domain, btn(t('check'), async () => {
          const r = await api('GET', '/api/network/check?domain=' + encodeURIComponent(domain.value));
          checkOut.replaceChildren(r.blocked ? el('span', { class: 'badge sev-high' }, `⛔ ${t('blocked')} — ${L(S.meta.dns_categories[r.category]) || r.category}`) : el('span', { class: 'badge sev-none' }, '✓ ' + t('allow')));
        }, 'btn')), checkOut),
        card(t('family_rules'), el('div', { class: 'row gap' }, ruleDomain, ruleAction, btn(t('add'), async () => {
          try { await api('POST', '/api/network/rules', { domain: ruleDomain.value, action: ruleAction.value }); render(); } catch (e) { toast(errMsg(e), 'warn'); }
        }, 'btn btn-primary')),
        el('ul', { class: 'rules' }, n.rules.map((r) => el('li', {}, el('span', { class: 'badge ' + (r.action === 'block' ? 'sev-high' : 'sev-none') }, t(r.action)), ' ', el('code', {}, r.domain), ' ', btn('✕', async () => { await api('DELETE', '/api/network/rules/' + r.id); render(); }, 'btn btn-sm btn-ghost')))))),
      card(t('recent_blocks'), n.recent.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, t('when')), el('th', {}, t('domain')), el('th', {}, t('category')), el('th', {}, t('child')), el('th', {}, t('device_ip')))),
        el('tbody', {}, n.recent.map((r) => el('tr', {}, el('td', {}, ago(r.created_at)), el('td', { dir: 'ltr' }, r.domain), el('td', {}, L(S.meta.dns_categories[r.category]) || r.category), el('td', {}, r.child_name || t('unknown_device')), el('td', { dir: 'ltr' }, r.client_ip)))))) : el('p', { class: 'muted' }, '—')));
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
      el('thead', {}, el('tr', {}, el('th', {}, t('name')), el('th', {}, t('child')), el('th', {}, t('kind')), el('th', {}, 'IP'), el('th', {}, t('last_seen')), el('th', {}, ''))),
      el('tbody', {}, list.map((d) => {
        const ip = el('input', { value: d.ip || '', dir: 'ltr', class: 'input-sm', placeholder: '192.168.x.x' });
        return el('tr', {}, el('td', {}, d.name), el('td', {}, childName(d.child_id)), el('td', {}, d.kind),
          el('td', {}, ip, btn('✓', async () => { try { await api('PATCH', '/api/devices/' + d.id, { ip: ip.value }); toast(t('saved'), 'ok'); } catch (e) { toast(errMsg(e), 'warn'); } }, 'btn btn-sm btn-ghost')),
          el('td', {}, d.last_seen ? ago(d.last_seen) : t('never')),
          el('td', {}, btn('🗑', async () => { if (confirm(t('delete') + '?')) { await api('DELETE', '/api/devices/' + d.id); render(); } }, 'btn btn-sm btn-ghost')));
      })))) : el('p', { class: 'muted' }, '—');
    const listBox = el('div', {}, deviceTable(devices));
    return el('div', { class: 'stack' }, card(t('add_device'), S.children.length ? form : el('p', { class: 'muted' }, t('no_children')), result), card(t('devices'), listBox));
  }

  // ─── integrations ────────────────────────────────────────────
  async function viewIntegrations() {
    const list = await api('GET', '/api/integrations');
    const cls = { working: 'sev-none', ready: 'sev-low', partner: 'sev-medium', native: 'sev-medium' };
    return el('div', { class: 'stack' }, el('div', { class: 'int-grid' }, list.map((p) => el('section', { class: 'card int-card' },
      el('div', { class: 'row gap center' }, el('span', { class: 'int-icon' }, p.icon), el('h2', { class: 'card-title' }, p.name), el('span', { class: 'badge ' + cls[p.status] }, t('int_' + p.status))),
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
      card(t('reports_title'), el('div', { class: 'row gap wrap no-print' }, field(t('nav_reports'), period), field(t('start_date'), start), btn(t('generate'), load, 'btn btn-primary'), btn('🖨 ' + t('print'), () => window.print(), 'btn')), out),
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
        c.recommendations.length ? el('div', {}, el('h5', {}, '💡 ' + t('recommendations')), el('ul', {}, c.recommendations.map((x) => el('li', {}, L(x))))) : null)),
      r.unassigned_dns_blocks ? el('p', { class: 'muted' }, `${t('unknown_device')}: ${r.unassigned_dns_blocks} ${t('sites_blocked')}`) : null);
  }

  // ─── settings ────────────────────────────────────────────────
  async function viewSettings() {
    const [sys, audit, parents, me] = await Promise.all([api('GET', '/api/system'), api('GET', '/api/audit'), api('GET', '/api/parents'), api('GET', '/api/me')]);
    const ok = (b) => (b ? '🟢 ' + t('configured') : '⚪ ' + t('not_configured'));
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
    return el('div', { class: 'stack' },
      card(t('system_status'), el('div', { class: 'kv-grid' },
        kv(t('ollama'), (sys.ollama.ok ? '🟢 ' : '🔴 ') + `${sys.ollama.model} (${sys.ollama.mode})${sys.ollama.error ? ' — ' + sys.ollama.error : ''}`),
        kv('DNS', sys.dns.running ? `🟢 UDP ${sys.dns.port}` : '🔴 ' + (sys.dns.error || '')),
        kv(t('whisper'), ok(sys.whisper.configured)), kv(t('push'), ok(sys.notifications.ntfy)), kv('SSE', '🟢 ' + t('live')), kv('Version', sys.version))),
      card(t('privacy'), el('p', {}, t('privacy_text')), el('div', { class: 'kv-grid' }, kv(t('retention'), `${sys.privacy.retention_days} ${t('days')}`), kv('🔐', sys.privacy.encryption)),
        el('a', { class: 'btn', href: '/api/export', download: true }, '⬇ ' + t('export'))),
      el('div', { class: 'grid-2' },
        card(t('co_parent'), el('ul', {}, parents.map((p) => el('li', {}, `${p.name} — ${p.email}`))), co),
        card(t('change_password'), el('p', { class: 'muted' }, `${t('family_code_label')}: `, el('code', { class: 'mono' }, me.family.family_code)), pw)),
      card(t('audit'), el('div', { class: 'table-wrap' }, el('table', { class: 'table small' }, el('tbody', {}, audit.slice(0, 60).map((a) => el('tr', {}, el('td', {}, fmtTime(a.created_at)), el('td', {}, a.user_name || '—'), el('td', {}, a.action), el('td', { dir: 'ltr' }, a.detail || ''), el('td', { dir: 'ltr' }, a.ip || ''))))))),
      card(t('danger'), el('p', { class: 'muted' }, t('delete_family_help')), del));
  }

  // ─── child (kid) view ────────────────────────────────────────
  async function viewKid() {
    const h = await api('GET', '/api/child/home');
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
      el('header', { class: 'kid-top' }, el('div', { class: 'row gap center' }, el('span', { class: 'avatar big' }, c.avatar), el('h1', {}, `${t('hi')} ${c.name}!`)), el('div', { class: 'row gap' }, btn(t('lang_switch'), switchLang, 'btn btn-ghost btn-sm'), btn(t('logout'), logout, 'btn btn-ghost btn-sm'))),
      el('section', { class: 'card sos-card' }, sosBtn, status, msg, el('label', { class: 'check' }, loc, ' 📍 ', t('share_location'))),
      el('section', { class: 'card' }, el('h2', {}, '🙋 ' + t('report_title')), el('p', { class: 'muted' }, t('report_help')), repText, el('div', { class: 'row gap' }, field(t('platform'), repPlat), btn(t('report_btn'), report, 'btn btn-primary'))),
      el('section', { class: 'card' }, el('h2', {}, '🛡️ ' + t('how_protects')), el('ul', { class: 'kid-list' }, Array.from({ length: n }, (_, i) => el('li', {}, t(`kid_${band}_${i + 1}`))))),
      el('section', { class: 'card' }, el('h2', {}, '☎️ ' + t('helplines')), el('div', { class: 'helplines' }, h.helplines.map((x) => el('a', { class: 'helpline', href: 'tel:' + x.number }, el('strong', {}, x.number), el('span', {}, S.lang === 'ar' ? x.name_ar : x.name_en))))),
      h.my_alerts ? el('section', { class: 'card' }, el('h2', {}, t('my_alerts')), h.my_alerts.length ? el('ul', { class: 'kid-alerts' }, h.my_alerts.map((a) => el('li', {}, sevBadge(a.severity), ' ', catLabel(a.category), ' · ', ago(a.created_at), ' · ', t('st_' + a.status)))) : el('p', { class: 'muted' }, t('no_alerts'))) : null);
    shell(null, content);
  }

  // ─── boot ────────────────────────────────────────────────────
  applyLang();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  render();
})();
