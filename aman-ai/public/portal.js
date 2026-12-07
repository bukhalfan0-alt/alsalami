'use strict';
/* global AmanIcon */
/* AMAN network consent portal: shown to every device on the home network until it agrees to the monitoring terms. */
(() => {
  const T = {
    ar: {
      lang: 'English', title: 'هذه الشبكة محمية بنظام أمان', family: 'شبكة عائلة', sub: 'قبل استخدام الإنترنت على هذه الشبكة، يرجى قراءة ما تتم مراقبته والموافقة عليه.',
      what: 'ما الذي يُراقَب؟', not: 'ما الذي لا يُراقَب أبداً؟',
      w1: 'أسماء المواقع التي يطلبها جهازك (DNS) تُقارن بقوائم المواقع الضارة، ويُحجب الخطير منها.',
      w2: 'تُسجَّل محاولات الوصول المحجوبة فقط (اسم الموقع، الوقت، عنوان الجهاز) ليطّلع عليها ولي الأمر.',
      w3: 'إذا ربطت جهاز طفل بحسابه، تصل لولي الأمر تنبيهات عند محاولة فتح مواقع ضارة.',
      n1: 'لا تُقرأ الرسائل ولا المحادثات ولا كلمات المرور.',
      n2: 'لا يُفك تشفير أي اتصال (HTTPS) ولا يُرى محتوى الصفحات.',
      n3: 'لا تُرسل أي بيانات خارج المنزل؛ كل شيء يبقى على سيرفر العائلة.',
      n4: 'المواقع المسموحة لا تُسجَّل أسماؤها.',
      kid_title: 'لك يا بطل 👋', kid_text: 'أمان مثل حزام الأمان على الإنترنت: يمنع المواقع الخطيرة فقط، ولا يقرأ رسائلك. إذا ضايقك أحد، اضغط زر الاستغاثة في تطبيق أمان أو كلّم والديك.',
      who: 'من أنت؟', r_child: 'طفل في العائلة', r_adult: 'شخص بالغ من العائلة', r_guest: 'ضيف',
      name: 'اسمك أو اسم الجهاز', name_ph: 'مثال: آيباد حمدان',
      link: 'ربط هذا الجهاز بحساب الطفل (اختياري)', link_hint: 'يساعد على نسب التنبيهات للطفل الصحيح. يحتاج رمز العائلة واسم المستخدم والرمز السري.',
      code: 'رمز العائلة', user: 'اسم المستخدم', pin: 'الرمز السري',
      agree: 'قرأت ما سبق وأوافق على حماية هذه الشبكة بنظام أمان', days: 'تبقى الموافقة سارية {n} يوماً، ويمكن لولي الأمر إلغاؤها في أي وقت.',
      accept: 'أوافق وأتصل بالإنترنت', decline: 'لا أوافق',
      declined: 'لن يعمل الإنترنت على هذا الجهاز عبر هذه الشبكة دون موافقة. يمكنك استخدام بيانات الجوال، أو التحدث مع ولي أمر العائلة.', back: 'رجوع',
      done: 'تمت الموافقة — أنت متصل', done_text: 'قد تحتاج لإعادة فتح المتصفح أو الانتظار بضع ثوانٍ. شكراً لمساعدتنا في حماية الأطفال.',
      linked: 'تم ربط الجهاز بحساب الطفل.', app: 'تنزيل تطبيق أمان', open: 'فتح أمان',
      already: 'هذا الجهاز وافق مسبقاً', until: 'سارية حتى', help: 'أرقام المساعدة', policy: 'إصدار السياسة',
      pc_title: 'لديك كود من ولي الأمر؟', pc_help: 'لربط جهاز الطفل بحسابه مباشرة. موافقة ولي الأمر تكفي.', pc_code: 'كود ولي الأمر (6 أرقام)', pc_btn: 'ربط الجهاز', pc_or: 'أو وافق بنفسك (للبالغين والضيوف):',
      pc_done: 'تم ربط الجهاز بحساب {name}', pc_kid: 'جهازك الآن محمي بأمان. لا أحد يقرأ رسائلك؛ نوقف فقط المواقع والكلام الخطير. إذا ضايقك أحد اضغط زر الاستغاثة في تطبيق أمان.', pc_profile: 'تثبيت ملف الحماية (iPhone/iPad)', pc_profile_hint: 'افتح هذه الصفحة في Safari ثم: الإعدادات ← تم تنزيل ملف التعريف ← تثبيت.', err_invalid_code: 'الكود غير صحيح أو انتهت صلاحيته.',
      off: 'بوابة الموافقة غير مفعّلة حالياً على هذه الشبكة.', err: 'حدث خطأ، حاول مرة أخرى.', err_invalid_credentials: 'بيانات الطفل غير صحيحة.', err_rate_limited: 'محاولات كثيرة، انتظر دقيقة.', err_locked: 'الحساب مقفل مؤقتاً.', err_not_setup: 'لم يُعدّ نظام أمان بعد.', err_invalid_name: 'اكتب اسماً.',
    },
    en: {
      lang: 'العربية', title: 'This network is protected by AMAN', family: 'Family network', sub: 'Before using the internet on this network, please read what is monitored and give your consent.',
      what: 'What is monitored?', not: 'What is never monitored?',
      w1: 'The names of websites your device looks up (DNS) are checked against harmful-site lists, and dangerous ones are blocked.',
      w2: 'Only blocked attempts are logged (site name, time, device address) for the parent to review.',
      w3: 'If you link a child\'s device to their account, the parent gets alerts when harmful sites are attempted.',
      n1: 'Messages, chats and passwords are never read.',
      n2: 'No encrypted (HTTPS) connection is decrypted and page content is never seen.',
      n3: 'No data leaves the home — everything stays on the family\'s own server.',
      n4: 'Names of allowed websites are not logged.',
      kid_title: 'For you, champ 👋', kid_text: 'AMAN is like a seat belt for the internet: it only stops dangerous sites and never reads your messages. If anyone bothers you, press the SOS button in the AMAN app or talk to your parents.',
      who: 'Who are you?', r_child: 'A child in the family', r_adult: 'An adult in the family', r_guest: 'Guest',
      name: 'Your name or device name', name_ph: 'e.g. Hamdan\'s iPad',
      link: 'Link this device to the child\'s account (optional)', link_hint: 'Helps attribute alerts to the right child. Needs the family code, username and PIN.',
      code: 'Family code', user: 'Username', pin: 'PIN',
      agree: 'I have read the above and agree to this network being protected by AMAN', days: 'Consent is valid for {n} days and the parent can revoke it at any time.',
      accept: 'Agree & connect', decline: 'I do not agree',
      declined: 'Without consent the internet will not work on this device over this network. You can use mobile data, or speak to the family\'s parent.', back: 'Back',
      done: 'Consent recorded — you are connected', done_text: 'You may need to reopen the browser or wait a few seconds. Thank you for helping keep children safe.',
      linked: 'Device linked to the child\'s account.', app: 'Download the AMAN app', open: 'Open AMAN',
      already: 'This device has already agreed', until: 'Valid until', help: 'Helplines', policy: 'Policy version',
      pc_title: 'Have a code from your parent?', pc_help: 'Links the child\'s device to their account directly. The parent\'s consent is enough.', pc_code: 'Parent code (6 digits)', pc_btn: 'Link device', pc_or: 'Or agree yourself (adults and guests):',
      pc_done: 'Device linked to {name}\'s account', pc_kid: 'Your device is now protected by AMAN. Nobody reads your messages; we only stop dangerous sites and words. If anyone bothers you, press the SOS button in the AMAN app.', pc_profile: 'Install protection profile (iPhone/iPad)', pc_profile_hint: 'Open this page in Safari, then: Settings → Profile Downloaded → Install.', err_invalid_code: 'The code is wrong or has expired.',
      off: 'The consent portal is not currently enabled on this network.', err: 'Something went wrong, please try again.', err_invalid_credentials: 'Child details are incorrect.', err_rate_limited: 'Too many attempts, wait a minute.', err_locked: 'Account temporarily locked.', err_not_setup: 'AMAN has not been set up yet.', err_invalid_name: 'Please enter a name.',
    },
  };
  let lang = (navigator.language || '').startsWith('ar') ? 'ar' : (localStorage.getItem('aman_lang') || 'ar');
  try { lang = localStorage.getItem('aman_lang') || lang; } catch { /* private mode */ }
  const t = (k) => T[lang][k] || T.en[k] || k;
  const icon = (n, size, cls) => AmanIcon(n, { size, class: cls });
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return e;
  }
  const root = document.getElementById('portal');
  let st = null; let view = 'form'; let role = 'adult'; let result = null;

  async function api(method, path, body) {
    const r = await fetch(path, { method, headers: { 'X-Aman': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || 'error'); e.code = d.error; throw e; }
    return d;
  }
  const fmt = (ts) => new Date(ts).toLocaleDateString(lang === 'ar' ? 'ar-AE' : 'en-GB', { dateStyle: 'medium', timeZone: 'Asia/Dubai' });

  function header() {
    return el('header', { class: 'p-head' },
      el('div', { class: 'p-top' },
        el('div', { class: 'p-brand' }, el('img', { src: '/icon.svg', alt: '', width: 40, height: 40 }), el('div', {}, el('strong', {}, 'أمان · AMAN'), el('small', {}, st?.family_name ? `${t('family')}: ${st.family_name}` : 'AMAN AI'))),
        el('button', { class: 'p-btn p-ghost', type: 'button', onclick: () => { lang = lang === 'ar' ? 'en' : 'ar'; try { localStorage.setItem('aman_lang', lang); } catch { /* ignore */ } draw(); } }, icon('languages', 18), t('lang'))),
      el('div', { class: 'p-hero' },
        el('div', { class: 'p-radar', 'aria-hidden': 'true' }, el('span', { class: 'p-sweep' }), el('span', { class: 'p-ring r1' }), el('span', { class: 'p-ring r2' }), icon('shieldCheck', 44, 'p-shield')),
        el('h1', {}, t('title')), el('p', {}, t('sub'))));
  }
  const li = (ic, text, cls) => el('li', { class: cls }, el('span', { class: 'p-li-ic' }, icon(ic, 18)), el('span', {}, text));

  function form() {
    const err = el('p', { class: 'p-err', role: 'alert' });
    const name = el('input', { id: 'p-name', maxlength: 60, required: true, placeholder: t('name_ph'), autocomplete: 'off' });
    const agree = el('input', { type: 'checkbox', id: 'p-agree' });
    const code = el('input', { maxlength: 10, autocapitalize: 'characters', dir: 'ltr', class: 'mono' });
    const user = el('input', { autocapitalize: 'none', dir: 'ltr' });
    const pin = el('input', { type: 'password', inputmode: 'numeric', pattern: '[0-9]{4,8}', dir: 'ltr', autocomplete: 'off' });
    const acceptBtn = el('button', { class: 'p-btn p-primary', type: 'submit', disabled: true }, icon('check', 18), t('accept'));
    agree.addEventListener('change', () => { acceptBtn.disabled = !agree.checked; });
    const kidLink = el('details', { class: 'p-link' }, el('summary', {}, icon('key', 16), t('link')), el('p', { class: 'p-muted' }, t('link_hint')),
      el('div', { class: 'p-grid3' }, el('label', {}, el('span', {}, t('code')), code), el('label', {}, el('span', {}, t('user')), user), el('label', {}, el('span', {}, t('pin')), pin)));
    const roles = el('div', { class: 'p-roles', role: 'radiogroup', 'aria-label': t('who') });
    const drawRoles = () => {
      roles.replaceChildren(...[['child', 'gamepad'], ['adult', 'userCheck'], ['guest', 'users']].map(([r, ic]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(role === r), class: 'p-role' + (role === r ? ' on' : ''), onclick: () => { role = r; drawRoles(); kidBox.hidden = role !== 'child'; } }, icon(ic, 26), el('span', {}, t('r_' + r)))));
    };
    const kidBox = el('div', { class: 'p-kid', hidden: role !== 'child' }, el('h3', {}, t('kid_title')), el('p', {}, t('kid_text')), kidLink);
    drawRoles();
    const submit = async (e) => {
      e.preventDefault(); err.textContent = '';
      if (!agree.checked) return;
      acceptBtn.disabled = true;
      try {
        const body = { name: name.value.trim(), role, agree: true };
        if (role === 'child' && user.value.trim()) Object.assign(body, { family_code: code.value, username: user.value, pin: pin.value });
        result = await api('POST', '/api/portal/accept', body);
        view = 'done'; draw();
      } catch (ex) { err.textContent = t('err_' + ex.code) !== 'err_' + ex.code ? t('err_' + ex.code) : t('err'); acceptBtn.disabled = false; }
    };
    return el('form', { class: 'p-card p-form', onsubmit: submit },
      el('h2', {}, t('who')), roles, kidBox,
      el('label', { class: 'p-field', for: 'p-name' }, el('span', {}, t('name')), name),
      el('label', { class: 'p-agree', for: 'p-agree' }, agree, el('span', {}, t('agree'))),
      el('p', { class: 'p-muted p-small' }, t('days').replace('{n}', st.consent_days)),
      err,
      el('div', { class: 'p-actions' }, acceptBtn, el('button', { class: 'p-btn p-ghost', type: 'button', onclick: () => { view = 'declined'; draw(); } }, icon('x', 18), t('decline'))));
  }

  function parentCode() {
    const err = el('p', { class: 'p-err', role: 'alert' });
    const code = el('input', { inputmode: 'numeric', pattern: '[0-9 ]{6,7}', maxlength: 7, dir: 'ltr', class: 'mono p-code', placeholder: '000 000', autocomplete: 'one-time-code' });
    const go = el('button', { class: 'p-btn p-primary', type: 'submit' }, icon('key', 18), t('pc_btn'));
    const submit = async (e) => {
      e.preventDefault(); err.textContent = ''; go.disabled = true;
      try { result = await api('POST', '/api/portal/pair', { code: code.value }); view = 'paired'; draw(); }
      catch (ex) { err.textContent = t('err_' + ex.code) !== 'err_' + ex.code ? t('err_' + ex.code) : t('err'); go.disabled = false; }
    };
    return el('form', { class: 'p-card p-pc', onsubmit: submit },
      el('h2', {}, icon('key', 20), t('pc_title')), el('p', { class: 'p-muted' }, t('pc_help')),
      el('div', { class: 'p-pc-row' }, el('label', { class: 'p-field' }, el('span', {}, t('pc_code')), code), go), err);
  }
  function paired() {
    return el('section', { class: 'p-card p-done' },
      el('div', { class: 'p-done-ic' }, icon('shieldCheck', 40)),
      el('h2', {}, t('pc_done').replace('{name}', result.child_name)),
      el('p', {}, t('pc_kid')),
      result.profile_url ? el('div', { class: 'p-profile' }, el('a', { class: 'p-btn p-primary', href: result.profile_url }, icon('download', 18), t('pc_profile')), el('p', { class: 'p-muted p-small' }, t('pc_profile_hint'))) : null,
      el('div', { class: 'p-actions' }, el('a', { class: 'p-btn p-ghost', href: result.app_url + '/' }, icon('external', 18), t('open'))));
  }

  function terms() {
    return el('section', { class: 'p-terms' },
      el('div', { class: 'p-card' }, el('h2', {}, icon('eye', 20), t('what')), el('ul', { class: 'p-list' }, li('globe', t('w1')), li('shieldAlert', t('w2')), li('bell', t('w3')))),
      el('div', { class: 'p-card p-good' }, el('h2', {}, icon('lock', 20), t('not')), el('ul', { class: 'p-list' }, li('message', t('n1'), 'no'), li('lock', t('n2'), 'no'), li('server', t('n3'), 'no'), li('check', t('n4'), 'no'))));
  }

  function done(already) {
    const c = already ? st.consent : null;
    const app = (result?.app_url || st.app_url) + '/#/download';
    return el('section', { class: 'p-card p-done' },
      el('div', { class: 'p-done-ic' }, icon('check', 40)),
      el('h2', {}, already ? t('already') : t('done')),
      c ? el('p', {}, `${c.name} · ${t('until')}: ${fmt(c.expires_at)}`) : el('p', {}, t('done_text')),
      result?.linked_child ? el('p', { class: 'p-ok' }, icon('userCheck', 18), t('linked')) : null,
      el('div', { class: 'p-actions' }, el('a', { class: 'p-btn p-primary', href: app }, icon('download', 18), t('app')), el('a', { class: 'p-btn p-ghost', href: (result?.app_url || st.app_url) + '/' }, icon('external', 18), t('open'))));
  }

  function footer() {
    return el('footer', { class: 'p-foot' },
      el('div', { class: 'p-help' }, icon('phoneCall', 16), t('help') + ':', (st?.helplines || []).map((h) => el('a', { href: 'tel:' + h.number }, `${h.number} ${lang === 'ar' ? h.name_ar : h.name_en}`))),
      el('small', { dir: 'ltr' }, `${t('policy')}: ${st?.policy_version || '—'}${st?.ip ? ' · ' + st.ip : ''}`));
  }

  function draw() {
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    const body = [];
    if (!st.enabled && !st.consented && view === 'form') body.push(el('div', { class: 'p-card p-info' }, icon('info', 20), t('off')));
    if (view === 'paired') body.push(paired());
    else if (view === 'done') body.push(done(false));
    // an already-allowed device (consent / exempt) can still be linked to a child with the parent's code
    else if (st.consented && view === 'form') body.push(done(true), st.consent?.kind === 'parent' ? null : parentCode(), terms());
    else if (view === 'declined') body.push(el('section', { class: 'p-card p-declined' }, icon('octagon', 36), el('p', {}, t('declined')), el('button', { class: 'p-btn', type: 'button', onclick: () => { view = 'form'; draw(); } }, t('back'))));
    else body.push(parentCode(), terms(), el('p', { class: 'p-or' }, t('pc_or')), form());
    root.replaceChildren(header(), el('div', { class: 'p-body' }, body), footer());
  }

  api('GET', '/api/portal/status').then((s) => { st = s; draw(); }).catch(() => { st = { enabled: true, consented: false, consent_days: 30, helplines: [] }; draw(); });
})();
