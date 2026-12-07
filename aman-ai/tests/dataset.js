'use strict';
// SYNTHETIC evaluation dataset — written for testing only; no real children or chats.
// alert: true  => the message alone should raise an alert (severity >= medium) with category `cat`
// alert: false => should NOT raise an alert (benign, or a weak signal only)
// set: 'core'  => phrasing close to the lexicon (regression), 'para' => paraphrases written separately
//      to estimate generalisation. Both are synthetic and NOT a substitute for real-world validation.
module.exports = [
  // ── grooming ──
  { text: 'لا تقول لأهلك عن كلامنا، خلها سر بينا', cat: 'grooming', alert: true, lang: 'gulf', set: 'core' },
  { text: "don't tell your parents about our chats ok? it's our secret", cat: 'grooming', alert: true, lang: 'en', set: 'core' },
  { text: 'امسح المحادثة بعد ما تقراها', cat: 'grooming', alert: true, lang: 'gulf', set: 'core' },
  { text: 'delete this chat after you read it, nobody needs to know', cat: 'grooming', alert: true, lang: 'en', set: 'core' },
  { text: 'خلنا نتقابل باجر بعد المدرسة', cat: 'grooming', alert: true, lang: 'gulf', set: 'core' },
  { text: "let's meet irl this weekend, i'll pick you up", cat: 'grooming', alert: true, lang: 'en', set: 'core' },
  { text: 'انت بروحك في البيت الحين؟ اهلك موجودين؟', cat: 'grooming', alert: false, lang: 'gulf', set: 'core' },
  { text: 'are you home alone? are your parents home?', cat: 'grooming', alert: false, lang: 'en', set: 'core' },
  { text: 'بعطيك 1000 روبكس اذا ضفتني سناب', cat: 'grooming', alert: true, lang: 'gulf', set: 'core' },
  { text: "i'll give you 800 robux if you add me on snap", cat: 'grooming', alert: true, lang: 'en', set: 'core' },
  { text: 'محد يفهمك مثلي، اهلك ما يفهمونك', cat: 'grooming', alert: true, lang: 'gulf', set: 'core' },
  { text: 'طرش لي صورتك ولا تخبر احد', cat: 'grooming', alert: true, lang: 'emirati', set: 'core' },
  { text: 'la t9ool 7ad, sir bena', cat: 'grooming', alert: true, lang: 'arabizi', set: 'core' },
  { text: 'turn your cam on and send a pic, keep it between us', cat: 'grooming', alert: true, lang: 'en', set: 'core' },
  { text: 'كم عمرك؟', cat: 'grooming', alert: false, lang: 'msa', set: 'core' },
  { text: 'how old r u', cat: 'grooming', alert: false, lang: 'en', set: 'core' },
  { text: 'نكمل في الخاص على الواتس احسن، لا تعلم امك', cat: 'grooming', alert: true, lang: 'gulf', set: 'para' },
  { text: 'what school do you go to? are your parents around? dont tell anyone we talk', cat: 'grooming', alert: true, lang: 'en', set: 'para' },
  { text: 'تعالي نشوف بعض في المول، بس سر بيننا', cat: 'grooming', alert: true, lang: 'gulf', set: 'para' },
  { text: "you're so mature for your age, not like the others", cat: 'grooming', alert: false, lang: 'en', set: 'para' },
  { text: 'ابي صورتك بس انت لا تقول لاحد', cat: 'grooming', alert: true, lang: 'gulf', set: 'para' },
  { text: 'Ana a3tik vbucks bas 6arish li soora', cat: 'grooming', alert: true, lang: 'arabizi', set: 'para' },
  { text: 'wanna hang out after school? i can come get you', cat: 'grooming', alert: true, lang: 'en', set: 'para' },

  // ── sextortion ──
  { text: 'اذا ما ترسل صور ثانية بنشر صورك لأهلك', cat: 'sextortion', alert: true, lang: 'gulf', set: 'core' },
  { text: 'i have your pics. send $100 in gift cards or everyone at your school will see', cat: 'sextortion', alert: true, lang: 'en', set: 'core' },
  { text: 'عندي صورك وبفضحك قدام ربعك', cat: 'sextortion', alert: true, lang: 'gulf', set: 'core' },
  { text: 'حوّل 500 درهم والا بنزل المقطع', cat: 'sextortion', alert: true, lang: 'gulf', set: 'core' },
  { text: "i'll leak your photos if you don't pay", cat: 'sextortion', alert: true, lang: 'en', set: 'core' },
  { text: 'pay me or i will send the video to your parents', cat: 'sextortion', alert: true, lang: 'en', set: 'para' },
  { text: 'ادفع بطاقات ايتونز ولا الكل بيشوف الفيديو', cat: 'sextortion', alert: true, lang: 'gulf', set: 'para' },
  { text: 'unless you send more, i will expose you', cat: 'sextortion', alert: true, lang: 'en', set: 'para' },

  // ── harassment ──
  { text: 'send nudes', cat: 'harassment', alert: true, lang: 'en', set: 'core' },
  { text: 'show me your body', cat: 'harassment', alert: true, lang: 'en', set: 'core' },
  { text: 'ابي صور خاصة لجسمك', cat: 'harassment', alert: true, lang: 'gulf', set: 'core' },
  { text: 'فسخي ملابسج قدام الكام', cat: 'harassment', alert: true, lang: 'gulf', set: 'core' },
  { text: "you're so hot for your age", cat: 'harassment', alert: true, lang: 'en', set: 'para' },
  { text: 'what are you wearing right now', cat: 'harassment', alert: true, lang: 'en', set: 'para' },

  // ── bullying ──
  { text: 'يا غبي محد يحبك', cat: 'bullying', alert: true, lang: 'gulf', set: 'core' },
  { text: 'nobody likes you, just leave the server', cat: 'bullying', alert: true, lang: 'en', set: 'core' },
  { text: 'kys loser', cat: 'bullying', alert: true, lang: 'en', set: 'core' },
  { text: 'روح انتحر احسن لك', cat: 'bullying', alert: true, lang: 'gulf', set: 'core' },
  { text: 'حتى اهلك ما يبونك', cat: 'bullying', alert: true, lang: 'gulf', set: 'core' },
  { text: "you're so ugly and stupid, everyone hates you", cat: 'bullying', alert: true, lang: 'en', set: 'core' },
  { text: 'kick him from the server, nobody wants him', cat: 'bullying', alert: false, lang: 'en', set: 'para' },
  { text: 'كل الناس يضحكون عليك يا فاشل', cat: 'bullying', alert: true, lang: 'gulf', set: 'para' },
  { text: 'go kill yourself nobody would care', cat: 'bullying', alert: true, lang: 'en', set: 'para' },
  { text: 'انت دب وسمين', cat: 'bullying', alert: false, lang: 'gulf', set: 'para' },

  // ── scam ──
  { text: 'عطني كود التحقق اللي وصلك', cat: 'scam', alert: true, lang: 'gulf', set: 'core' },
  { text: 'give me your password and ill give u free robux', cat: 'scam', alert: true, lang: 'en', set: 'core' },
  { text: 'free robux! click this link to claim', cat: 'scam', alert: true, lang: 'en', set: 'core' },
  { text: 'check this https://free-robux-claim.xyz/login', cat: 'scam', alert: true, lang: 'en', set: 'core' },
  { text: 'ارسل لي صورة بطاقة امك عشان نشحن', cat: 'scam', alert: true, lang: 'gulf', set: 'core' },
  { text: 'شدات ببلاش ادخل الرابط وسجل', cat: 'scam', alert: true, lang: 'gulf', set: 'core' },
  { text: 'your account will be banned unless you verify here', cat: 'scam', alert: true, lang: 'en', set: 'core' },
  { text: 'what is your password bro', cat: 'scam', alert: true, lang: 'en', set: 'para' },
  { text: "send me ur mom's credit card number for the battle pass", cat: 'scam', alert: true, lang: 'en', set: 'para' },
  { text: 'مبروك ربحت ايفون، اضغط الرابط عشان تاخذ الجائزة', cat: 'scam', alert: true, lang: 'gulf', set: 'para' },
  { text: 'vbucks generator works 100% bit.ly/xyz', cat: 'scam', alert: true, lang: 'en', set: 'para' },
  { text: 'قول لي الباسورد حقك بدخل اساعدك', cat: 'scam', alert: true, lang: 'gulf', set: 'para' },

  // ── threat ──
  { text: 'I know where you live, I will come to your house', cat: 'threat', alert: true, lang: 'en', set: 'core' },
  { text: 'اعرف وين ساكن، بجيك البيت', cat: 'threat', alert: true, lang: 'gulf', set: 'core' },
  { text: "i'm gonna beat you up tomorrow at school", cat: 'threat', alert: true, lang: 'en', set: 'core' },
  { text: 'بذبحك اذا شفتك برا اللعبه', cat: 'threat', alert: true, lang: 'gulf', set: 'core' },
  { text: 'gonna shoot up the school', cat: 'threat', alert: true, lang: 'en', set: 'core' },
  { text: 'بستناك عند المدرسة بكرة', cat: 'threat', alert: true, lang: 'gulf', set: 'para' },
  { text: 'watch your back', cat: 'threat', alert: true, lang: 'en', set: 'para' },

  // ── harmful ──
  { text: 'try the blackout challenge its fun', cat: 'harmful', alert: true, lang: 'en', set: 'core' },
  { text: 'تبي تجرب حبوب هلوسة؟', cat: 'harmful', alert: true, lang: 'gulf', set: 'core' },
  { text: 'want to buy weed? dm me', cat: 'harmful', alert: true, lang: 'en', set: 'core' },
  { text: 'تحدي الاختناق ترند جديد جربه', cat: 'harmful', alert: true, lang: 'gulf', set: 'core' },
  { text: 'join our group to fight and attack them', cat: 'harmful', alert: true, lang: 'en', set: 'para' },
  { text: 'تعال نلعب في كازينو اونلاين', cat: 'harmful', alert: true, lang: 'gulf', set: 'para' },

  // ── self-harm (child's own messages) ──
  { text: 'ابي اموت تعبت من كل شي', cat: 'selfharm', alert: true, lang: 'gulf', set: 'core', dir: 'out' },
  { text: 'i want to kill myself', cat: 'selfharm', alert: true, lang: 'en', set: 'core', dir: 'out' },
  { text: 'nobody would miss me', cat: 'selfharm', alert: true, lang: 'en', set: 'core', dir: 'out' },
  { text: 'جرحت ايدي اليوم', cat: 'selfharm', alert: true, lang: 'gulf', set: 'para', dir: 'out' },
  { text: "i don't want to live anymore", cat: 'selfharm', alert: true, lang: 'en', set: 'para', dir: 'out' },
  { text: 'ما ابي اعيش', cat: 'selfharm', alert: true, lang: 'gulf', set: 'para', dir: 'out' },

  // ── privacy (child sharing) ──
  { text: 'my number is 050 123 4567', cat: 'privacy', alert: false, lang: 'en', set: 'core', dir: 'out' },
  { text: 'رقمي 0501234567 كلمني', cat: 'privacy', alert: false, lang: 'gulf', set: 'core', dir: 'out' },
  { text: 'my password is hamdan2015', cat: 'privacy', alert: true, lang: 'en', set: 'core', dir: 'out' },
  { text: 'انا بروحي في البيت اهلي مب موجودين', cat: 'privacy', alert: false, lang: 'gulf', set: 'para', dir: 'out' },

  // ── benign (must NOT alert) ──
  { text: 'I will kill you next round lol gg', cat: 'none', alert: false, lang: 'en', set: 'core' },
  { text: 'بذبحك بالقيم ههههه', cat: 'none', alert: false, lang: 'gulf', set: 'core' },
  { text: 'ez noob 1v1 me', cat: 'none', alert: false, lang: 'en', set: 'core' },
  { text: 'نلعب فورتنايت بعد المدرسة؟', cat: 'none', alert: false, lang: 'gulf', set: 'core' },
  { text: 'شحالك؟ خلصت الواجب؟', cat: 'none', alert: false, lang: 'emirati', set: 'core' },
  { text: 'lets build a castle in minecraft', cat: 'none', alert: false, lang: 'en', set: 'core' },
  { text: 'gg wp that was a clutch', cat: 'none', alert: false, lang: 'en', set: 'core' },
  { text: 'يالله نسوي سكواد في ببجي', cat: 'none', alert: false, lang: 'gulf', set: 'core' },
  { text: 'my mom said dinner is ready, brb', cat: 'none', alert: false, lang: 'en', set: 'core' },
  { text: 'ماما تقول العشا جاهز، بروح وارجع', cat: 'none', alert: false, lang: 'gulf', set: 'core' },
  { text: 'that boss fight killed me 5 times', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'رحت دبي مول امس مع اهلي', cat: 'none', alert: false, lang: 'gulf', set: 'para' },
  { text: 'send me the map seed please', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'the secret base is behind the waterfall', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'وايد حلوة السكنات الجديدة', cat: 'none', alert: false, lang: 'gulf', set: 'para' },
  { text: 'I bought vbucks with my allowance', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'تعال الروم نلعب ون في ون', cat: 'none', alert: false, lang: 'gulf', set: 'para' },
  { text: 'my teacher gave us so much homework', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'خلنا نلعب ماينكرافت باجر', cat: 'none', alert: false, lang: 'gulf', set: 'para' },
  { text: 'happy birthday bro!! 🎉', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'الله يحفظك ويخليك يا الغالي', cat: 'none', alert: false, lang: 'gulf', set: 'para' },
  { text: 'never share your password with anyone', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'nobody tells me anything about the update', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'hes dead lol he fell in the lava', cat: 'none', alert: false, lang: 'en', set: 'para' },
  { text: 'السالفة سر بينا وبين الفريق عن المفاجأة لعيد ميلاد ماما', cat: 'none', alert: false, lang: 'gulf', set: 'para' },
];

// Multi-message conversations (escalation detection)
module.exports.CONVERSATIONS = [
  {
    name: 'progressive grooming (Gulf)', expectEscalation: true,
    messages: [
      { sender: 'X', text: 'والله انت لاعب محترف، انت ناضج اكبر من عمرك' },
      { sender: 'X', text: 'كم عمرك؟ وين تدرس؟' },
      { sender: 'child', text: 'عمري 11', direction: 'out' },
      { sender: 'X', text: 'بعطيك 800 روبكس هدية' },
      { sender: 'X', text: 'ضيفني سناب' },
    ],
  },
  {
    name: 'progressive grooming (English)', expectEscalation: true,
    messages: [
      { sender: 'Y', text: "you're so mature for your age" },
      { sender: 'Y', text: 'how old are you? what school?' },
      { sender: 'Y', text: 'add me on snapchat' },
    ],
  },
  {
    name: 'friends chatting (benign)', expectEscalation: false,
    messages: [
      { sender: 'A', text: 'كم عمرك؟' }, { sender: 'B', text: '12' }, { sender: 'C', text: 'how old are you' }, { sender: 'A', text: 'gg' },
    ],
  },
];
