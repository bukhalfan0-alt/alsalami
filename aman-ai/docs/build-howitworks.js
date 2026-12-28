'use strict';
const pptxgen = require('pptxgenjs');
const p = new pptxgen();
p.layout = 'LAYOUT_WIDE'; // 13.3 x 7.5
p.rtlMode = true;
p.author = 'AMAN';
p.title = 'أمان — كيف يعمل البرنامج';

// palette
const TEAL = '00843D', TEAL_D = '064D2A', MINT = 'D7F2E1', INK = '0F172A', SLATE = '475569', LIGHT = 'F1FAF4', LINE = 'CBD5E1', WHITE = 'FFFFFF', GOLD = 'C8961E', RED = 'DC2626';
const FONT = 'Arial';
const W = 13.33, H = 7.5;
const COPY = '\u00A9 2025 \u0645\u062d\u0645\u062f \u062e\u0644\u0641\u0627\u0646 \u0627\u0644\u0633\u0644\u0627\u0645\u064a \u00b7 \u062c\u0645\u064a\u0639 \u0627\u0644\u062d\u0642\u0648\u0642 \u0645\u062d\u0641\u0648\u0638\u0629';
function mkSlide() { const sl = p.addSlide(); sl.addText(COPY, { x: 0.4, y: 7.06, w: 12.53, h: 0.3, fontFace: FONT, rtlMode: true, align: 'center', fontSize: 8, color: '94A3B8', isTextBox: true }); return sl; }


const AR = (t) => ({ fontFace: FONT, rtlMode: true, align: 'right' });
function tx(slide, text, opt) { slide.addText(text, Object.assign({ fontFace: FONT, rtlMode: true, align: 'right', isTextBox: true }, opt)); }
function bg(slide, color) { slide.background = { color }; }

// numbered circle badge
function badge(slide, n, x, y, d, fill, txtColor) {
  slide.addShape('ellipse', { x, y, w: d, h: d, fill: { color: fill }, line: { type: 'none' } });
  slide.addText(String(n), { x, y, w: d, h: d, align: 'center', valign: 'middle', fontFace: FONT, bold: true, fontSize: 22, color: txtColor || WHITE, isTextBox: true });
}
function card(slide, x, y, w, h, fill) {
  slide.addShape('roundRect', { x, y, w, h, rectRadius: 0.12, fill: { color: fill || WHITE }, line: { color: LINE, width: 1 }, shadow: { type: 'outer', blur: 6, offset: 2, angle: 90, color: 'B9C4CF', opacity: 0.35 } });
}
function iconDot(slide, emoji, x, y, d, fill) {
  slide.addShape('ellipse', { x, y, w: d, h: d, fill: { color: fill || MINT }, line: { type: 'none' } });
  slide.addText(emoji, { x, y, w: d, h: d, align: 'center', valign: 'middle', fontSize: Math.round(d * 20), isTextBox: true });
}

// ───────────────────────── 1. TITLE ─────────────────────────
let s = mkSlide(); bg(s, TEAL_D);
s.addShape('ellipse', { x: 9.6, y: -2.1, w: 6.2, h: 6.2, fill: { color: TEAL }, line: { type: 'none' } });
s.addShape('ellipse', { x: 11.2, y: 3.9, w: 4.6, h: 4.6, fill: { color: '155E59' }, line: { type: 'none' } });
s.addText('🛡️', { x: 0.6, y: 0.5, w: 1.4, h: 1.4, fontSize: 54, align: 'center', valign: 'middle', isTextBox: true });
tx(s, 'أمان', { x: 0.6, y: 2.4, w: 12.1, h: 1.2, fontSize: 60, bold: true, color: WHITE, align: 'center' });
tx(s, 'المنظومة الذكية لحماية الأطفال في البيت', { x: 0.6, y: 3.7, w: 12.1, h: 0.7, fontSize: 24, color: MINT, align: 'center' });
tx(s, 'كيف يعمل البرنامج — شرح مبسّط خطوة بخطوة', { x: 0.6, y: 4.5, w: 12.1, h: 0.6, fontSize: 17, color: 'A7F3D0', align: 'center' });
s.addShape('roundRect', { x: 5.16, y: 5.7, w: 3.0, h: 0.55, rectRadius: 0.27, fill: { color: GOLD }, line: { type: 'none' } });
s.addText('يعمل بالذكاء الاصطناعي محلياً', { x: 5.16, y: 5.7, w: 3.0, h: 0.55, align: 'center', valign: 'middle', fontFace: FONT, rtlMode: true, bold: true, fontSize: 12, color: INK, isTextBox: true });

