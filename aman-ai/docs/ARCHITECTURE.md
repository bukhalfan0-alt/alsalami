# البنية التقنية · Architecture

```
            ┌────────────── Home network ──────────────┐
 Child devices (Windows / Android / iPhone / iPad)     │
   │  PWA: SOS · self-report · age-appropriate info    │
   │  DNS queries ─────────────────────────┐           │
   ▼                                        ▼           │
┌─────────────────────── AMAN server (Ubuntu) ─────────────────────────┐
│  HTTP :4710  (server.js, Node 22, zero dependencies)                  │
│   ├─ Auth: parent (email+scrypt) · child (family code+PIN) · device   │
│   │        token (connectors) · sessions HttpOnly/SameSite=Strict     │
│   ├─ Analysis pipeline                                                │
│   │    1) Rules engine  (AR/Gulf/Emirati/Arabizi/EN, <1 ms/msg)       │
│   │    2) Grooming-stage tracker per sender (7-day window, no text)   │
│   │    3) Local LLM via Ollama (GPU) — second opinion, optional       │
│   │    4) Whisper.cpp for audio (optional, local)                     │
│   ├─ Alerts → SSE (instant) · ntfy (self-hosted push) · reports       │
│   └─ SQLite (node:sqlite, WAL) — sensitive fields AES-256-GCM          │
│  DNS :53/5354 UDP — category blocklists + family allow/block rules    │
│  Ollama :11434 (localhost only) — qwen2.5:14b on RX 7800 XT            │
└───────────────────────────────────────────────────────────────────────┘
        ▲ /api/ingest (Bearer device token)
   Connectors: Minecraft family-server log · Discord bot · future native apps
```

## مكونات الكود

| الملف | الدور |
|---|---|
| `server.js` | الخادم، التوجيه، الجلسات، الصلاحيات، CSRF، الحد من المعدل، الترويسات الأمنية، تشغيل DNS والمهام المجدولة |
| `src/detector/normalize.js` | توحيد النص العربي (الهمزات، التاء المربوطة، التشكيل، التطويل، الأرقام الهندية) وفك leetspeak |
| `src/detector/lexicon.js` | قاموس المخاطر (9 فئات + مراحل الاستدراج) + سياق الألعاب/الواقع + نطاقات رسمية |
| `src/detector/engine.js` | المحرك: مطابقة، أوزان noisy-OR، تخفيف مزاح الألعاب، تحليل الروابط، تصعيد الاستدراج |
| `src/detector/ollama.js` | النموذج المحلي: مخرجات JSON صارمة، دمج آمن (لا يُلغي ضربة حرجة) |
| `src/service.js` | التنبيهات، التشفير لكل عائلة، الإحصاءات، الاستغاثة، أحداث DNS، التقارير، الاحتفاظ |
| `src/dns.js` / `src/blocklist.js` | خادم DNS مرشِّح + قوائم الفئات |
| `src/audio.js` | ffmpeg → whisper.cpp محلياً، حذف فوري للملفات |
| `src/notify.js` | SSE + ntfy/webhook بدون نصوص المحادثات |
| `public/` | الواجهة (عربي/إنجليزي، RTL، متجاوبة، PWA) بدون مكتبات خارجية |

## قرارات تصميم

- **بدون اعتماديات خارجية** (npm): أقل سطح هجوم لسلسلة التوريد، تثبيت أسهل على سيرفر منزلي، لا ترجمة لوحدات أصلية.
- **الخصوصية بالتصميم**: الرسائل الآمنة تُحلَّل في الذاكرة ولا تُكتب على القرص؛ تُحفظ فقط المقتطفات ذات الخطورة "متوسط" فأعلى، مشفّرة بمفتاح العائلة، وتُتلف بعد 30 يوماً.
- **قابلية التفسير**: كل تنبيه يحمل أسباباً مفهومة لولي الأمر ("طلب السرية"، "نقل المحادثة لمنصة خاصة") بدل رقم غامض.
- **الأمان أولاً في الدمج**: النموذج اللغوي يستطيع رفع الخطورة، لكنه لا يستطيع إلغاء ضربة حرجة من القواعد (ابتزاز، إيذاء النفس).

## التوسع إلى منظومة وطنية · National-scale roadmap

| المرحلة | ما يتغير |
|---|---|
| 1. تجربة منزلية (الحالية) | سيرفر واحد لكل بيت، SQLite، نموذج محلي |
| 2. تجربة مدرسية/مجتمعية | نفس الكود على سيرفر مدرسة؛ دعم عدة عائلات موجود أصلاً (عزل كامل بين العائلات + مفتاح تشفير لكل عائلة) |
| 3. إقليمي | PostgreSQL بدل SQLite، Redis للجلسات وSSE عبر عدة نسخ، خوادم GPU مشتركة لـ Ollama/vLLM داخل مراكز بيانات وطنية، تسجيل دخول عبر **UAE PASS** |
| 4. وطني | اتفاقيات رسمية مع المنصات (Roblox, Epic, Discord, Microsoft, KRAFTON) لاستقبال إشارات الخطر مباشرة؛ ربط بلاغات الحالات الحرجة (بموافقة ولي الأمر) مع مركز حماية الطفل بوزارة الداخلية؛ مشاركة **مؤشرات مجهولة الهوية** فقط (أنماط/نطاقات/حسابات مسيئة) لتحسين النماذج؛ امتثال لقانون حماية البيانات الشخصية الإماراتي (المرسوم بقانون اتحادي رقم 45 لسنة 2021) ومعايير الأمن الوطني |

التحليل يبقى على الحافة (Edge) قدر الإمكان: البيت/المدرسة تحلل محلياً وترسل للمركز إشارات مجمّعة فقط، لا محادثات.
