# دراسة التكامل الرسمي · Official integration study

> الحالة: ✅ يعمل ومختبَر · 🟡 جاهز ويحتاج إعداداً/رموزاً · 🟠 يحتاج شراكة رسمية · 🔵 يحتاج تطبيقاً أصلياً وموافقة متجر
> ملاحظة: المعلومات عن سياسات المنصات مبنية على الوثائق العامة حتى وقت الإعداد ويجب التحقق منها مع كل منصة عند التفاوض.

## الألعاب والمنصات

| المنصة | المتاح رسمياً | ما ينفذه أمان الآن | المطلوب للتكامل الكامل |
|---|---|---|---|
| **Roblox** 🟠 | ربط حساب ولي الأمر (وقت اللعب، الأصدقاء، الإنفاق، قيود الدردشة)؛ Open Cloud للمطورين داخل تجاربهم؛ لا واجهة لقراءة محادثات المستخدمين | حظر نطاقات الاحتيال (مولدات Robux)، كشف الروابط المزيفة، بلاغ الطفل، `/api/ingest` جاهز لربطه بـ TextChatService في تجربة تملكها الجهة | اتفاقية مع Roblox Trust & Safety لتبادل إشارات الخطر |
| **Minecraft** ✅ | خادم Java يملكه ولي الأمر — السجلات ملك المالك؛ Bedrock/Realms عبر Xbox Family Settings | `scripts/connectors/minecraft-log-forwarder.js` — مختبَر بسجل اصطناعي (دردشة عامة + همس) | للخوادم العامة/Realms: شراكة Microsoft/Mojang |
| **Discord** 🟡 | Bot API في خادم يملكه المستخدم مع Message Content Intent؛ لا وصول لرسائل DM بين المستخدمين؛ Family Center (ملخص نشاط) | `scripts/connectors/discord-bot.js` (Gateway v10). مُختبر مقابل بوابة Discord مُحاكاة (`tests/discord.test.js`)؛ يرسل رسائل القناة فقط للطفل المشارك فيها أو المذكور بـ@؛ `--check` يتحقق من التوكن ويعطي رابط دعوة للقراءة فقط؛ خدمة `deploy/aman-discord.service` | توكن بوت؛ للنطاق الوطني (>100 خادم) موافقة Discord على Message Content Intent |
| **Fortnite** 🟠 | أدوات Epic الأبوية (تقييد الدردشة الصوتية/النصية، PIN، تقارير وقت اللعب، حسابات مقيدة دون 13) | DNS، الروابط، بلاغ الطفل، تحليل مقاطع صوتية يرفعها ولي الأمر بموافقة | شراكة Epic Games |
| **PUBG / PUBG Mobile** 🟠 | PUBG API إحصائيات مباريات فقط؛ أنظمة حماية القُصّر داخل PUBG Mobile | DNS، بلاغ الطفل، كشف عروض "شدات مجانية" | شراكة KRAFTON / Level Infinite |

## أنظمة التشغيل

| النظام | المتاح رسمياً | ما ينفذه أمان الآن | المطلوب |
|---|---|---|---|
| **Windows** ✅ | Microsoft Family Safety | PWA للطفل (زر استغاثة، بلاغ، شرح)، حماية DNS | تطبيق سطح مكتب موقّع (اختياري) |
| **Android** 🔵 | Google Family Link؛ تطبيق مرافق شفاف قد يقرأ نص الإشعارات بموافقة (NotificationListenerService) وفق سياسات Play | PWA + DNS + `/api/ingest` جاهز | تطوير تطبيق أصلي، مراجعة سياسات Google Play، موافقات |
| **iPhone / iPad** 🔵 | Screen Time، Communication Safety؛ واجهات FamilyControls تتطلب Entitlement من Apple ولا تسمح بقراءة محادثات تطبيقات أخرى | PWA (إضافة للشاشة الرئيسية) + DNS عبر Wi-Fi | طلب Family Controls Entitlement وتطوير تطبيق |

## واجهة التكامل الموحدة `/api/ingest`

```http
POST /api/ingest
Authorization: Bearer <device token>   (يُنشأ من صفحة الأجهزة، نوع connector)
Content-Type: application/json

{ "platform": "minecraft|discord|roblox|fortnite|pubg|other",
  "messages": [ { "sender": "name", "text": "…", "direction": "in|out" } ] }
→ { "analyzed": 4, "alerts": 1 }      // لا يعيد أي بيانات أخرى عن العائلة
```
حدود: 100 رسالة/طلب، 4000 حرف/رسالة، 120 طلب/دقيقة لكل جهاز.

## ما لا نفعله (عمداً)

لا اعتراض لحركة HTTPS، لا تثبيت شهادات جذرية، لا قراءة شاشة أو لوحة مفاتيح، لا استخدام Accessibility لقراءة تطبيقات أخرى، لا كسر لتشفير الطرف للطرف، لا أتمتة حسابات الألعاب أو تجاوز شروط استخدامها.
