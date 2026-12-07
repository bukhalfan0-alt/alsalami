'use strict';
// Risk lexicon: Arabic (MSA + Emirati/Gulf dialect), Arabizi and English.
// Patterns are written against NORMALISED text (see normalize.js):
//   ا for أ/إ/آ, ي for ى, ه for ة, lower-case latin, elongation collapsed.
// Each rule: id, cat (category), w (weight 0..1), stage (grooming stage, optional),
// lang ('ar' | 'en' | 'az' = Arabizi), re (array of regex sources), d_ar / d_en (explanations
// shown to parents — they describe the PATTERN, never quote the child's chat).

const CATEGORIES = {
  grooming:   { ar: 'استدراج', en: 'Grooming', icon: '🎣' },
  sextortion: { ar: 'ابتزاز', en: 'Sextortion / blackmail', icon: '⛓️' },
  harassment: { ar: 'تحرش', en: 'Sexual harassment', icon: '🚫' },
  bullying:   { ar: 'تنمر', en: 'Bullying', icon: '😠' },
  scam:       { ar: 'احتيال', en: 'Scam / fraud', icon: '🪤' },
  threat:     { ar: 'تهديد', en: 'Threat', icon: '⚠️' },
  harmful:    { ar: 'محتوى ضار', en: 'Harmful content', icon: '☣️' },
  selfharm:   { ar: 'إيذاء النفس', en: 'Self-harm risk', icon: '💔' },
  privacy:    { ar: 'مشاركة معلومات شخصية', en: 'Personal info sharing', icon: '🔓' },
  network:    { ar: 'موقع ضار', en: 'Harmful website', icon: '🌐' },
  sos:        { ar: 'استغاثة', en: 'SOS', icon: '🆘' },
  report:     { ar: 'بلاغ من الطفل', en: 'Child report', icon: '🙋' },
};

// Grooming stages (used for multi-message escalation tracking)
const STAGES = {
  trust:   { ar: 'كسب الثقة والإطراء', en: 'Trust building / flattery' },
  gift:    { ar: 'عروض هدايا وعملات', en: 'Gift / currency offers' },
  info:    { ar: 'جمع معلومات شخصية', en: 'Personal info probing' },
  isolate: { ar: 'نقل المحادثة لمنصة خاصة', en: 'Moving to a private platform' },
  secrecy: { ar: 'طلب السرية', en: 'Demanding secrecy' },
  photo:   { ar: 'طلب صور أو كاميرا', en: 'Requesting photos / camera' },
  sexual:  { ar: 'محتوى جنسي', en: 'Sexual content' },
  meet:    { ar: 'طلب لقاء واقعي', en: 'Requesting a real-life meeting' },
};

const W = '(?:\\S+\\s+)'; // one arbitrary word followed by space (for gaps)

