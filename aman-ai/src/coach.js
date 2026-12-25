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

module.exports = { coachFor };
