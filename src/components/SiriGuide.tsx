"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { LiveClock } from "./LiveClock";

type SiriPayload = {
  siri_token: string;
  timezone: string;
  endpoints: {
    today: string;
    addNote: string;
    addAppointment: string;
  };
};

export function SiriGuide() {
  const [data, setData] = useState<SiriPayload | null>(null);
  const [origin, setOrigin] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [speakPreview, setSpeakPreview] = useState("");

  async function load() {
    const payload = await api<SiriPayload>("/api/siri", { method: "PUT" });
    setData(payload);
  }

  useEffect(() => {
    setOrigin(window.location.origin);
    load().catch((err: Error) => setError(err.message));
  }, []);

  async function rotate() {
    setError("");
    setMessage("");
    try {
      const res = await api<{ siri_token: string }>("/api/siri", {
        method: "POST",
        body: JSON.stringify({ action: "rotate_token" }),
      });
      setMessage("تم توليد رمز سيري جديد. حدّث الاختصارات بالرمز الجديد.");
      await load();
      void res;
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر التدوير");
    }
  }

  async function previewToday() {
    if (!data) return;
    const res = await api<{ speak: string }>(
      `/api/siri?action=today&token=${encodeURIComponent(data.siri_token)}`,
    );
    setSpeakPreview(res.speak);
  }

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    setMessage("تم النسخ");
  }

  const todayUrl = data ? `${origin}${data.endpoints.today}` : "";
  const noteUrl = data
    ? `${origin}/api/siri?action=note&token=${data.siri_token}&text=`
    : "";

  return (
    <div className="section">
      <div className="panel" style={{ marginBottom: "1.2rem" }}>
        <LiveClock compact />
      </div>
      <h2>سيري والاختصارات</h2>
      <p className="lead">
        اربط سيري بتطبيق مذكّر عبر اختصارات آبل: اسأل عن اليوم، احفظ ملاحظة، أو
        سجّل موعداً بصوتك.
      </p>

      {message ? <div className="banner ok">{message}</div> : null}
      {error ? <div className="banner error">{error}</div> : null}

      <div className="panel" style={{ marginBottom: "1rem" }}>
        <h2 style={{ fontSize: "1.05rem" }}>رمز سيري الشخصي</h2>
        <p className="muted">
          لا تشارك هذا الرمز. يُستخدم فقط في اختصاراتك على الآيفون.
        </p>
        <code className="code-block">{data?.siri_token || "…"}</code>
        <div className="cta-row" style={{ marginTop: "0.8rem" }}>
          <button
            type="button"
            className="btn ghost"
            disabled={!data}
            onClick={() => data && void copy(data.siri_token)}
          >
            نسخ الرمز
          </button>
          <button type="button" className="btn danger" onClick={() => void rotate()}>
            تدوير الرمز
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!data}
            onClick={() => void previewToday()}
          >
            معاينة ملخص اليوم
          </button>
        </div>
        {speakPreview ? (
          <div className="banner info" style={{ marginTop: "0.9rem" }}>
            {speakPreview}
          </div>
        ) : null}
      </div>

      <div className="panel" style={{ marginBottom: "1rem" }}>
        <h2 style={{ fontSize: "1.05rem" }}>اختصار: ماذا لدي اليوم؟</h2>
        <ol className="steps">
          <li>افتح تطبيق الاختصارات على الآيفون.</li>
          <li>أنشئ اختصاراً جديداً باسم «مذكّر اليوم».</li>
          <li>أضف إجراء «الحصول على محتويات الرابط» والصق الرابط أدناه.</li>
          <li>أضف «التحدث بالنص» واختر الحقل <code>speak</code> من النتيجة.</li>
          <li>من إعدادات الاختصار فعّل «الإضافة إلى سيري» وقل جملة مثل: «مذكّر اليوم».</li>
        </ol>
        <code className="code-block">{todayUrl || "…"}</code>
        <div className="cta-row" style={{ marginTop: "0.8rem" }}>
          <button
            type="button"
            className="btn ghost"
            disabled={!todayUrl}
            onClick={() => void copy(todayUrl)}
          >
            نسخ رابط اليوم
          </button>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: "1rem" }}>
        <h2 style={{ fontSize: "1.05rem" }}>اختصار: احفظ ملاحظة</h2>
        <ol className="steps">
          <li>أنشئ اختصاراً باسم «ملاحظة لمذكّر».</li>
          <li>أضف «إملاء نص» ثم «الحصول على محتويات الرابط» بطريقة POST.</li>
          <li>
            استخدم الرابط مع نصك، أو أرسل JSON:
            <code className="code-block">{`{"action":"note","token":"${data?.siri_token || "TOKEN"}","text":"نص الملاحظة"}`}</code>
          </li>
          <li>فعّل سيري بجملة مثل: «احفظ ملاحظة في مذكّر».</li>
        </ol>
        <code className="code-block">{noteUrl ? `${noteUrl}نص_الملاحظة` : "…"}</code>
      </div>

      <div className="panel">
        <h2 style={{ fontSize: "1.05rem" }}>اختصار: موعد جديد</h2>
        <p className="muted">
          أرسل JSON إلى <code>/api/siri</code> بهذا الشكل (الوقت بصيغة ISO):
        </p>
        <code className="code-block">{`{
  "action": "appointment",
  "token": "${data?.siri_token || "TOKEN"}",
  "title": "اجتماع الفريق",
  "starts_at": "2026-12-04T15:30:00+04:00",
  "remind_minutes": 15
}`}</code>
        <p className="muted" style={{ marginTop: "0.8rem" }}>
          سيري سيردّ بنص جاهز للنطق في الحقل <code>speak</code>.
        </p>
      </div>
    </div>
  );
}
