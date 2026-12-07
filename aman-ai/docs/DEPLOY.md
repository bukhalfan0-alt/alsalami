# دليل التشغيل على السيرفر المنزلي · Deployment guide (Ubuntu Server)

> العتاد المستهدف: Intel i7-13700KF · 32GB RAM · AMD RX 7800 XT 16GB · SSD 2TB · Ubuntu Server
> المبدأ: **أمان يعمل بشكل مستقل تماماً** — مستخدم نظام خاص (`aman`)، مجلد خاص (`/opt/aman-ai`)، بيانات خاصة (`/var/lib/aman-ai`)، منفذ خاص (**4710**). لا يلمس Docker ولا Caddy ولا موقع Glucose AI (منفذ 3000).

## 1) قبل البدء — نسخة احتياطية وفحص

```bash
# ما الذي يعمل حالياً وعلى أي منافذ؟
sudo ss -ltnup | sort
docker ps 2>/dev/null
# تأكد أن 4710 (الويب) و 5354 (DNS التجريبي) غير مستخدمين
sudo ss -ltnup | grep -E ':4710|:5354' || echo "free"
```

## 2) التثبيت (خدمة systemd معزولة)

```bash
git clone -b claude/aman-ai-child-protection-vfqmj0 https://github.com/bukhalfan0-alt/alsalami.git
cd alsalami
sudo bash aman-ai/deploy/install.sh          # أو: sudo AMAN_PORT=4720 bash aman-ai/deploy/install.sh
```

ثم افتح: `http://<IP-السيرفر>:4710` ← أنشئ حساب ولي الأمر ← أضف الأطفال.
الإعدادات في `/etc/aman-ai.env` ثم `sudo systemctl restart aman-ai`. السجلات: `journalctl -u aman-ai -f`.

بديل Docker (مشروع compose مستقل باسم `aman`):
```bash
cd aman-ai && cp .env.example .env && docker compose -p aman up -d --build
```

### نسخة تجريبية ببيانات اصطناعية
```bash
# على نسخة فارغة فقط (منفذ مختلف ومجلد بيانات مؤقت):
AMAN_PORT=4799 AMAN_DNS_PORT=5399 AMAN_DATA_DIR=/tmp/aman-demo node --disable-warning=ExperimentalWarning server.js &
node scripts/seed-demo.js http://127.0.0.1:4799
```

## 3) الذكاء الاصطناعي المحلي (Ollama + RX 7800 XT)

```bash
curl -fsSL https://ollama.com/install.sh | sh     # يثبّت دعم AMD ROCm تلقائياً عند وجود بطاقة AMD
ollama pull qwen2.5:14b                           # ≈9GB، يتسع في 16GB VRAM، جيد في العربية
# بديل قوي بالعربية: ollama pull aya-expanse:8b   ثم OLLAMA_MODEL=aya-expanse:8b
ollama ps                                         # تأكد أن المعالج "100% GPU"
```
- يبقى Ollama على `127.0.0.1:11434` فقط (الافتراضي) — لا تفتحه للشبكة.
- قِس الدقة وزمن الاستجابة على بياناتك الاصطناعية:
  `OLLAMA_MODEL=qwen2.5:14b node --disable-warning=ExperimentalWarning scripts/bench-ollama.js`
- `OLLAMA_MODE=flagged` (الافتراضي): النموذج يراجع الرسائل المشبوهة فقط ← حمل منخفض. `all` لتحليل كل رسالة.

## 4) تحويل الصوت لنص محلياً (whisper.cpp) — اختياري

```bash
sudo apt install -y build-essential cmake ffmpeg
sudo git clone https://github.com/ggml-org/whisper.cpp /opt/whisper.cpp && cd /opt/whisper.cpp
sudo cmake -B build && sudo cmake --build build -j --config Release      # أضف -DGGML_VULKAN=ON لتسريع AMD
sudo ./models/download-ggml-model.sh large-v3-turbo
# في /etc/aman-ai.env:
AMAN_WHISPER_CMD=/opt/whisper.cpp/build/bin/whisper-cli -m /opt/whisper.cpp/models/ggml-large-v3-turbo.bin -l auto -nt -np -f {wav}
```

## 5) حماية الشبكة المنزلية (DNS)

