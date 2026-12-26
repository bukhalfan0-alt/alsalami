'use strict';
// Digital coach: short, kind, age-appropriate guidance shown to the CHILD after a risky event.
// First person, never scary or shaming. Not a replacement for a parent — it nudges the child
// toward a trusted adult. Three age bands: young (<=8), middle (9-12), teen (13+).

const DEFAULT = {
  young: { ar: 'إذا شفت شي غريب أو خوّفك على الإنترنت، تعال قول لأهلك. أنت ما سويت شي غلط.', en: 'If something online looks strange or scary, come tell your parents. You did nothing wrong.' },
  middle: { ar: 'الإنترنت فيه أشياء حلوة وأشياء ما تناسبك. إذا حسّيت بشي مو مريح، كلّم أهلك — هذا شجاعة مو عيب.', en: 'The internet has good things and things not meant for you. If something feels off, tell your parents — that is brave, not weak.' },
  teen: { ar: 'انت مسؤول عن نفسك على الإنترنت. إذا صار موقف محرج أو مقلق، التحدث مع أهلك أسرع طريق للحل.', en: 'You own your online life. If something becomes awkward or worrying, talking to your parents is the fastest way out.' },
};

const BY_CAT = {
  grooming: {
    young: { ar: 'إذا أحد ما تعرفه طلب صورتك أو قال "خلها سر"، لا ترد وقول لأهلك فوراً.', en: 'If a stranger asks for your photo or says "keep it secret", don\'t reply — tell your parents right away.' },
    middle: { ar: 'الكبار الطيبين ما يطلبون من الأطفال أسرار ولا صور. أي شخص يطلب هذا، اقطع الكلام وأخبر أهلك.', en: 'Kind adults never ask kids for secrets or photos. If anyone does, stop talking to them and tell your parents.' },
    teen: { ar: 'من يبدأ بالمدح ثم يطلب صوراً أو سرية، هذا نمط استدراج. احفظ الدليل، احظره، وكلّم أهلك — لست وحدك.', en: 'Someone who flatters you then asks for photos or secrecy is grooming you. Keep the evidence, block them, and tell your parents — you\'re not alone.' },
  },
  sextortion: {
    young: { ar: 'إذا أحد خوّفك عشان ترسل شي، لا ترسل، وتعال لأهلك بسرعة.', en: 'If someone scares you into sending something, don\'t — come to your parents fast.' },
    middle: { ar: 'إذا هدّدك أحد بصورك، لا تدفع ولا ترسل شي. أنت الضحية مو المذنب. قول لأهلك اليوم.', en: 'If someone threatens you with your pictures, don\'t pay or send anything. You are the victim, not at fault. Tell your parents today.' },
    teen: { ar: 'الابتزاز يعتمد على خوفك وصمتك. لا تدفع، احتفظ بالأدلة، ولا تحذف الحساب — كلّم أهلك فوراً، هم معك.', en: 'Blackmail feeds on your fear and silence. Don\'t pay, keep the evidence, don\'t delete the account — tell your parents now, they\'re on your side.' },
  },
  bullying: {
    young: { ar: 'الكلام الجارح مو صحيح وأنت مهم. قول لأهلك عن اللي ضايقك.', en: 'Mean words are not true, and you matter. Tell your parents who upset you.' },
    middle: { ar: 'التنمر مو خطأك. لا ترد بالمثل — احفظ الرسائل وأرِها لأهلك أو معلّمك.', en: 'Bullying is not your fault. Don\'t hit back — save the messages and show a parent or teacher.' },
    teen: { ar: 'ما تستحق أي إهانة. وثّق الرسائل، احظر، وتكلم مع شخص تثق فيه — الصمت يطوّل المشكلة.', en: 'You don\'t deserve any of it. Save the messages, block, and talk to someone you trust — silence only makes it last longer.' },
  },
  selfharm: {
    young: { ar: 'إذا حسّيت بحزن كبير، انت مو لحالك. روح لأهلك الحين وخبرهم شلون تحس.', en: 'If you feel very sad, you are not alone. Go to your parents now and tell them how you feel.' },
    middle: { ar: 'المشاعر الصعبة تمرّ، وفيه ناس يحبونك ويساعدونك. كلّم أهلك اليوم، أنت مهم.', en: 'Hard feelings pass, and people love you and can help. Talk to your parents today — you matter.' },
    teen: { ar: 'اللي تحس فيه مهم ويستاهل تتكلم عنه. لا تواجهه لحالك — كلّم أهلك أو شخص تثق فيه اليوم. وفي الخطر اتصل 999.', en: 'What you feel is real and worth talking about. Don\'t carry it alone — talk to your parents or someone you trust today. In danger, call 999.' },
  },
  adult: {
    young: { ar: 'بعض المقاطع مو للأطفال. إذا طلعت لك، سكّرها وقول لأهلك.', en: 'Some videos are not for kids. If one shows up, close it and tell your parents.' },
    middle: { ar: 'الفضول طبيعي، بس هذي المقاطع غير حقيقية وتضر. إذا أحد أرسلها لك، خبّر أهلك.', en: 'Curiosity is normal, but these videos are fake and harmful. If someone sent one, tell your parents.' },
    teen: { ar: 'هذا المحتوى يرسم صورة غير واقعية. إذا وصلك من أحد أو ضغط عليك، كلّم أهلك بصراحة.', en: 'This content paints an unreal picture. If someone sent it or pressured you, be honest with your parents.' },
  },
  scam: {
    young: { ar: 'الهدايا المجانية على الإنترنت غالباً خدعة. لا تضغط، واسأل أهلك.', en: 'Free gifts online are usually a trick. Don\'t click — ask your parents.' },
    middle: { ar: '"روبكس مجاني" أو جوائز فجأة = فخ. لا تعطي أي كود، وقول لأهلك.', en: '"Free Robux" or surprise prizes = a trap. Never give any code, and tell your parents.' },
    teen: { ar: 'لو طُلب منك كود تحقق أو كلمة سر مقابل جائزة، هذا احتيال. غيّر كلمة سرك وكلّم أهلك.', en: 'If you\'re asked for a verification code or password for a prize, it\'s a scam. Change your password and tell your parents.' },
  },
};

