"use client";

export function DeployPage() {
  return (
    <div className="page">
      <h1>النشر والنطاق</h1>
      <p className="lead">
        التشغيل المستهدف على سيرفر خاص وربطه بنطاق مثل{" "}
        <strong>uaehi.me</strong>، ثم دراسة تطبيقات الهاتف لاحقاً.
      </p>

      <section className="form-block">
        <h2>استضافة Cursor (الأسرع الآن)</h2>
        <ol className="plain-list numbered">
          <li>
            افتح Cloud Agent من مستودع{" "}
            <code>bukhalfan0-alt/alsalami</code> واطلب: «انشر Glucose AI».
          </li>
          <li>اختر الرؤية Private لأن البيانات طبية عائلية.</li>
          <li>
            المنصة توفّر Postgres تلقائياً عبر{" "}
            <code>cursor-app.json</code> وتطبّق ملفات{" "}
            <code>migrations/</code>.
          </li>
        </ol>
      </section>

      <section className="form-block">
        <h2>الربط لاحقاً بـ uaehi.me</h2>
        <ol className="plain-list numbered">
          <li>انشر التطبيق أولاً واحصل على رابط الاستضافة.</li>
          <li>
            في DNS لنطاقك أضف CNAME (أو ALIAS) من{" "}
            <code>glucose.uaehi.me</code> إلى نطاق الاستضافة.
          </li>
          <li>فعّل HTTPS على المزود بعد انتشار DNS.</li>
          <li>
            خطّة لاحقة: نسخ احتياطي مجدول، فحص ثغرات، ومثبت آمن قبل الاعتماد
            اليومي.
          </li>
        </ol>
        <p className="hint">
          لم يتم تعديل سيرفرك الخاص من هذه الجلسة. الربط الفعلي لـ uaehi.me
          يحتاج وصول DNS/الاستضافة من حسابك.
        </p>
      </section>

      <section className="form-block">
        <h2>الحماية</h2>
        <ul className="plain-list">
          <li>عزل السجلات لكل مصاب تحت حساب المالك.</li>
          <li>تطبيق Private يعتمد تسجيل دخول Cursor.</li>
          <li>تصدير JSON من صفحة النسخ الاحتياطي.</li>
          <li>
            إشعارات الهاتف وربط الحساس المباشر ما زالا قيد التطوير — اعتمد على
            تنبيهات الحساس الأصلية.
          </li>
        </ul>
      </section>
    </div>
  );
}