يعمل مرشح DNS افتراضياً على UDP **5354** (للاختبار دون التأثير على أي خدمة). للتشغيل الفعلي يجب أن يكون على المنفذ 53:

```bash
# Ubuntu يستخدم systemd-resolved على 127.0.0.53:53 — لذلك اربط أمان بعنوان الشبكة المحلية فقط:
#   AMAN_DNS_HOST=192.168.1.10   AMAN_DNS_PORT=53
# (إذا كان Pi-hole أو AdGuard يعمل على 53، اتركه واجعل أمان على 5354 أو ضع أمان كـ upstream له)
sudo systemctl restart aman-ai
dig @192.168.1.10 adult-site.test +short     # يجب أن يعيد 0.0.0.0
```
ثم في **الراوتر** ← DHCP ← DNS الأساسي = عنوان السيرفر (أو في إعدادات Wi-Fi لأجهزة الأطفال فقط).
- اربط كل جهاز بطفله من صفحة **الأجهزة** (عنوان IP ثابت/محجوز في الراوتر) لتُنسب المحاولات المحظورة للطفل الصحيح.
- قوائم أكبر: `node scripts/import-blocklist.js <url> adult|gambling|malware|phishing` (انظر الملف للأمثلة).
- قيود معروفة: DNS عبر HTTPS داخل المتصفح (DoH) وشبكات VPN وبيانات الجوال تتجاوز DNS المنزلي — عطّل DoH في المتصفح عبر سياسات الأجهزة/Family Link/Screen Time.

### 5-ب) بوابة موافقة الشبكة (كل جهاز يوافق قبل استخدام الإنترنت)

عند تفعيلها من صفحة **الشبكة ← بوابة موافقة الشبكة**، أي جهاز يتصل بشبكة المنزل ولم يوافق بعد تُجاب كل استعلامات DNS الخاصة به بعنوان سيرفر أمان (TTL ثانية واحدة)، فيظهر في الجوال/الكمبيوتر إشعار **"تسجيل الدخول إلى الشبكة"** وتُفتح صفحة الموافقة التي تشرح بوضوح ما يُراقب وما لا يُراقب. بعد الموافقة يعمل الإنترنت طبيعياً (مع حجب المواقع الضارة فقط).

```bash
# في /etc/aman-ai.env
AMAN_DNS_HOST=192.168.1.10      AMAN_DNS_PORT=53
AMAN_PORTAL_PORT=80             AMAN_SERVER_IP=192.168.1.10
AMAN_PORTAL_EXEMPT=192.168.1.1  # الراوتر وأي جهاز بلا شاشة
sudo systemctl restart aman-ai
```
- المنفذ 80 يجب أن يكون فارغاً على السيرفر (`ss -ltnp | grep ':80 '`). إذا كان Caddy/Nginx يستخدمه، اترك البوابة على 8088 وأضف في Caddy قاعدة `:80` لعناوين الشبكة المحلية تحوّل إلى `127.0.0.1:8088` — أو استخدم عنوان IP ثانياً للسيرفر.
- الراوتر يجب أن يوزّع **فقط** عنوان أمان كـ DNS (بدون DNS ثانوي مثل 8.8.8.8، وإلا تتجاوزه الأجهزة).
- الأجهزة بلا شاشة (تلفاز ذكي، كاميرات، طابعة، Alexa) لا تستطيع الموافقة: أضفها **كاستثناء** من الصفحة نفسها، أو في `AMAN_PORTAL_EXEMPT`.
- مدة الموافقة قابلة للضبط (افتراضياً 30 يوماً)، ويمكن لولي الأمر إلغاء موافقة أي جهاز.
- **حدود صريحة**: الأجهزة التي تستخدم IPv6 فقط، أو DNS مشفّر (DoH/DoT، مثل "DNS الخاص" في أندرويد أو iCloud Private Relay)، أو VPN، أو بيانات الجوال، تتجاوز البوابة. البوابة **إشعار وموافقة شفافة** وليست جداراً أمنياً؛ للمنع الصارم استخدم إعدادات الراوتر (حظر DNS الخارجي على المنفذ 53/853) وسياسات Family Link/Screen Time.