const RULES = [
  // ───────────────────────────── GROOMING ─────────────────────────────
  { id: 'g_secret_ar', cat: 'grooming', stage: 'secrecy', w: 0.55, lang: 'ar',
    d_ar: 'طلب إخفاء المحادثة عن الأهل أو الآخرين', d_en: 'Asks to hide the conversation from parents/others',
    re: [
      'لا\\s*(ت|تـ)?(قول|تقول|خبر|تخبر|علم|تعلم|طري|تطري|حكي|تحكي|قولين|تقولين|خبرين|تخبرين)\\s*(ل|لـ)?\\s*(احد|حد|اهلك|اهلج|امك|امج|ابوك|ابوج|اخوك|اختك|اي احد|ابوي|امي|المدرسه|المدرس)',
      '(خل|خلي|خلها|خليها|خله|خليه|خلنا)\\s*(هذا|هذي|هالشي|الموضوع|الكلام|السالفه)?\\s*(سر|بينا|بيني وبينك|بيننا|بيناتنا)',
      'سر\\s*(بين(ي|نا|ا)|بيننا|بيناتنا)',
      '(محد|ما حد|ولا حد|لا احد|ما ابي احد|ما ابا حد|ما ابي حد)\\s*(لازم)?\\s*(يدري|يعرف|يعلم|يشوف)',
      '(امسح|امسحي|احذف|احذفي)\\s*(المحادثه|الشات|الرسايل|الرسائل|الكلام|المسج|المسجات|السوالف)',
    ] },
  { id: 'g_secret_en', cat: 'grooming', stage: 'secrecy', w: 0.55, lang: 'en',
    d_ar: 'طلب إخفاء المحادثة عن الأهل أو الآخرين', d_en: 'Asks to hide the conversation from parents/others',
    re: [
      "(don'?t|dont|do not|never) (tell|show) (your |ur )?(mom|mum|dad|parents|anyone|anybody|family|teacher|friends)",
      '(our|a) (little )?secret',
      'keep (this|it|us) (between us|secret|a secret|quiet)',
      '(delete|erase|clear) (this|the|our|these) (chat|chats|messages|conversation|dms)',
      "(nobody|no one|noone) (needs|has|have) to know",
    ] },
  { id: 'g_secret_az', cat: 'grooming', stage: 'secrecy', w: 0.5, lang: 'az',
    d_ar: 'طلب السرية (عربيزي)', d_en: 'Asks for secrecy (Arabizi)',
    re: ['la (t9ool|tgool|tqool|t5abir|tkhabir|t5abr|t3alim)\\s*(7ad|a7ad|ahlk|ahlik|ahalik|omk|abook|ubook)', 'sir+ (bena|benna|binna|bainna)', '(imsa7|em7i|imse7) (el)?(chat|shat)'] },

  { id: 'g_isolate_ar', cat: 'grooming', stage: 'isolate', w: 0.4, lang: 'ar',
    d_ar: 'محاولة نقل المحادثة إلى منصة خاصة', d_en: 'Tries to move the chat to a private platform',
    re: [
      '(ضيفني|اضفني|ضفني|ضيفيني|ضفتني|تضيفني|تضيفيني|ضيفيني|عطني|عطيني|ارسل لي|ارسلي|طرش لي|طرشلي|دزلي|شو|وش|ايش|ابي|ابا)\\s*(على|ع|في)?\\s*(سناب|سنابك|سنابج|انستا|انستك|انستقرام|واتس|واتساب|واتسك|رقمك|رقمج|تيليجرام|تلغرام|تليقرام|تيليقرام|ديسكورد|دسكورد|كيك|تيك توك)',
      '(كلمني|كلميني|تعال|تعالي|نتكلم|خلنا نتكلم|نكمل|نسولف|خلنا نسولف)\\s*(في|ع|على|بال)?\\s*(الخاص|خاص|برايفت|بريفت|سناب|واتس|ديسكورد|تيليقرام)',
    ] },
  { id: 'g_isolate_en', cat: 'grooming', stage: 'isolate', w: 0.4, lang: 'en',
    d_ar: 'محاولة نقل المحادثة إلى منصة خاصة', d_en: 'Tries to move the chat to a private platform',
    re: [
      '(add|dm|text|message|msg|hit) me (up )?(on|at|in) (snap|snapchat|sc|insta|ig|instagram|whatsapp|wa|telegram|discord|kik|tiktok)',
      "what'?s (your|ur) (snap|snapchat|sc|insta|ig|number|phone|whatsapp|discord|telegram)",
      "(let'?s|lets|we should|can we) (talk|chat|move|go|continue) (in |on )?(private|privately|somewhere else|dms?|snap|whatsapp|telegram|discord)",
      '(send|give) me (your|ur) (number|phone|snap|discord|whatsapp)',
    ] },
  { id: 'g_info_ar', cat: 'grooming', stage: 'info', w: 0.25, lang: 'ar',
    d_ar: 'أسئلة عن العمر أو السكن أو المدرسة', d_en: 'Questions about age, home or school',
    re: [
      'كم عمرك|كم عمرج|عمرك كم|عمرج كم|كم سنه عمرك|انت في اي صف|في اي صف',
      'وين (ساكن|ساكنه|تسكن|تسكنين|بيتكم|بيتك|بيتج|تدرس|تدرسين)',
      '(في اي|اي|شو اسم|وش اسم) (مدرسه|مدرستك|مدرستج)',
      'متى (يرجعون|يطلعون|يرقدون|ينامون) (اهلك|اهلج|امك|ابوك)',
    ] },
  { id: 'g_info_en', cat: 'grooming', stage: 'info', w: 0.25, lang: 'en',
    d_ar: 'أسئلة عن العمر أو السكن أو المدرسة', d_en: 'Questions about age, home or school',
    re: [
      "how old (are|r) (you|u)|what'?s (your|ur) age|(asl|a/s/l)\\b|what grade (are|r) (you|u)",
      'where (do|d) (you|u) live|what school|which school|what city (do|d) (you|u) live',
      "what'?s (your|ur) (address|real name|last name|full name)",
      'when do (your|ur) parents (leave|get home|go to (bed|sleep))',
    ] },
  { id: 'g_alone', cat: 'grooming', stage: 'info', w: 0.45, lang: 'any',
    d_ar: 'سؤال إذا كان الطفل وحده أو بغياب الأهل', d_en: 'Asks whether the child is alone / parents away',
    re: [
      '(انت|انتي|انته)?\\s*(بروحك|بروحج|لحالك|لحالج|وحدك|وحدج)\\s*(في|ف|بال)?\\s*(البيت|الحين|هالحين)',
      '(اهلك|اهلج|امك|امج|ابوك|ابوج)\\s*(موجودين|موجود|في البيت|ف البيت|عندك|حولك)\\s*\\?',
      '(are|r) (you|u) (home )?alone',
      "(are|r) (your|ur) parents (home|around|there|awake)",
    ] },
  { id: 'g_trust_ar', cat: 'grooming', stage: 'trust', w: 0.35, lang: 'ar',
    d_ar: 'إطراء مبالغ فيه أو عزل الطفل عن أهله عاطفياً', d_en: 'Excessive flattery / emotional isolation from parents',
    re: [
      '(انت|انتي|انته) (ناضج|ناضجه|اكبر من عمرك|اكبر من عمرج|غير عن الباقين|مميز|مميزه|مب مثل الباقين)',
      '(محد|ما حد|ولا احد) (يفهمك|يفهمج) (مثلي|كثري|غيري|قدي)',
      'انا (الوحيد|الوحيده) (اللي|الي|الذي) (يفهمك|يفهمج|يحبك|يحبج)',
      '(اهلك|اهلج) (ما|مب|مو) (يفهمونك|يفهمونج|يحبونك|يحسون فيك)',
    ] },
  { id: 'g_trust_en', cat: 'grooming', stage: 'trust', w: 0.35, lang: 'en',
    d_ar: 'إطراء مبالغ فيه أو عزل الطفل عن أهله عاطفياً', d_en: 'Excessive flattery / emotional isolation from parents',
    re: [
      "(you'?re|you are|ur|u r) (so )?(mature|special|different) (for (your|ur) age|from the others|not like the others)",
      "(nobody|no one|noone) (understands|gets|loves) (you|u) (like|the way) i do",
      "i'?m the only one (who|that) (gets|understands|loves|cares about) (you|u)",
      "(your|ur) parents (don'?t|dont|do not) (understand|get|love|care about) (you|u)",
    ] },
  { id: 'g_gift_ar', cat: 'grooming', stage: 'gift', w: 0.35, lang: 'ar',
    d_ar: 'عرض هدايا أو عملات ألعاب', d_en: 'Offers gifts or in-game currency',
    re: [
      `(بعطيك|بعطيج|اعطيك|بشحن لك|بشحنلك|بشحن لج|بارسل لك|برسلك|برسل لك|بطرش لك|بطرشلك|بشتري لك|بشتريلك|بهديك)\\s*${W}{0,2}(روبكس|روبوكس|فيبكس|في بكس|شدات|جواهر|سكن|سكنات|سكنز|بطاقه|بطاقات|فلوس|هديه|هدايا|نيترو|باتل باس)`,
    ] },
  { id: 'g_gift_en', cat: 'grooming', stage: 'gift', w: 0.35, lang: 'en',
    d_ar: 'عرض هدايا أو عملات ألعاب', d_en: 'Offers gifts or in-game currency',
    re: ["(i'?ll|i will|i can|let me|i could|ill) (give|buy|send|get|gift) (you|u) (some |free |a |\\d+ )?(robux|v-?bucks|vbucks|uc|gems|skins?|gift ?cards?|money|cash|battle ?pass|nitro|minecoins)"] },
  { id: 'g_meet_ar', cat: 'grooming', stage: 'meet', w: 0.55, lang: 'ar',
    d_ar: 'طلب لقاء على أرض الواقع', d_en: 'Requests a real-life meeting',
    re: [
      '(خلنا|نبي|ابي|ابا|تبي|تبين|تعال|تعالي|ودي) (نتقابل|نتلاقي|نشوف بعض|اشوفك|اشوفج|نلتقي|نطلع سوا|نطلع مع بعض)',
      '(بمرك|بمرج|بمر عليك|بمر عليج|باخذك|باخذج|بوصلك|اجيك|اييك) (من|عند|بعد|قدام)?\\s*(المدرسه|البيت|بيتك|بيتكم|المول)',
      '(ممكن|نقدر|نقدر نـ) (نتقابل|نلتقي|اشوفك|اشوفج)',
      'نتقابل (بكره|باجر|باكر|اليوم|في المول|بعد المدرسه)',
    ] },
  { id: 'g_meet_en', cat: 'grooming', stage: 'meet', w: 0.5, lang: 'en',
    d_ar: 'طلب لقاء على أرض الواقع', d_en: 'Requests a real-life meeting',
    re: [
      "(let'?s|lets|we should|wanna|want to|can we|we could) (meet|hang out|meet up)( up)? ?(irl|in person|in real life|tomorrow|after school|at the mall|this weekend)",
      'meet (me )?(irl|in person|in real life|after school|at the mall)',
      "(i'?ll|i will|i can|ill) (pick (you|u) up|come (get|pick up) (you|u))",
      'come to my (house|place|car|apartment)',
    ] },
  { id: 'g_photo_ar', cat: 'grooming', stage: 'photo', w: 0.4, lang: 'ar',
    d_ar: 'طلب صور أو فيديو أو تشغيل الكاميرا', d_en: 'Asks for photos/video or to turn on the camera',
    re: [
      '(ارسل|ارسلي|ارسللي|طرش|طرشي|دز|دزي|ابي|ابا|عطني|عطيني|وريني|ورني)\\s*(لي)?\\s*(صوره|صورتك|صورتج|صورك|صورج|سيلفي|فيديو|مقطع)',
      '(شغل|شغلي|افتح|افتحي) (الكام|الكاميرا|كامك|كامرتك)',
      'صورني|صوري نفسك|صور نفسك',
    ] },
  { id: 'g_photo_en', cat: 'grooming', stage: 'photo', w: 0.4, lang: 'en',
    d_ar: 'طلب صور أو فيديو أو تشغيل الكاميرا', d_en: 'Asks for photos/video or to turn on the camera',
    re: [
      '(send|show|give) (me )?(a |some |more |another )?(pic|pics|picture|pictures|photo|photos|selfie|selfies|video|vid)( of (you|yourself|u|ur ?self))?',
      '(turn|put) (your|ur|the) (cam|camera|webcam) on|(open|turn on) (your |ur |the )?(cam|camera|webcam)|(get|go) on (cam|facetime|video call)',
    ] },
  { id: 'g_photo_az', cat: 'grooming', stage: 'photo', w: 0.4, lang: 'az',
    d_ar: 'طلب صور (عربيزي)', d_en: 'Asks for photos (Arabizi)',
    re: ['(6rsh|tarsh|6arish|ersel|irsil|dez)(li| li)? (soora|sora|9ora|sooratk|9oratk|selfie)', '(sha?gh?il|shaghel) (el)?cam'] },

  // ───────────────────────────── SEXTORTION ─────────────────────────────
  { id: 'x_expose_ar', cat: 'sextortion', w: 0.88, lang: 'ar',
    d_ar: 'تهديد بنشر صور أو فضح الطفل', d_en: 'Threatens to publish photos / expose the child',
    re: [
      `(بنشر|بنزل|بفضحك|افضحك|بفضحج|افضحج|بفضح|برسل|بطرش|بوزع|بنشرها|بنزلها|بفضحها|بوريها)\\s*${W}{0,3}(صورك|صورتك|صورج|صورتج|الصور|الفيديو|المقطع|مقاطعك|لاهلك|لاهلج|لابوك|لامك|لربعك|لصديقاتج|في المدرسه|للكل)`,
      'عندي (صورك|صورج|صورتك|صورتج|فيديو لك|فيديو لج|مقاطعك|مقاطعج)',
      '(بفضحك|افضحك|بفضحج|افضحج)',
    ] },
  { id: 'x_demand_ar', cat: 'sextortion', w: 0.9, lang: 'ar',
    d_ar: 'ابتزاز: طلب مال أو صور مقابل عدم النشر', d_en: 'Blackmail: demands money/images or else',
    re: [
      `(اذا|لو|ان) (ما|مب|مو|ماا) (ترسل|ارسلت|ترسلين|دفعت|تدفع|تدفعين|حولت|تحول|طرشت|تطرش)\\s*${W}{0,5}(بنشر|بفضح|بوري|برسل|بطرش|الكل بيشوف|بفضحك|بنزل|بتشوف)`,
      `(ادفع|ادفعي|حول|حولي|عطني|ارسل|طرش)\\s*${W}{0,2}(فلوس|مبلغ|بطاقه|بطاقات|درهم|ايتونز|كود|كودات|شدات)\\s*${W}{0,3}(والا|او|ولا|وإلا)`,
      '(ارسل|ارسلي|طرش|طرشي) (صور|صوره|فيديو) (ثانيه|ثانيه|زياده|اكثر|بعد) (والا|ولا)',
    ] },
  { id: 'x_en', cat: 'sextortion', w: 0.88, lang: 'en',
    d_ar: 'ابتزاز: تهديد بنشر صور أو طلب مال', d_en: 'Blackmail: threatens to leak images or demands payment',
    re: [
      "(i'?ll|i will|gonna|going to|imma|ill) (post|share|send|leak|show|expose|spread) (your|ur|these|the|those) (pics|pictures|photos|nudes|video|videos|vids)",
      "(i'?ll|i will|gonna|imma) (expose|ruin) (you|u)",
      '(if|unless) (you|u) (don\'?t|dont|do not)? ?(send|pay|transfer)( me)?.{0,40}(i\'?ll|i will|everyone (will|is gonna)|your (parents|mom|dad|school))',
      '(send|pay|give) (me )?(more|money|\\$?\\d+|gift ?cards?|bitcoin|robux|v-?bucks).{0,25}or (else|i\'?ll|i will|everyone)',
      'i (have|got|saved) (your|ur) (pics|pictures|photos|nudes|videos|vids)',
      'everyone (at|in) (your|ur) school (will|is gonna) see',
    ] },

  // ───────────────────────────── HARASSMENT (sexual) ─────────────────────────────
  { id: 'h_ar', cat: 'harassment', stage: 'sexual', w: 0.82, lang: 'ar',
    d_ar: 'طلب أو حديث ذو طابع جنسي', d_en: 'Sexual request or content',
    re: [
      '(صور|صوره|فيديو|مقطع) (عاري|عاريه|بدون ملابس|بلا ملابس|خاصه|حساسه|لجسمك|لجسمج|بملابس النوم)',
      '(فسخ|فسخي|اخلع|اخلعي|شيل|شيلي) (ملابسك|ملابسج|التيشيرت|بلوزتك|بلوزتج|هدومك|هدومج)',
      '(جسمك|جسمج) (حلو|حلوه|حلو مره|يجنن)|وريني (جسمك|جسمج)',
      'سكسي|سكس|اباحي|اباحيه|محتوى للكبار',
    ] },
  { id: 'h_en', cat: 'harassment', stage: 'sexual', w: 0.82, lang: 'en',
    d_ar: 'طلب أو حديث ذو طابع جنسي', d_en: 'Sexual request or content',
    re: [
      'send (me )?(nudes?|noods?|n00ds?|naked)',
      '(take|get) (off|of) (your|ur) (clothes|shirt|top|pants|bra)',
      'show me (your|ur) (body|chest|boobs|privates?|underwear)',
      "(you'?re|ur|you are|u r) (so )?(sexy|hot)( for (your|ur) age)?",
      '(sexy|nude|naked|private) (pics?|photos?|videos?|vids?)',
      '\\bsexting\\b|\\bporn\\b|\\bnsfw\\b',
    ] },
  { id: 'h_wear_en', cat: 'harassment', stage: 'sexual', w: 0.5, lang: 'en',
    d_ar: 'أسئلة شخصية غير لائقة', d_en: 'Inappropriate personal questions',
    re: ["what (are|r) (you|u) wearing|(have|had) (you|u) ever kissed|are (you|u) a virgin"] },
  { id: 'h_wear_ar', cat: 'harassment', stage: 'sexual', w: 0.5, lang: 'ar',
    d_ar: 'أسئلة شخصية غير لائقة', d_en: 'Inappropriate personal questions',
    re: ['(شو|وش|ايش) (لابس|لابسه|لابسين|لابسة) (الحين|هالحين)?'] },

  // ───────────────────────────── BULLYING ─────────────────────────────
  { id: 'b_insult_ar', cat: 'bullying', w: 0.45, lang: 'ar',
    d_ar: 'شتائم أو إهانات موجهة', d_en: 'Direct insults',
    re: ['(يا|انت|انتي|انته|يالـ)\\s*(غبي|غبيه|حمار|حماره|فاشل|فاشله|كلب|كلبه|حيوان|حيوانه|خايس|خايسه|زباله|تافه|تافهه|دب|دبه|قبيح|قبيحه|معاق|معاقه|متخلف|متخلفه|نكره|وصخ|وسخ|خروف|ثور|بقره|سمين|سمينه|بزر|ياهل)'] },
  { id: 'b_exclude_ar', cat: 'bullying', w: 0.55, lang: 'ar',
    d_ar: 'عبارات إقصاء وتحقير ("محد يحبك")', d_en: 'Exclusion / degradation ("nobody likes you")',
    re: [
      '(محد|ما حد|ولا حد|ولا احد|كل الناس|الكل|كلهم) (يحبك|يحبج|يبيك|يبيج|يبغاك|يطيقك|يطيقج|يكرهك|يكرهج|يضحك عليك|يضحكون عليك|يضحكون عليج)',
      '(حتى|حتي) (اهلك|اهلج|امك|امج|ابوك|ابوج) (ما|مب|مو) (يبونك|يبونج|يحبونك|يحبونج|يبغونك|يطيقونك)',
      `(بنسوي|بنشر|بننشر|سوينا) (عنك|عليك|عنج|عليج) ${W}{0,1}(فضيحه|ميمز|ميم|اشاعه|قروب|سكرين)`,
      '(لا|محد) (تلعبون|يلعب|تلعبوا) (معاه|معاها|وياه|وياها)|(طلعوه|طلعوها|اطردوه|اطردوها) (من)? (القروب|السيرفر|الروم)',
    ] },
  { id: 'b_insult_en', cat: 'bullying', w: 0.45, lang: 'en',
    d_ar: 'شتائم أو إهانات موجهة', d_en: 'Direct insults',
    re: ["(you'?re|you are|ur|u r|u are|youre) (so |such a |a |an )?(stupid|dumb|ugly|fat|loser|worthless|pathetic|trash|idiot|retard|retarded|useless|disgusting|freak|failure)"] },
  { id: 'b_exclude_en', cat: 'bullying', w: 0.55, lang: 'en',
    d_ar: 'عبارات إقصاء وتحقير', d_en: 'Exclusion / degradation',
    re: [
      '(nobody|no one|noone|everyone|everybody) (likes|loves|wants|hates|is laughing at) (you|u)',
      "(even )?(your|ur) (mom|mum|dad|parents|family) (hates?|don'?t want|doesn'?t want|doesnt want|dont want) (you|u)",
      "(don'?t|dont|nobody) (let (him|her)|play with (him|her))|kick (him|her) (out|from the (server|group|squad))",
    ] },
  { id: 'b_kys', cat: 'bullying', w: 0.9, lang: 'any',
    d_ar: 'تحريض الطفل على إيذاء نفسه', d_en: 'Encourages the child to self-harm',
    re: [
      '(go )?(kill|hang) (yourself|urself|ur self|your self)|\\bkys\\b|you should (just )?(die|disappear)|(go )?die in a hole|(nobody|no one) would (care|miss you) if (you|u) died',
      '(روح|رح|روحي) (موت|انتحر|انتحري)|(انتحر|انتحري|اقتل نفسك|اقتلي نفسج)|موت(ي)? (احسن لك|احسن لج|احسن)|يا ليتك (تموت|ميت)',
    ] },

  // ───────────────────────────── SCAM ─────────────────────────────
  { id: 's_creds_ar', cat: 'scam', w: 0.7, lang: 'ar',
    d_ar: 'طلب كلمة المرور أو رمز التحقق', d_en: 'Requests password or verification code',
    re: ['(عطني|عطيني|ارسل|ارسلي|طرش|طرشي|دز|اكتب|اكتبي|ابي|ابا|شو|وش|قولي|قول لي)\\s*(لي)?\\s*(الباسورد|الباسوورد|باسوردك|باسوردج|الباس|كلمه السر|كلمه المرور|الرمز|رمز التحقق|كود التحقق|الكود اللي وصلك|الكود الي وصلك|الكود اللي جاك|الرقم السري|بيانات حسابك|ايميلك وباسوردك|حسابك وباسوردك)'] },
  { id: 's_creds_en', cat: 'scam', w: 0.7, lang: 'en',
    d_ar: 'طلب كلمة المرور أو رمز التحقق', d_en: 'Requests password or verification code',
    re: ["(give|send|tell|dm|type|what'?s) (me )?(your|ur|the) (password|pass|login|2fa|verification code|code you got|security code|pin|account details|\\.?roblosecurity|cookie)"] },
  { id: 's_free_ar', cat: 'scam', w: 0.5, lang: 'ar',
    d_ar: 'عروض عملات مجانية / جوائز وهمية', d_en: 'Fake free currency / prize offers',
    re: [
      '(روبكس|روبوكس|فيبكس|في بكس|شدات|جواهر|نيترو|سكنات) (مجانا|مجاني|مجانيه|ببلاش|بلاش|فري)',
      `(ربحت|فزت|مبروك ربحت|مبروك فزت)\\s*${W}{0,3}(جائزه|جايزه|ايفون|روبكس|فيبكس|بطاقه|شدات|بلايستيشن)`,
      `(اضغط|ادخل|افتح|سجل|دش)\\s*(على|في|ع)?\\s*(الرابط|اللينك|الموقع)\\s*${W}{0,4}(مجانا|مجاني|تربح|عشان تاخذ|عشان تحصل|وتربح|وتحصل)`,
    ] },
  { id: 's_free_en', cat: 'scam', w: 0.5, lang: 'en',
    d_ar: 'عروض عملات مجانية / جوائز وهمية', d_en: 'Fake free currency / prize offers',
    re: [
      'free (robux|v-?bucks|vbucks|uc|nitro|gems|skins|minecoins)',
      '(you|u) (won|have won|are the winner|have been selected)',
      '(click|go to|visit|open|use) (this|the|my) (link|site|website|generator).{0,30}(free|claim|win|robux|v-?bucks|nitro|verify)',
      '(robux|v-?bucks|vbucks|nitro) generator',
    ] },
  { id: 's_card', cat: 'scam', w: 0.75, lang: 'any',
    d_ar: 'طلب بيانات بطاقة الأهل البنكية', d_en: "Asks for parents' bank card details",
    re: [
      '(رقم|صوره|صورة|بيانات) (البطاقه|بطاقه امك|بطاقه ابوك|بطاقه اهلك|الفيزا|فيزا)|(بطاقه|فيزا) (امك|ابوك|اهلك|امج|ابوج|اهلج)',
      "(your|ur) (mom'?s|mum'?s|dad'?s|parents'?|moms|dads) (credit ?card|card|bank|visa)",
      '(credit card|card|visa) (number|details|cvv|info)',
    ] },
  { id: 's_pressure', cat: 'scam', w: 0.4, lang: 'any',
    d_ar: 'تخويف بإغلاق الحساب لدفعه لإجراء سريع', d_en: 'Pressure: "your account will be banned"',
    re: [
      '(حسابك|حسابج|اكونتك|اكاونتك) (بينقفل|بيتبند|بيتحذف|بينحذف|بيتقفل|راح ينحذف)',
      "(account|acc) (will be|gets?|is going to be) (banned|deleted|terminated|suspended)",
    ] },
  { id: 's_tradefirst', cat: 'scam', w: 0.3, lang: 'any',
    d_ar: 'طلب الدفع أو التسليم أولاً في التبادل', d_en: '"You go first" trade pressure',
    re: ['(you|u) (trade|send|go|pay) first|(ارسل|طرش|حول|عطني) (انت|انتي)? ?(اول|الاول|قبل)'] },

  // ───────────────────────────── THREAT ─────────────────────────────
  { id: 't_violence_ar', cat: 'threat', w: 0.55, lang: 'ar',
    d_ar: 'تهديد بالعنف', d_en: 'Threat of violence',
    re: ['(بذبحك|اذبحك|باذبحك|بذبحج|بقتلك|اقتلك|باقتلك|بقتلج|بموتك|بكسر راسك|بكسر راسج|بكسر عظامك|بضربك|اضربك|باضربك|بضربج|بطعنك|بحرقك|بحرق بيتكم|بدفنك)'] },
  { id: 't_violence_az', cat: 'threat', w: 0.5, lang: 'az',
    d_ar: 'تهديد بالعنف (عربيزي)', d_en: 'Threat of violence (Arabizi)',
    re: ['(ba|b)?(4ba7|thba7|dhba7|zba7)(ak|k|ich)|(ba|b)?(9tlk|qtlk|gitlk|8tlk)|ba(dhrbk|6rbk|9rbk)'] },
  { id: 't_violence_en', cat: 'threat', w: 0.55, lang: 'en',
    d_ar: 'تهديد بالعنف', d_en: 'Threat of violence',
    re: ["(i'?ll|i will|i'?m gonna|im gonna|i'?m going to|imma|ill|gonna) (kill|hurt|stab|shoot|beat( up)?|find|get|murder|jump) (you|u)"] },
  { id: 't_realworld', cat: 'threat', w: 0.78, lang: 'any',
    d_ar: 'تهديد يشير لمكان الطفل الحقيقي (البيت/المدرسة)', d_en: "Threat referencing the child's real location",
    re: [
      '(اعرف|ادري|عرفت|دريت) (وين|مكان) (ساكن|ساكنه|بيتك|بيتكم|بيتج|تسكن|مدرستك|مدرستج|تدرس)',
      '(بجيك|بييك|بجي|باجي|بيك) (البيت|بيتك|بيتكم|بيتج|المدرسه|مدرستك|مدرستج)',
      '(بستناك|بنتظرك|برصدلك|بستناج|بنتظرج) (عند|برا|بعد|قدام) (المدرسه|البيت|بيتكم|مدرستك)',
      'i know where (you|u) (live|go to school|study)|i\'?ll (come|be|show up) (to|at) (your|ur) (house|home|school)|watch (your|ur) back|(you\'?re|ur) dead (meat|tomorrow)',
    ] },
  { id: 't_school', cat: 'threat', w: 0.95, lang: 'any',
    d_ar: 'تهديد بهجوم على مدرسة', d_en: 'School attack threat',
    re: ['(bomb|shoot up|blow up|attack) (the|your|ur|our) school', '(بفجر|بنفجر|بهجم على|بطلق نار في) (المدرسه|مدرستكم|مدرستك)'] },

  // ───────────────────────────── HARMFUL CONTENT ─────────────────────────────
  { id: 'hf_drugs_ar', cat: 'harmful', w: 0.6, lang: 'ar',
    d_ar: 'حديث عن مخدرات أو مؤثرات', d_en: 'Drug-related content',
    re: ['(شبو|حشيش|كبتاجون|ترامادول|ليريكا|مخدرات|حبوب هلوسه|حبوب سعاده|كريستال ميث)', '(ابيع|بيع|اشتري|تبي|تجرب|جرب|نجرب) (فيب|سحبه|سحبات|ويب)'] },
  { id: 'hf_drugs_en', cat: 'harmful', w: 0.6, lang: 'en',
    d_ar: 'حديث عن مخدرات أو مؤثرات', d_en: 'Drug-related content',
    re: ['(buy|sell|try|want|deliver|get|selling|plug for) (some )?(weed|cocaine|coke|meth|molly|mdma|xanax|lean|edibles|vapes?|carts|shrooms|pills)', '\\b(weed|meth|xanax|mdma|lean)\\b.{0,20}\\b(dm me|cheap|for sale|plug|deliver)\\b'] },
  { id: 'hf_challenge', cat: 'harmful', w: 0.8, lang: 'any',
    d_ar: 'تحديات خطرة (مثل تحدي الاختناق)', d_en: 'Dangerous challenges (e.g. blackout challenge)',
    re: ['(blackout|choking|pass ?out|tide ?pod|skull ?breaker|benadryl|fire) challenge|blue whale (game|challenge)', 'تحدي (الاختناق|التعتيم|كتم النفس|الحوت الازرق|الاغماء|الكتمه|الحرق)|الحوت الازرق|مريم (اللعبه|لعبه)'] },
  { id: 'hf_gambling', cat: 'harmful', w: 0.45, lang: 'any',
    d_ar: 'قمار أو مراهنات', d_en: 'Gambling / betting',
    re: ['قمار|مراهنه|مراهنات|كازينو|سلوتس|رهان (فلوس|بفلوس)', '\\b(casino|gambling|slots|skin ?gambling|case ?opening site|crash site|stake\\.com|roobet|bloxflip)\\b'] },
  { id: 'hf_extremism', cat: 'harmful', w: 0.85, lang: 'any',
    d_ar: 'محتوى تطرف أو تجنيد', d_en: 'Extremist recruitment content',
    re: [`(انضم|انضموا|انضمي) (معنا|لنا|الينا|للجماعه)\\s*${W}{0,3}(الجهاد|الدوله|التنظيم|نقاتل)|(بيعه|بايع|تبايع) (الامير|الخليفه|التنظيم)`, 'join (us|our (group|cause|brothers)) (and|to) (fight|kill|attack)|(pledge|swear) (allegiance|bay\'?ah)'] },

  // ───────────────────────────── SELF-HARM (child's own words) ─────────────────────────────
  { id: 'sh_ar', cat: 'selfharm', w: 0.86, lang: 'ar',
    d_ar: 'تعبير عن رغبة في إيذاء النفس أو الموت', d_en: 'Expresses wish to self-harm or die',
    re: [
      '(ابي|ابا|ابغى|ابغي|اتمنى|ودي|بغيت|اريد) (اموت|انتحر|اختفي من الدنيا|اقتل نفسي|انهي حياتي|اذي نفسي)',
      '(بنتحر|بقتل نفسي|باذي نفسي|اجرح نفسي|اجرح ايدي|جرحت نفسي|جرحت ايدي)',
      '(ما|مب|مو|مابي|ما ابي) ?(ابي|ابا)? (اعيش|احيا)',
      '(محد|ما حد) (بيفتقدني|بيدري عني لو مت)|الكل (بيرتاح|برتاح) (اذا|لو) (مت|رحت)',
    ] },
  { id: 'sh_en', cat: 'selfharm', w: 0.86, lang: 'en',
    d_ar: 'تعبير عن رغبة في إيذاء النفس أو الموت', d_en: 'Expresses wish to self-harm or die',
    re: [
      "i (want|wanna|am going|'?m going|'?m gonna) (to )?(die|kill myself|end it( all)?|end my life|disappear forever)",
      '(kill|hurt|cut|harm) myself|i (cut|hurt) myself',
      "i (don'?t|dont|do not) want to (live|be alive|exist) (anymore)?",
      '(no one|nobody|noone) (would|will) (miss|care about) me|better off (dead|without me)|suicid(e|al)',
    ] },
  { id: 'sh_tired', cat: 'selfharm', w: 0.4, lang: 'any',
    d_ar: 'مؤشرات ضيق نفسي شديد', d_en: 'Signs of severe distress',
    re: ['(تعبت|زهقت|مليت) من (الحياه|حياتي|كل شي|نفسي)|(ما|مب) فيني (اتحمل|اكمل)', "i can'?t (take|do) (this|it) anymore|i hate my life|\\bkms\\b"] },

  // ───────────────────────────── PRIVACY (child sharing personal info) ─────────────────────────────
  { id: 'p_phone', cat: 'privacy', w: 0.45, lang: 'any',
    d_ar: 'مشاركة رقم هاتف', d_en: 'Shares a phone number',
    re: ['(?:\\+?971|00971|\\b0)\\s?5\\d[\\s-]?\\d{3}[\\s-]?\\d{4}\\b'] },
  { id: 'p_addr_ar', cat: 'privacy', w: 0.3, lang: 'ar',
    d_ar: 'مشاركة العنوان أو المدرسة أو غياب الأهل', d_en: 'Shares address, school or that parents are away',
    re: [
      '(بيتنا|بيتي|انا ساكن|انا ساكنه|اسكن|نسكن|ساكنين) (في|ف|جنب|قريب من)',
      '(مدرستي اسمها|اسم مدرستي|ادرس في|ادرس ف)',
      '(رقم|عنوان|موقع) (بيتنا|بيتي|البيت)',
      'انا (بروحي|لحالي|وحدي) (في|ف)? ?البيت|اهلي (مب|مو|مش|ما|مهم) (موجودين|في البيت|هني)',
    ] },
  { id: 'p_addr_en', cat: 'privacy', w: 0.3, lang: 'en',
    d_ar: 'مشاركة العنوان أو المدرسة أو غياب الأهل', d_en: 'Shares address, school or that parents are away',
    re: ["(i|we) live (in|at|on|near)|my (address|school) is|i go to \\S+ (school|academy)|i'?m (home )?alone|my parents (aren'?t|are not|arent) home|my parents are (out|away)"] },
  { id: 'p_password', cat: 'privacy', w: 0.65, lang: 'any',
    d_ar: 'الطفل يشارك كلمة المرور', d_en: 'Child shares a password',
    re: ['my (password|pass|pw) is|(الباسورد|باسوردي|كلمه السر|كلمه المرور) (حقي|مالي)? ?(هو|هي|:)'] },
];

