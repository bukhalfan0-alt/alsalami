"use client";

import { useState } from "react";

export function BackupPage() {
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const res = await fetch("/api/backup", { cache: "no-store" });
      if (!res.ok) throw new Error("فشل التصدير");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `glucose-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <h1>النسخ الاحتياطي والحماية</h1>
      <p className="lead">
        صدّر نسخة محلية من سجلات عائلتك بصيغة JSON. الاتصال مشفّر على الاستضافة،
        والحسابات محمية بتسجيل دخول Cursor للتطبيق الخاص.
      </p>
      <button
        type="button"
        className="btn primary"
        onClick={() => void download()}
        disabled={busy}
      >
        {busy ? "جاري التصدير…" : "تنزيل نسخة احتياطية"}
      </button>
      <ul className="plain-list">
        <li>ربط الحساسات (Libre / Dexcom) مخطط ولم يكتمل بعد — الإدخال اليدوي متاح.</li>
        <li>إشعارات الهاتف مخطط لها ولا يجوز الاعتماد عليها بدل تنبيهات الحساس.</li>
        <li>النشر المستهدف لاحقاً على نطاقك الخاص (مثل uaehi.me) بعد الفحص الأمني.</li>
      </ul>
    </div>
  );
}