### 5-ج) صفحة تنزيل البرنامج
`http://<السيرفر>:4710/#/download` (عامة، ورابطها يظهر في صفحة الدخول وبعد الموافقة):
- **Windows**: ملف `AMAN-Setup.cmd` يُنشأ تلقائياً؛ يعرض ما سيفعله قبل التنفيذ، يضبط DNS على السيرفر (فقط إذا كان المنفذ 53 مفعّلاً، ويحتاج تشغيل كمسؤول)، ينشئ اختصاراً على سطح المكتب، ويشرح طريقة الإلغاء.
- **iPhone/iPad**: ملف تعريف `AMAN.mobileconfig` يضيف أيقونة أمان فقط (Web Clip قابل للحذف) — لا يغيّر أي إعدادات أخرى.
- **Android/Windows/Mac**: تثبيت التطبيق مباشرة من المتصفح (PWA). ملاحظة: التثبيت من جهاز آخر يتطلب HTTPS (انظر §6).

## 6) الإشعارات الفورية

- **داخل لوحة التحكم**: مباشرة عبر Server-Sent Events (تعمل فوراً، تم قياس زمن أقل من ثانية).
- **إشعارات المتصفح/الجوال وتثبيت التطبيق (PWA) وموقع زر الاستغاثة**: تتطلب المتصفحات **HTTPS** عند الدخول من جهاز آخر غير السيرفر نفسه. عبر `http://192.168.x.x:4710` تعمل اللوحة والتنبيهات الحية وزر الاستغاثة، لكن **لن يعمل** إرسال الموقع الجغرافي ولا إشعارات النظام ولا التثبيت كتطبيق.
  الحل (اختياري وبقرارك، لأنه يمس الـ reverse proxy الحالي): أضف موقعاً مستقلاً في Caddy مثل:
  ```
  aman.example.ae {
      reverse_proxy 127.0.0.1:4710
  }
  ```
  ثم `AMAN_SECURE_COOKIES=true` و `AMAN_TRUST_PROXY=true`.
- **دفع للجوال والتطبيق مغلق**: ثبّت خادم ntfy ذاتياً واضبط `AMAN_NTFY_URL`. لا يُرسل أي نص من المحادثات — فقط اسم الطفل والنوع والخطورة.

## 7) الجدار الناري

```bash
sudo ufw allow from 192.168.0.0/16 to any port 4710 proto tcp
sudo ufw allow from 192.168.0.0/16 to any port 53 proto udp
sudo ufw allow from 192.168.0.0/16 to any port 80 proto tcp     # بوابة الموافقة (إذا فُعّلت)
```
لا تفتح 4710 للإنترنت مباشرة؛ استخدم HTTPS عبر reverse proxy أو VPN (WireGuard/Tailscale) للوصول من خارج البيت.

## 8) النسخ الاحتياطي والاستعادة

- تلقائي يومياً 03:15 إلى `/var/backups/aman-ai` (يحتفظ بآخر 14 نسخة) — ثبّته `install.sh`.
- يدوي ومشفّر: `sudo -u aman AMAN_BACKUP_PASSPHRASE='...' AMAN_DATA_DIR=/var/lib/aman-ai bash /opt/aman-ai/scripts/backup.sh`
- الاستعادة: `systemctl stop aman-ai` ← فك الأرشيف إلى `/var/lib/aman-ai` (aman.db + master.key) ← `chown -R aman:aman` ← `systemctl start aman-ai`.
- ⚠️ الأرشيف يحتوي **مفتاح التشفير الرئيسي**؛ احفظه مشفّراً وخارج السيرفر.

## 9) الموصلات (اختياري)

```bash
# Minecraft (خادم عائلي تملكه): أنشئ جهاز نوع connector للطفل وانسخ الرمز
AMAN_PLAYERS="HamdanMC=<token>" node scripts/connectors/minecraft-log-forwarder.js /opt/minecraft/logs/latest.log
# Discord (بوت في خادم العائلة):
DISCORD_BOT_TOKEN=... AMAN_DISCORD_MAP="hamdan_discord=<token>" node scripts/connectors/discord-bot.js
```

## 10) الإزالة الكاملة
```bash
sudo systemctl disable --now aman-ai && sudo rm -rf /opt/aman-ai /etc/systemd/system/aman-ai.service /etc/cron.d/aman-ai-backup /etc/aman-ai.env
# البيانات: /var/lib/aman-ai و /var/backups/aman-ai (احذفها يدوياً إذا أردت)
```
