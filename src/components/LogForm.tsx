"use client";

import { FormEvent, useState } from "react";
import { api } from "@/lib/api-client";
import { PatientPicker } from "./PatientPicker";
import { usePatients } from "./PatientContext";

const activityKinds = [
  { id: "insulin_rapid", label: "أنسولين سريع", unit: "وحدة" },
  { id: "insulin_long", label: "أنسولين طويل", unit: "وحدة" },
  { id: "ketone", label: "كيتون", unit: "mmol/L" },
  { id: "water", label: "ماء", unit: "لتر" },
  { id: "activity", label: "نشاط", unit: "دقيقة" },
  { id: "sleep", label: "نوم", unit: "ساعة" },
  { id: "weight", label: "وزن", unit: "كغ" },
  { id: "height", label: "طول", unit: "سم" },
  { id: "temp", label: "حرارة", unit: "°C" },
  { id: "hypo_carbs", label: "كربوهيدرات لعلاج الهبوط", unit: "غ" },
];

export function LogForm() {
  const { active } = usePatients();
  const [glucose, setGlucose] = useState("");
  const [note, setNote] = useState("");
  const [kind, setKind] = useState(activityKinds[0]!.id);
  const [actValue, setActValue] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function saveGlucose(e: FormEvent) {
    e.preventDefault();
    if (!active) return;
    setErr(null);
    setMsg(null);
    try {
      await api("/api/readings", {
        method: "POST",
        body: JSON.stringify({
          patient_id: active.id,
          value_mgdl: Number(glucose),
          note: note || undefined,
        }),
      });
      setGlucose("");
      setNote("");
      setMsg("تم حفظ قراءة السكر.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "فشل الحفظ");
    }
  }

  async function saveActivity(e: FormEvent) {
    e.preventDefault();
    if (!active) return;
    setErr(null);
    setMsg(null);
    const meta = activityKinds.find((k) => k.id === kind)!;
    try {
      await api("/api/activities", {
        method: "POST",
        body: JSON.stringify({
          patient_id: active.id,
          kind,
          value: actValue ? Number(actValue) : undefined,
          unit: meta.unit,
        }),
      });
      setActValue("");
      setMsg(`تم تسجيل ${meta.label}.`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "فشل الحفظ");
    }
  }

  return (
    <div className="page">
      <h1>تسجيل يومي</h1>
      <p className="lead">
        سجّل السكر والكيتون والأنسولين والماء والنشاط والنوم والوزن.
      </p>
      <PatientPicker />
      {msg && <p className="banner ok">{msg}</p>}
      {err && <p className="banner error">{err}</p>}

      <form className="form-block" onSubmit={saveGlucose}>
        <h2>قراءة السكر</h2>
        <label>
          القيمة (mg/dL)
          <input
            inputMode="numeric"
            value={glucose}
            onChange={(e) => setGlucose(e.target.value)}
            required
            min={20}
            max={600}
          />
        </label>
        <label>
          ملاحظة
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="btn primary" type="submit" disabled={!active}>
          حفظ القراءة
        </button>
      </form>

      <form className="form-block" onSubmit={saveActivity}>
        <h2>نشاط / أنسولين / مؤشرات</h2>
        <label>
          النوع
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {activityKinds.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          القيمة ({activityKinds.find((k) => k.id === kind)?.unit})
          <input
            inputMode="decimal"
            value={actValue}
            onChange={(e) => setActValue(e.target.value)}
            required
          />
        </label>
        <button className="btn primary" type="submit" disabled={!active}>
          حفظ
        </button>
      </form>
    </div>
  );
}