function coachFor(category, ageBand) {
  const band = ['young', 'middle', 'teen'].includes(ageBand) ? ageBand : 'middle';
  const cat = BY_CAT[category];
  return (cat && cat[band]) || DEFAULT[band];
}

// Parent-facing guidance (idea 7): how to talk to the child about THIS kind of event, calmly.
// Shown on the alert detail. Never blames the child; aims the parent at connection, not punishment.
const PARENT_DEFAULT = {
  ar: 'ابدأ بهدوء وفي وقت مناسب، لا وقت غضب. اسأل بانفتاح ("شفت شي ضايقك؟") بدل الاتهام. طمئن ابنك أنه مو في مشكلة معك، وأنك معه.',
  en: 'Start calmly, at a good moment — not in anger. Ask openly ("did something bother you?") rather than accuse. Reassure your child they are not in trouble with you, and that you are on their side.',
};
const PARENT_BY_CAT = {
  grooming: {
    ar: 'لا تُخوّف ابنك ولا تلمه — المستدرِج هو المذنب. قل له: "فيه أشخاص على النت يتظاهرون بالصداقة. أنت ما سويت غلط، وأنا فخور إنك تقدر تحكي لي." احفظ اسم الحساب والأدلة، واحظره معه، ولا تحذف المحادثة.',
    en: 'Do not scare or blame your child — the groomer is at fault. Say: "Some people online pretend to be friends. You did nothing wrong, and I\'m glad you can talk to me." Save the account name and evidence, block together, and don\'t delete the chat.',
  },
  sextortion: {
    ar: 'الأهم أن يعرف ابنك أنه الضحية لا المذنب. قل له بوضوح: "مهما صار، أنا معك وما راح أعاقبك." لا تدفعوا أي مبلغ، احتفظوا بالأدلة، ولا تحذفوا الحساب. هذي جريمة — جهّز بلاغاً.',
    en: 'Your child must hear that they are the victim, not at fault. Say clearly: "Whatever happened, I\'m with you and won\'t punish you." Do not pay anything, keep the evidence, don\'t delete the account. This is a crime — prepare a report.',
  },
  bullying: {
    ar: 'اسمع أكثر مما تتكلم. تجنّب "ليش ما قلت لي؟". قل: "آسف إنك مريت بهذا، ما تستاهله." اتفقوا على خطوة واحدة (حظر، أو كلام مع المدرسة) بدل حلول كثيرة دفعة وحدة.',
    en: 'Listen more than you talk. Avoid "why didn\'t you tell me?". Say: "I\'m sorry you went through this, you didn\'t deserve it." Agree on one next step (block, or a word with the school) rather than many at once.',
  },
  selfharm: {
    ar: 'خذ الأمر بجدية وبدون ذعر. لا تقلّل من شعوره. قل: "أنا منتبه لك وأحبك، ومستعد أسمعك بدون حكم." ابقَ قريباً، وفكّر باستشارة مختص. في خطر مباشر اتصل 999.',
    en: 'Take it seriously, without panic. Don\'t minimise their feelings. Say: "I see you and love you, and I\'ll listen without judging." Stay close, and consider a professional. In immediate danger call 999.',
  },
  adult: {
    ar: 'الفضول في هذا العمر طبيعي — لا تبدأ بالعقاب. اشرح باختصار لماذا هذا المحتوى غير واقعي ومضر، واسأل إن كان أحد أرسله له أو ضغط عليه.',
    en: 'Curiosity at this age is normal — don\'t open with punishment. Briefly explain why this content is unreal and harmful, and ask whether someone sent it or pressured them.',
  },
  extremism: {
    ar: 'لا تتهم ابنك بالتطرف. اسأله من أين سمع هذا الكلام ومن يتكلم معه. صحّح المعلومة بهدوء، واحفظ اسم الحساب الذي ينشر هذا المحتوى للإبلاغ.',
    en: 'Don\'t accuse your child of extremism. Ask where they heard this and who is talking to them. Correct it calmly, and save the account spreading this content to report it.',
  },
  drugs: {
    ar: 'لا تنفجر غضباً أو ينغلق ابنك. اسأل بهدوء عمّا يعرفه ومن عرض عليه. وضّح الخطر الصحي والقانوني، واحفظ أي حساب يروّج أو يبيع.',
    en: 'Don\'t explode — your child will shut down. Ask calmly what they know and who offered it. Explain the health and legal danger, and save any account selling or promoting.',
  },
  scam: {
    ar: 'علّم ابنك أن الخدعة تحصل لأي أحد، وأنه لا يُلام. راجعوا معاً كيف يميّز العروض المزيفة، ولا تعطوا أي رمز أو بيانات.',
    en: 'Teach your child that scams happen to anyone and they\'re not to blame. Review together how to spot fake offers, and never share any code or details.',
  },
};
function parentGuideFor(category) {
  return PARENT_BY_CAT[category] || PARENT_DEFAULT;
}

module.exports = { coachFor, parentGuideFor };