// helper: section header bar
function header(slide, kicker, title) {
  tx(slide, kicker, { x: 0.6, y: 0.45, w: 12.1, h: 0.4, fontSize: 13, bold: true, color: TEAL });
  tx(slide, title, { x: 0.6, y: 0.82, w: 12.1, h: 0.8, fontSize: 32, bold: true, color: INK });
}

// ───────────────────────── 2. PROBLEM ─────────────────────────
s = mkSlide(); bg(s, WHITE);
header(s, 'لماذا نحتاجه', 'الخطر صار داخل البيت');
const probs = [
  ['🎮', 'الألعاب والدردشة', 'غرباء يتواصلون مع الأطفال داخل الألعاب ومنصات التواصل'],
  ['🕵️', 'الاستدراج والابتزاز', 'محاولات خداع الطفل للحصول على صور أو معلومات أو نقوده'],
  ['💊', 'محتوى ضار', 'مواقع إباحية، ترويج مخدرات، تطرّف، وتنمّر إلكتروني'],
  ['👁️', 'بلا رقابة', 'ولي الأمر لا يرى ما يحدث، ويكتشف المشكلة بعد فوات الأوان'],
];
probs.forEach((c, i) => {
  const col = i % 2, row = Math.floor(i / 2);
  const x = col === 0 ? 6.95 : 0.6, y = 1.9 + row * 2.45;
  card(s, x, y, 5.78, 2.15, LIGHT);
  iconDot(s, c[0], x + 4.9, y + 0.35, 0.72, WHITE);
  tx(s, c[1], { x: x + 0.3, y: y + 0.3, w: 4.4, h: 0.55, fontSize: 19, bold: true, color: TEAL_D });
  tx(s, c[2], { x: x + 0.3, y: y + 0.95, w: 5.15, h: 1.0, fontSize: 14, color: SLATE });
});

// ───────────────────────── 3. WHAT IS AMAN ─────────────────────────
s = mkSlide(); bg(s, TEAL_D);
tx(s, 'ما هو أمان؟', { x: 0.6, y: 1.7, w: 12.1, h: 0.8, fontSize: 30, bold: true, color: MINT, align: 'center' });
tx(s, 'حارس ذكي لشبكة بيتك', { x: 0.6, y: 2.6, w: 12.1, h: 1.0, fontSize: 44, bold: true, color: WHITE, align: 'center' });
tx(s, 'يراقب مؤشرات الخطر على أجهزة الأطفال، يحلّلها بالذكاء الاصطناعي،\nوينبّهك فوراً — كل ذلك داخل بيتك وبخصوصية تامة', { x: 1.6, y: 3.9, w: 10.1, h: 1.3, fontSize: 18, color: 'A7F3D0', align: 'center', lineSpacingMultiple: 1.2 });

// ───────────────────────── 4. HOW IT WORKS — OVERVIEW (3 steps) ─────────────────────────
s = mkSlide(); bg(s, WHITE);
header(s, 'آلية العمل', 'كيف يعمل؟ ثلاث خطوات');
const steps = [
  ['1', '🔌', 'يتصل بالشبكة', 'كل أجهزة البيت تمرّ عبر أمان من خلال الراوتر'],
  ['2', '🧠', 'يحلّل بالذكاء', 'يفحص المواقع والمحادثات ويصنّف درجة الخطورة'],
  ['3', '🔔', 'ينبّهك فوراً', 'يرسل تنبيهاً لجوالك باسم الحساب ونوع الخطر'],
];
steps.forEach((c, i) => {
  // right to left: step 1 on the right
  const x = 8.95 - i * 4.17;
  card(s, x, 2.2, 3.85, 3.5, LIGHT);
  badge(s, c[0], x + 1.5, 2.5, 0.85, TEAL);
  iconDot(s, c[1], x + 1.42, 3.55, 1.0, WHITE);
  tx(s, c[2], { x: x + 0.15, y: 4.65, w: 3.55, h: 0.5, fontSize: 19, bold: true, color: TEAL_D, align: 'center' });
  tx(s, c[3], { x: x + 0.25, y: 5.15, w: 3.35, h: 0.9, fontSize: 13, color: SLATE, align: 'center' });
  if (i < 2) s.addText('←', { x: x + 3.72, y: 3.6, w: 0.5, h: 0.6, fontSize: 28, bold: true, color: TEAL, align: 'center', isTextBox: true });
});
tx(s, 'المعالجة كلها داخل جهاز المنزل — لا تخرج أي بيانات لأي جهة خارجية', { x: 0.6, y: 6.25, w: 12.1, h: 0.5, fontSize: 14, italic: true, color: TEAL, align: 'center' });

