'use strict';
/* AMAN icon set: 24×24 stroke icons drawn for this project, built with createElementNS (no innerHTML). */
(() => {
  const P = (d) => ['p', d];
  const C = (cx, cy, r) => ['c', cx, cy, r];
  const R = (x, y, w, h, rx = 0) => ['r', x, y, w, h, rx];
  const SHIELD = 'M12 2.5l8 3v6.2c0 5-3.4 8.9-8 9.8-4.6-.9-8-4.8-8-9.8V5.5z';
  const ICONS = {
    shield: [P(SHIELD)],
    shieldCheck: [P(SHIELD), P('M8.5 12l2.5 2.5 4.6-5')],
    shieldAlert: [P(SHIELD), P('M12 8v4.5 M12 16h.01')],
    radar: [C(12, 12, 9), C(12, 12, 5), P('M12 12l6.4-6.4'), C(12, 12, 1)],
    eye: [P('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z'), C(12, 12, 3)],
    bell: [P('M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9'), P('M10.3 21a1.94 1.94 0 0 0 3.4 0')],
    users: [C(9, 7, 4), P('M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2'), P('M16 3.13a4 4 0 0 1 0 7.75'), P('M21 21v-2a4 4 0 0 0-3-3.85')],
    scan: [P('M3 7V5a2 2 0 0 1 2-2h2 M17 3h2a2 2 0 0 1 2 2v2 M21 17v2a2 2 0 0 1-2 2h-2 M7 21H5a2 2 0 0 1-2-2v-2'), C(11, 11, 3.5), P('M13.6 13.6L16.5 16.5')],
    globe: [C(12, 12, 9), P('M3 12h18'), P('M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18')],
    devices: [R(2, 4, 14, 10, 2), P('M6 18h6 M9 14v4'), R(17, 8, 5, 12, 1.5)],
    chart: [P('M3 3v18h18'), P('M7 15l4-4 3 3 5-6')],
    plug: [P('M9 2v6 M15 2v6 M6 8h12v3a6 6 0 0 1-12 0z M12 17v5')],
    sliders: [P('M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h11 M19 18h1'), C(15, 6, 2), C(9, 12, 2), C(17, 18, 2)],
    download: [P('M12 3v12 M7 10l5 5 5-5 M5 21h14')],
    lock: [R(4, 11, 16, 10, 2), P('M8 11V7a4 4 0 0 1 8 0v4'), P('M12 15v2')],
    unlock: [R(4, 11, 16, 10, 2), P('M8 11V7a4 4 0 0 1 7.8-1.2')],
    wifi: [P('M2 8.5a15 15 0 0 1 20 0 M5 12a10 10 0 0 1 14 0 M8.5 15.5a5 5 0 0 1 7 0'), C(12, 19, 1)],
    cpu: [R(5, 5, 14, 14, 2), R(9, 9, 6, 6, 1), P('M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3')],
    userCheck: [C(9, 7, 4), P('M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2'), P('M16 11l2 2 4-4')],
    lifebuoy: [C(12, 12, 9), C(12, 12, 4), P('M5.6 5.6l3.6 3.6 M14.8 14.8l3.6 3.6 M14.8 9.2l3.6-3.6 M5.6 18.4l3.6-3.6')],
    alert: [P('M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'), P('M12 9v4 M12 17h.01')],
    octagon: [P('M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9z'), P('M12 8v4 M12 16h.01')],
    check: [P('M20 6L9 17l-5-5')],
    x: [P('M18 6L6 18 M6 6l12 12')],
    info: [C(12, 12, 9), P('M12 16v-4 M12 8h.01')],
    windows: [P('M3 5.6l7.5-1.1v7H3z M12.5 4.2L21 3v8.5h-8.5z M3 12.5h7.5v7L3 18.4z M12.5 12.5H21V21l-8.5-1.2z')],
    phone: [R(6, 2, 12, 20, 2.5), P('M11 18h2')],
    tablet: [R(4, 2, 16, 20, 2), P('M11 18h2')],
    android: [P('M6 11a6 6 0 0 1 12 0v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z M8 5.5L6.5 3 M16 5.5L17.5 3 M9.5 9h.01 M14.5 9h.01')],
    monitor: [R(2, 3, 20, 14, 2), P('M8 21h8 M12 17v4')],
    hook: [P('M12 2v11a4 4 0 1 1-8 0v-1.5 M4 11.5l2 2'), C(12, 2.5, .5)],
    link: [P('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7')],
    ban: [C(12, 12, 9), P('M5.6 5.6l12.8 12.8')],
    frown: [C(12, 12, 9), P('M16 16s-1.5-2-4-2-4 2-4 2 M9 9h.01 M15 9h.01')],
    tag: [P('M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z'), C(7.5, 7.5, 1.5)],
    heart: [P('M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z')],
    flag: [P('M4 22V4a1 1 0 0 1 1-1h12l-2 4 2 4H5')],
    phoneCall: [P('M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z')],
    logout: [P('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9')],
    languages: [P('M4 5h9 M8.5 3v2 M11 5c-.8 4-3.4 7-7 8.5 M6 8.5c1 2 3 3.5 5.5 4.5 M13 21l4-9 4 9 M14.5 18h5')],
    mic: [R(9, 2, 6, 12, 3), P('M5 10a7 7 0 0 0 14 0 M12 17v5')],
    activity: [P('M22 12h-4l-3 9L9 3l-3 9H2')],
    key: [C(7.5, 15.5, 4.5), P('M10.7 12.3L21 2 M16 7l3 3 M18.5 4.5l2 2')],
    trash: [P('M3 6h18 M8 6V4h8v2 M6 6l1 15h10l1-15')],
    copy: [R(9, 9, 12, 12, 2), P('M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1')],
    printer: [P('M6 9V2h12v7 M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2'), R(6, 14, 12, 8)],
    file: [P('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M9 13h6 M9 17h6')],
    chat: [P('M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 0 1-.9-3.8 8.38 8.38 0 0 1 8.5-8.5 8.5 8.5 0 0 1 8.5 8.5z')],
    user: [C(12, 8, 4), P('M4 21a8 8 0 0 1 16 0')],
    handshake: [P('M11 17l-2 2a1.5 1.5 0 0 1-2-2l4-4 M8 15l-2 2a1.5 1.5 0 0 1-2-2l3-3 M3 9l4-4 4 2 M21 9l-4-4-3 1.5 M12 7l3 3 4 4a1.5 1.5 0 0 1-2 2l-2-2 M14 14a1.5 1.5 0 0 1-2 2')],
    fingerprint: [P('M12 11a2 2 0 0 0-2 2c0 2.5.5 4 1 5 M12 7a6 6 0 0 1 6 6c0 1 0 2.5-.3 3.5 M12 3a10 10 0 0 0-8 4 M20 7a10 10 0 0 1 1.5 7 M6 20c-1-2-1.5-4-1.5-7a7.5 7.5 0 0 1 .5-2.7 M15 13a3 3 0 0 0-3-3')],
    pin: [P('M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z'), C(12, 10, 3)],
    bulb: [P('M9 18h6 M10 22h4 M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z')],
    gamepad: [R(2, 6, 20, 12, 6), P('M6 12h4 M8 10v4 M15 11h.01 M18 13h.01')],
    sparkles: [P('M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z')],
    home: [P('M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z')],
    plus: [P('M12 5v14 M5 12h14')],
    refresh: [P('M21 12a9 9 0 1 1-2.6-6.4 M21 3v6h-6')],
    server: [R(3, 3, 18, 8, 2), R(3, 13, 18, 8, 2), P('M7 7h.01 M7 17h.01')],
    message: [P('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z')],
    clock: [C(12, 12, 9), P('M12 7v5l3 2')],
    volume: [P('M4 9.5h3.5L12 5.5v13l-4.5-4H4z'), P('M15.5 9a4 4 0 0 1 0 6 M18 6.5a7.5 7.5 0 0 1 0 11')],
    volumeOff: [P('M4 9.5h3.5L12 5.5v13l-4.5-4H4z'), P('M16 9.5l5 5 M21 9.5l-5 5')],
    moon: [P('M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z')],
    send: [P('M22 2 11 13 M22 2l-7 20-4-9-9-4 20-7z')],
    chevron: [P('M15 18l-6-6 6-6')],
    calendar: [P('M8 2v4 M16 2v4 M3 10h18'), P('M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z')],
    gift: [P('M20 12v10H4V12 M2 7h20v5H2z M12 22V7'), P('M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z')],
    pulse: [P('M22 12h-4l-3 9L9 3l-3 9H2')],
    sun: [C(12, 12, 4), P('M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4')],
    pause: [C(12, 12, 9), P('M10 9v6 M14 9v6')],
    play: [C(12, 12, 9), P('M10 8.5l5.5 3.5-5.5 3.5z')],
    book: [P('M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z'), P('M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5')],
    gauge: [P('M4.5 17a8.5 8.5 0 1 1 15 0'), P('M12 13l4-4'), C(12, 13, 1.2)],
    crosshair: [C(12, 12, 8), P('M12 2v4 M12 18v4 M2 12h4 M18 12h4')],
    pill: [P('M10.5 20.5a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7z M8.5 8.5l7 7')],
    flame: [P('M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-4 3 0-2 0-4-2-6-1 3-4 6-4 11 0 5 3 8 7 8z')],
    external: [P('M15 3h6v6 M10 14L21 3 M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6')],
  };
  const NS = 'http://www.w3.org/2000/svg';
  function icon(name, opts = {}) {
    const svg = document.createElementNS(NS, 'svg');
    const size = opts.size || 20;
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size); svg.setAttribute('height', size);
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', opts.stroke || 1.9); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'ic' + (opts.class ? ' ' + opts.class : ''));
    for (const s of ICONS[name] || ICONS.shield) {
      let e;
      if (s[0] === 'p') { e = document.createElementNS(NS, 'path'); e.setAttribute('d', s[1]); }
      else if (s[0] === 'c') { e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', s[1]); e.setAttribute('cy', s[2]); e.setAttribute('r', s[3]); }
      else { e = document.createElementNS(NS, 'rect'); e.setAttribute('x', s[1]); e.setAttribute('y', s[2]); e.setAttribute('width', s[3]); e.setAttribute('height', s[4]); if (s[5]) e.setAttribute('rx', s[5]); }
      svg.append(e);
    }
    return svg;
  }
  icon.names = Object.keys(ICONS);
  // category → icon (detector categories)
  icon.CATEGORY = { grooming: 'hook', sextortion: 'link', harassment: 'ban', bullying: 'frown', scam: 'tag', threat: 'alert', harmful: 'octagon', selfharm: 'heart', privacy: 'unlock', network: 'globe', sos: 'lifebuoy', report: 'flag', talk: 'chat', tamper: 'shieldAlert', extremism: 'flame', violence: 'crosshair', drugs: 'pill', imitation: 'copy', adult: 'ban', security: 'lock',
    // DNS / site categories
    phishing: 'tag', malware: 'octagon', gambling: 'gamepad', anonchat: 'chat', ads: 'tag', weapons: 'crosshair',
    bedtime: 'moon', prayer: 'moon', paused: 'pause', study: 'book', focus: 'book', app_blocked: 'ban', time_limit: 'clock', bypass: 'shieldAlert', custom: 'ban' };
  window.AmanIcon = icon;
})();
