"use client";

import { FormEvent, useState } from "react";
import { api } from "@/lib/api-client";
import { PatientPicker } from "./PatientPicker";
import { usePatients } from "./PatientContext";

export function AiPage() {
  const { active } = usePatients();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask(e?: FormEvent) {
    e?.preventDefault();
    if (!active) return;
    setBusy(true);
    try {
      const data = await api<{ answer: string }>("/api/ai", {
        method: "POST",
        body: JSON.stringify({
          patient_id: active.id,
          question: question || undefined,
        }),
      });
      setAnswer(data.answer);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <h1>المساعد الذكي بالعربية</h1>
      <p className="lead">
        تحليل الاتجاهات وتلخيص القراءات وتحديد المعلومات الناقصة للطبيب. تكامل
        محلي أولي — لا يغيّر الجرعات ولا يصف علاجاً تلقائياً.
      </p>
      <PatientPicker />

      <form className="form-block" onSubmit={ask}>
        <label>
          سؤالك (اختياري)
          <textarea
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="مثال: ما الذي ينقص في ملخص للطبيب؟"
          />
        </label>
        <button className="btn primary" type="submit" disabled={!active || busy}>
          {busy ? "جاري التحليل…" : "إنشاء ملخص"}
        </button>
      </form>

      {answer && (
        <pre className="ai-answer" dir="rtl">
          {answer}
        </pre>
      )}
    </div>
  );
}