// ───────────────────────── 5. STEP 1 ─────────────────────────
function stepSlide(num, emoji, title, kicker, points, note) {
  const sl = mkSlide(); bg(sl, WHITE);
  // left visual panel
  sl.addShape('roundRect', { x: 0.6, y: 1.0, w: 4.4, h: 5.6, rectRadius: 0.15, fill: { color: TEAL_D }, line: { type: 'none' } });
  badge(sl, num, 2.45, 1.7, 1.1, GOLD, INK);
  sl.addText(emoji, { x: 1.6, y: 3.1, w: 2.4, h: 1.8, fontSize: 80, align: 'center', valign: 'middle', isTextBox: true });
  tx(sl, title, { x: 0.7, y: 5.05, w: 4.2, h: 0.8, fontSize: 24, bold: true, color: WHITE, align: 'center' });
  // right content
  tx(sl, kicker, { x: 5.3, y: 1.2, w: 7.4, h: 0.4, fontSize: 13, bold: true, color: TEAL });
  tx(sl, 'الخطوة ' + num + ' · ' + title, { x: 5.3, y: 1.6, w: 7.4, h: 0.7, fontSize: 28, bold: true, color: INK });
  points.forEach((pt, i) => {
    const y = 2.7 + i * 1.0;
    iconDot(sl, '✓', 11.9, y, 0.5, MINT);
    tx(sl, pt[0], { x: 5.3, y: y - 0.02, w: 6.4, h: 0.5, fontSize: 17, bold: true, color: TEAL_D });
    tx(sl, pt[1], { x: 5.3, y: y + 0.42, w: 6.4, h: 0.5, fontSize: 13, color: SLATE });
  });
  if (note) {
    sl.addShape('roundRect', { x: 5.3, y: 6.0, w: 7.4, h: 0.72, rectRadius: 0.1, fill: { color: LIGHT }, line: { color: TEAL, width: 1 } });
    tx(sl, note, { x: 5.5, y: 6.0, w: 7.0, h: 0.72, fontSize: 13, color: TEAL_D, valign: 'middle' });
  }
  return sl;
}
stepSlide('1', '🔌', 'يتصل بالشبكة', 'آلية العمل — الخطوة الأولى', [
  ['يمرّ عبر الراوتر', 'إعداد بسيط مرة واحدة يجعل كل الأجهزة تمرّ من أمان'],
  ['يكتشف كل الأجهزة', 'جوالات، أجهزة لوحية، ألعاب، كاميرات، أجهزة ذكية'],
  ['يصنّف كل جهاز', 'يربط كل جهاز بصاحبه وعمره وغرفته في «خريطة البيت»'],
], 'لا يحتاج تثبيت برنامج على كل جهاز — يحمي الشبكة كلها دفعة واحدة');

// ───────────────────────── 6. STEP 2 ─────────────────────────
stepSlide('2', '🧠', 'يحلّل بالذكاء', 'آلية العمل — الخطوة الثانية', [
  ['يفحص المواقع', 'يحظر الإباحية والتصيّد والمحتوى الضار على كل الأجهزة'],
  ['يقرأ ما يُسمح به', 'متصفح الكمبيوتر، الألعاب المرتبطة، والاستماع الظاهر بموافقة'],
  ['يصنّف الخطورة', 'منخفض · متوسط · عالٍ · حرج — بالعربية والإنجليزية واللهجات'],
], 'الذكاء الاصطناعي يعمل محلياً — لا يرسل أي محادثة لأي سحابة خارجية');

// ───────────────────────── 7. STEP 3 ─────────────────────────
stepSlide('3', '🔔', 'ينبّهك فوراً', 'آلية العمل — الخطوة الثالثة', [
  ['تنبيه فوري للجوال', 'يصلك على جوالك حتى لو البرنامج مسكّر، مع نغمة تنبيه'],
  ['تفاصيل واضحة', 'اسم الطفل، نوع الخطر، واسم الحساب المشبوه إن وُجد'],
  ['القرار لك', 'تحظر، تبلّغ، أو تتجاهل — وأمان يتعلّم من قرارك'],
], 'تقرير حادثة رسمي جاهز للطباعة ورفعه للجهات المختصة عند الحاجة');

