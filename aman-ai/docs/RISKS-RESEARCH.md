# مخاطر الأطفال في الألعاب والمواقع — البحث وراء قواعد الكشف (v1.2)

كل قاعدة في `src/detector/lexicon.js` مبنية على نمط موثّق. الكشف محلي بالكامل (قواعد + نموذج Ollama محلي)، ولا يُرسل أي نص خارج البيت.

| الخطر | ما يحدث فعلياً | القواعد | المصادر |
|---|---|---|---|
| الاستدراج عبر الألعاب | يبدأ في Roblox/Fortnite بهدايا (روبوكس/فيبكس) ثم ينقل الطفل إلى ديسكورد/سناب "خاص"، ويطلب إطفاء الرقابة الأبوية | `g_isolate_*`, `g_controls`, `g_gift*` | [Arkansas AG](https://media.ark.org/ag/2026-06-22-Roblox-and-Discord-lawsuit_FINAL.pdf)، [Senate testimony](https://www.judiciary.senate.gov/imo/media/doc/7ee48461-d814-439c-b127-18439c1095b1/2026-11-17-PM_Testimony_Gilles_736c6815-8031-4fb4-99b9-bffb5d1e1985.pdf)، [الإمارات اليوم](https://www.emaratalyoum.com/local-section/other/2026-10-28-1.2096886)، [البيان](https://www.albayan.ae/news/uae/society/1561797) |
| شبكات الإكراه (مثل 764) | ابتزاز الطفل ليؤذي نفسه ويصوّر ("اكتب اسمي على يدك"، fansign بالدم) | `x_coerce_harm` | [CBS Atlanta](https://www.cbsnews.com/atlanta/news/fbi-warns-of-rise-in-764-online-extremist-network-targeting-children-as-cases-surface-in-atlanta/)، [TRT](https://www.trtworld.com/article/669687b5ecd6) |
| التحديات والتقليد الخطر | الاختناق/التعتيم، التبخير (chroming)، كسر الجمجمة، مريم، الحوت الأزرق، تشارلي، تقليد القفز/الخنق/النار من الفيديو أو اللعبة | `im_challenge`, `im_copy` (فئة جديدة: تقليد وتحديات خطرة) | [The Conversation](https://theconversation.com/chroming-choking-and-skull-breaking-social-media-challenges-can-come-with-deadly-consequences-236966)، [CBS](https://www.cbsnews.com/amp/news/tik-tok-blackout-challenge-child-deaths)، [أهرام](https://gate.ahram.org.eg/News/3834650.aspx)، [24.ae](https://24.ae/articleamp/904148/) |
| المخدرات والتعاطي | عروض بيع/توصيل، تعاطٍ، استنشاق، ورموز إيموجي يستخدمها المروّجون (🔌💊❄️) | `dr_deal`, `dr_use`, `dr_emoji`, `dr_ar/en` | [DEA](https://www.dea.gov/sites/default/files/2022-03/20220208-DEA_Social%20Media%20Drug%20Trafficking%20Threat%20Overview.pdf)، [TODAY](https://www.today.com/parents/parents/teens-emojis-online-lingo-drug-deals-rcna33350) |
| التطرف | تجنيد ومبايعة، إصدارات وأناشيد دعائية، رموز اليمين المتطرف (1488) داخل خوادم الألعاب | `ex_recruit`, `ex_propaganda`, `ex_far_right`, `ex_names` (ذِكر خبر = منخفض) | [GNET](https://gnet-research.org/2025/09/22/virtual-worlds-real-threats-violent-extremist-exploitation-of-roblox-and-wider-gaming-ecosystems/)، [LBC](https://www.lbc.co.uk/article/roblox-minecraft-far-right-extremist-jihadist-5HjdW6s_2/)، [The Logic](https://thelogic.co/news/exclusive/canada-concerns-roblox-violent-extremism-self-harm/)، [وام](https://wam.ae/ar/details/1395303092192) |
| العنف والقتل | نية قتل شخص حقيقي، السؤال عن التسميم، تهديد بالطعن، المدارس، المتفجرات | `vi_kill_real`, `vi_school`, `vi_bomb`, `t_violence_stab` | (نفس مصادر التطرف) |
| الانتحار وإيذاء النفس | إشارات غير مباشرة (رسالة وداع، "آخر ليلة")، جرعات زائدة، مجتمعات pro-ana والتجويع | `sh_*` | [Ofcom 2025](https://www.ofcom.org.uk/siteassets/resources/documents/research-and-data/online-research/online-nation/2025/online-nations-report-2025.pdf?v=409837) |
| التنمر | الفضح والتصوير، الضحك الجماعي، الطرد من القروب/الكلان | `b_*` | Ofcom 2025 (21% من 12–17 سنة) |
| الاحتيال | روبوكس/فيبكس مجاني، "أرسل أنت أولاً" في التبادل، سرقة كلمة السر | `s_*`, `s_trade_first` | [ESET](https://www.welivesecurity.com/en/kids-online/looking-for-free-robux-heres-whats-real-whats-scam/)، [Talos](https://blog.talosintelligence.com/roblox-scam-overview/)، [البيان](https://www.albayan.ae/news/uae/1560965) |

## تجنب الإنذار الكاذب
عبارات اللعب والكلام اليومي لا تُنبّه: "plant the bomb on B site"، "i killed the boss"، "قتلتني الضحكة"، "امي تاخذ حبوب الضغط"، "المدرس شرح لنا عن الارهاب". هذه الأمثلة في `tests/dataset.js` (مجموعة `research`) وتُختبر في كل تشغيل.

## النتيجة (بيانات اصطناعية)
`npm run test:detector`: F1 ≈ 0.96، دقة الفئة 100%. البيانات مكتوبة يدوياً، لذا النتيجة على محادثات حقيقية ستكون أقل؛ النموذج المحلي (qwen3) يراجع الرسائل المشبوهة.

## الصوت
التحليل الصوتي يعمل على **تسجيلات تُرفع بموافقة** (whisper.cpp محلي). التقاط صوت الألعاب المباشر غير ممكن دون تعاون المنصة، ولن نتجاوز تشفير التطبيقات أو صلاحيات النظام.