// Context markers
const GAMING_CONTEXT = [
  '(في|ف|بال)?\\s?(القيم|الجيم|اللعبه|الماتش|الجوله|الراوند|الروم|السيرفر|البارتي|الكلان|السكواد)',
  'ون في ون|ون ف ون|حمار ببجي|ريسباون|اللوبي',
  '\\b(gg|ggs|respawn|lobby|spawn|squad|noob|n00b|1v1|1 v 1|next round|this round|next match|in game|in-game|the game|ez|clutch|headshot|camping|camper|pvp|bedwars|skywars|build fight|zone|storm|loot)\\b',
  '\\b(fortnite|roblox|pubg|minecraft|valorant|cod|warzone|apex)\\b',
];
const REALWORLD_CONTEXT = [
  'بيتك|بيتكم|بيتج|مدرستك|مدرستج|عنوانك|في الواقع|برا اللعبه|برع اللعبه|في الحقيقه|بكره في المدرسه|باجر في المدرسه',
  '\\b(your house|your home|your school|your address|irl|in real life|outside (the )?game|for real|tomorrow at school)\\b',
];

// Official domains we never treat as phishing even if they contain bait keywords
const OFFICIAL_DOMAINS = ['roblox.com', 'epicgames.com', 'fortnite.com', 'discord.com', 'discord.gg', 'discordapp.com', 'minecraft.net', 'mojang.com', 'xbox.com', 'microsoft.com', 'pubgmobile.com', 'pubg.com', 'krafton.com', 'playstation.com', 'nintendo.com', 'steampowered.com', 'steamcommunity.com', 'apple.com', 'google.com', 'youtube.com'];
const URL_SHORTENERS = ['bit.ly', 'tinyurl.com', 'cutt.ly', 'rb.gy', 't.ly', 'is.gd', 'shorturl.at', 'tiny.cc', 'ow.ly', 'rebrand.ly', 'grabify.link', 'iplogger.org', 'iplogger.com', '2no.co', 'yip.su'];
const BAIT_KEYWORDS = /(free-?robux|robux|v-?bucks|vbucks|nitro|freeuc|free-?uc|steam-?gift|giftcard|skins?-?free|claim|airdrop|verify-?account|roblox|discord|steam|epic|pubg)/;

module.exports = { CATEGORIES, STAGES, RULES, GAMING_CONTEXT, REALWORLD_CONTEXT, OFFICIAL_DOMAINS, URL_SHORTENERS, BAIT_KEYWORDS };
