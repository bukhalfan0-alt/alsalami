"use client";

export function DeployPage() {
  return (
    <div className="page">
      <h1>النشر على السيرفر</h1>
      <p className="lead">
        التطبيق جاهز للتشغيل على سيرفرك وربطه لاحقاً بـ{" "}
        <strong>uaehi.me</strong>.
      </p>

      <section className="form-block">
        <h2>تشغيل Docker على السيرفر</h2>
        <ol className="plain-list numbered">
          <li>
            انسخ المستودع إلى السيرفر:
            <pre className="code-block" dir="ltr">{`git clone https://github.com/bukhalfan0-alt/alsalami.git
cd alsalami`}</pre>
          </li>
          <li>
            أنشئ ملف البيئة:
            <pre className="code-block" dir="ltr">{`cp .env.example .env
# عدّل POSTGRES_PASSWORD و FAMILY_ACCESS_KEY`}</pre>
          </li>
          <li>
            شغّل:
            <pre className="code-block" dir="ltr">{`docker compose up -d --build`}</pre>
          </li>
          <li>
            افتح <code>http://SERVERip:3000/login</code> بمفتاح العائلة.
          </li>
        </ol>
      </section>

      <section className="form-block">
        <h2>ربط glucose.uaehi.me</h2>
        <ol className="plain-list numbered">
          <li>
            في DNS أضف سجل A (أو CNAME) لـ <code>glucose.uaehi.me</code> إلى
            عنوان السيرفر.
          </li>
          <li>
            فعّل Caddy في <code>docker-compose.yml</code> واستخدم الملف{" "}
            <code>Caddyfile</code> الجاهز لـ HTTPS تلقائي.
          </li>
          <li>تأكد أن المنفذين 80 و 443 مفتوحان على الجدار الناري.</li>
        </ol>
      </section>

      <section className="form-block">
        <h2>استضافة Cursor (بديل)</h2>
        <p className="hint">
          افتح Cloud Agent من مستودع <code>alsalami</code> واطلب «انشر Glucose
          AI» واختر Private. هذه الجلسة بدأت بدون مستودع فلا تستطيع النشر من
          هنا.
        </p>
      </section>

      <section className="form-block">
        <h2>الحماية</h2>
        <ul className="plain-list">
          <li>
            <code>FAMILY_ACCESS_KEY</code> يحمي التطبيق على النطاق العام.
          </li>
          <li>السجلات معزولة لكل مصاب داخل حساب العائلة.</li>
          <li>نسخ احتياطي JSON من صفحة النسخ.</li>
          <li>
            تنبيهات المتصفح متاحة — لا تغني عن تنبيهات الحساس الأصلية.
          </li>
        </ul>
      </section>
    </div>
  );
}