// ───────────────────────── 8. WHAT IT PROTECTS ─────────────────────────
s = mkSlide(); bg(s, WHITE);
header(s, 'نطاق الحماية', 'ما الذي يحمي منه؟');
const threats = [
  ['🚫', 'المحتوى الإباحي', 'حظر تلقائي على كل الأجهزة'],
  ['🕵️', 'الاستدراج', 'كشف الغرباء وتنبيهك باسمهم'],
  ['😢', 'التنمّر والابتزاز', 'تحليل المحادثات والتهديدات'],
  ['💊', 'المخدرات والتطرّف', 'كشف الكلام والترويج الخطير'],
  ['⏰', 'إدمان الألعاب', 'أوقات نوم وحدود لعب ومكافآت'],
  ['🔒', 'أمن الشبكة', 'كشف الاختراق والأجهزة الغريبة'],
];
threats.forEach((c, i) => {
  const col = i % 3, row = Math.floor(i / 3);
  const x = 9.12 - col * 4.26, y = 1.95 + row * 2.3;
  card(s, x, y, 3.95, 2.0, WHITE);
  iconDot(s, c[0], x + 1.42, y + 0.28, 1.0, MINT);
  tx(s, c[1], { x: x + 0.15, y: y + 1.32, w: 3.65, h: 0.4, fontSize: 16, bold: true, color: TEAL_D, align: 'center' });
  tx(s, c[2], { x: x + 0.15, y: y + 1.68, w: 3.65, h: 0.35, fontSize: 11.5, color: SLATE, align: 'center' });
});

// ───────────────────────── 9. PRIVACY ─────────────────────────
s = mkSlide(); bg(s, TEAL_D);
tx(s, 'الخصوصية أولاً', { x: 0.6, y: 0.7, w: 12.1, h: 0.4, fontSize: 13, bold: true, color: MINT });
tx(s, 'حماية بلا تجسّس', { x: 0.6, y: 1.05, w: 12.1, h: 0.8, fontSize: 32, bold: true, color: WHITE });
const priv = [
  ['🏠', 'كل شيء داخل بيتك', 'البيانات لا تخرج لأي جهة خارجية، ومشفّرة بمعيار AES-256'],
  ['👁️', 'بعلم الطفل', 'لا تجسّس مخفي — الاستماع يظهر بشريط أحمر وبموافقة'],
  ['🙋', 'القرار بشري دائماً', 'أمان ينبّه فقط، وولي الأمر يقرر — موثّق في سجل القرارات'],
  ['🔐', 'لا يكسر التشفير', 'لا يقرأ واتساب وسناب — ونعلن هذا الحد بشفافية'],
];
priv.forEach((c, i) => {
  const col = i % 2, row = Math.floor(i / 2);
  const x = col === 0 ? 6.95 : 0.6, y = 2.1 + row * 2.3;
  s.addShape('roundRect', { x, y, w: 5.78, h: 2.0, rectRadius: 0.12, fill: { color: '155E59' }, line: { type: 'none' } });
  iconDot(s, c[0], x + 4.85, y + 0.32, 0.78, TEAL_D);
  tx(s, c[1], { x: x + 0.3, y: y + 0.32, w: 4.3, h: 0.55, fontSize: 19, bold: true, color: WHITE });
  tx(s, c[2], { x: x + 0.3, y: y + 0.95, w: 5.1, h: 0.9, fontSize: 14, color: 'A7F3D0' });
});

