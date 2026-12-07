# AMAN AI – أمان

نموذج منزلي تجريبي لحماية الأطفال من مخاطر الألعاب الإلكترونية والإنترنت بالذكاء الاصطناعي **المحلي**.
A home pilot that protects children from online-gaming and internet risks using **local** AI — no chat ever leaves the house.

- لوحة تحكم عربي/إنجليزي · حساب لكل طفل · زر استغاثة · بلاغ الطفل · شرح الحماية حسب العمر
- كشف: استدراج (مع تتبع المراحل) · ابتزاز · تحرش · تنمر · احتيال وروابط تصيد · تهديد · محتوى ضار · إيذاء النفس · مشاركة معلومات شخصية
- لهجة إماراتية/خليجية + فصحى + إنجليزي + عربيزي · Ollama محلي (رأي ثانٍ) · Whisper محلي للصوت
- مرشّح DNS للشبكة المنزلية · إشعارات فورية · تقارير يومية/أسبوعية · تشفير AES-256-GCM لكل عائلة
- موصلات رسمية: خادم Minecraft عائلي، بوت Discord · واجهة `/api/ingest` موحدة
- **بوابة موافقة الشبكة**: أي جهاز يفتح الإنترنت على شبكة المنزل يرى صفحة شفافة ويوافق على المراقبة أولاً (منفذ 8088، و80 في الإنتاج)
- **تنزيل البرنامج** `/#/download`: ملف إعداد Windows، ملف تعريف iPhone/iPad، تثبيت PWA لـ Android

## تشغيل سريع · Quick start

```bash
cd aman-ai
node --version            # >= 22.5 (no npm install needed — zero dependencies)
npm start                 # http://localhost:4710  (DNS filter on udp/5354)
npm test                  # 26 end-to-end, security & privacy tests
npm run test:detector     # detection quality on the synthetic dataset
npm run test:perf         # load test
```

التثبيت على Ubuntu كخدمة معزولة: `sudo bash aman-ai/deploy/install.sh` — التفاصيل في [docs/DEPLOY.md](docs/DEPLOY.md).

## الوثائق
- [docs/REPORT.md](docs/REPORT.md) — تقرير ما يعمل فعلياً وما يحتاج موافقات (ابدأ هنا)
- [docs/DEPLOY.md](docs/DEPLOY.md) — التثبيت، Ollama على RX 7800 XT، Whisper، DNS، HTTPS، النسخ الاحتياطي
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — البنية وخطة التوسع الوطني
- [docs/PRIVACY.md](docs/PRIVACY.md) — الخصوصية، الصلاحيات، الموافقات، الضوابط
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) — Roblox, Minecraft, Fortnite, Discord, PUBG, Windows, Android, iOS

## الضوابط
لا برامج تجسس مخفية · لا تجاوز لتشفير التطبيقات أو صلاحيات أنظمة التشغيل · لا رفع لمحادثات الطفل لأي جهة خارجية · جميع بيانات الاختبار اصطناعية.
