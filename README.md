# Glucose AI

منصة عائلية عربية لمتابعة السكري — قراءات، وجبات، تحاليل، أجهزة CSV، تنبيهات، ومساعد محلي.

## تطوير محلي

```bash
npm install
env -u DATABASE_URL npm run dev -- --webpack
```

## تشغيل على السيرفر (Docker)

```bash
cp .env.example .env
# عدّل POSTGRES_PASSWORD و FAMILY_ACCESS_KEY
docker compose up -d --build
```

ثم افتح `/login` بمفتاح العائلة. لربط `glucose.uaehi.me` راجع صفحة **نشر** داخل التطبيق وملف `Caddyfile`.

## ملاحظة طبية

لا يغيّر الجرعات ولا يصف علاجاً، ولا يغني عن تنبيهات الحساس الأصلية.