// ───────────────────────── 10. WHY DIFFERENT ─────────────────────────
s = mkSlide(); bg(s, WHITE);
header(s, 'لماذا أمان', 'الفرق عن الحلول الأخرى');
// comparison: two columns
const colX = { others: 0.6, aman: 6.95 };
card(s, colX.others, 1.95, 5.78, 4.4, 'F8FAFC');
card(s, colX.aman, 1.95, 5.78, 4.4, LIGHT);
tx(s, 'برامج الرقابة التقليدية', { x: colX.others + 0.3, y: 2.2, w: 5.2, h: 0.5, fontSize: 18, bold: true, color: SLATE });
tx(s, 'أمان', { x: colX.aman + 0.3, y: 2.2, w: 5.2, h: 0.5, fontSize: 18, bold: true, color: TEAL });
const othersL = ['تثبيت على كل جهاز على حدة', 'مراقبة جهاز واحد فقط', 'بلا تحليل ذكي للمحتوى', 'بيانات ترفع لسحابة الشركة', 'لا يوجد تقرير رسمي للجهات'];
const amanL = ['يحمي الشبكة كلها دفعة واحدة', 'كل أجهزة البيت معاً', 'تحليل بالذكاء الاصطناعي وتصنيف', 'كل البيانات محلية ومشفّرة', 'تقرير حادثة رسمي جاهز'];
othersL.forEach((t0, i) => { const y = 2.95 + i * 0.66; s.addText('✕', { x: colX.others + 4.95, y, w: 0.4, h: 0.4, fontSize: 14, bold: true, color: RED, align: 'center', isTextBox: true }); tx(s, t0, { x: colX.others + 0.3, y, w: 4.6, h: 0.5, fontSize: 13, color: SLATE }); });
amanL.forEach((t0, i) => { const y = 2.95 + i * 0.66; s.addText('✓', { x: colX.aman + 4.95, y, w: 0.4, h: 0.4, fontSize: 14, bold: true, color: TEAL, align: 'center', isTextBox: true }); tx(s, t0, { x: colX.aman + 0.3, y, w: 4.6, h: 0.5, fontSize: 13, bold: true, color: TEAL_D }); });

// ───────────────────────── 11. SCALE ─────────────────────────
s = mkSlide(); bg(s, WHITE);
header(s, 'الرؤية', 'من منزل إلى وطن');
const scale = [['🏠', 'منزل', 'حماية عائلة واحدة'], ['🏘️', 'حيّ', 'إحصائيات مجمّعة بلا هوية'], ['🏫', 'مدرسة', 'حماية شبكات التعليم'], ['🇦🇪', 'وطني', 'منظومة حماية شاملة']];
scale.forEach((c, i) => {
  const x = 9.3 - i * 3.0;
  s.addShape('roundRect', { x, y: 2.6, w: 2.7, h: 2.5, rectRadius: 0.12, fill: { color: i === 3 ? TEAL : LIGHT }, line: { color: LINE, width: 1 } });
  s.addText(c[0], { x: x + 0.6, y: 2.85, w: 1.5, h: 1.0, fontSize: 44, align: 'center', valign: 'middle', isTextBox: true });
  tx(s, c[1], { x: x + 0.1, y: 3.95, w: 2.5, h: 0.5, fontSize: 20, bold: true, color: i === 3 ? WHITE : TEAL_D, align: 'center' });
  tx(s, c[2], { x: x + 0.1, y: 4.5, w: 2.5, h: 0.5, fontSize: 11.5, color: i === 3 ? MINT : SLATE, align: 'center' });
  if (i < 3) s.addText('←', { x: x + 2.68, y: 3.4, w: 0.35, h: 0.6, fontSize: 24, bold: true, color: TEAL, align: 'center', isTextBox: true });
});
tx(s, 'نموذج إماراتي مبتكر قابل للتوسّع، يبدأ من البيت وينمو مع الشراكات', { x: 0.6, y: 5.7, w: 12.1, h: 0.5, fontSize: 15, italic: true, color: TEAL, align: 'center' });

// ───────────────────────── 12. CLOSING ─────────────────────────
s = mkSlide(); bg(s, TEAL_D);
s.addShape('ellipse', { x: -2.0, y: 4.2, w: 6.0, h: 6.0, fill: { color: TEAL }, line: { type: 'none' } });
s.addText('🛡️', { x: 5.96, y: 1.2, w: 1.4, h: 1.4, fontSize: 52, align: 'center', valign: 'middle', isTextBox: true });
tx(s, 'أمان', { x: 0.6, y: 2.7, w: 12.1, h: 1.0, fontSize: 48, bold: true, color: WHITE, align: 'center' });
tx(s, 'بيئة رقمية آمنة للأجيال القادمة', { x: 0.6, y: 3.8, w: 12.1, h: 0.7, fontSize: 22, color: MINT, align: 'center' });
tx(s, 'حماية استباقية · خصوصية تامة · قرار بشري · نموذج وطني', { x: 0.6, y: 4.7, w: 12.1, h: 0.5, fontSize: 15, color: 'A7F3D0', align: 'center' });

p.writeFile({ fileName: '/home/user/alsalami/aman-ai/docs/أمان-كيف-يعمل.pptx' }).then((f) => console.log('WROTE', f));
