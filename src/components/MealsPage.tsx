"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { Meal } from "@/lib/types";
import { PatientPicker } from "./PatientPicker";
import { usePatients } from "./PatientContext";

function estimateCarbs(input: {
  title: string;
  weightG?: number;
  labelCarbsPer100?: number;
}): number | null {
  if (input.labelCarbsPer100 != null && input.weightG != null) {
    return Math.round((input.labelCarbsPer100 * input.weightG) / 1000) / 10;
  }
  const t = input.title.toLowerCase();
  // Heuristic hints only — user should confirm
  if (t.includes("رز") || t.includes("أرز") || t.includes("rice")) return 45;
  if (t.includes("خبز") || t.includes("bread")) return 30;
  if (t.includes("تفاح") || t.includes("apple")) return 18;
  if (t.includes("عصير") || t.includes("juice")) return 25;
  return null;
}

export function MealsPage() {
  const { active } = usePatients();
  const [meals, setMeals] = useState<Meal[]>([]);
  const [title, setTitle] = useState("");
  const [carbs, setCarbs] = useState("");
  const [calories, setCalories] = useState("");
  const [weightG, setWeightG] = useState("");
  const [labelPer100, setLabelPer100] = useState("");
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    if (!active) return;
    const data = await api<{ meals: Meal[] }>(
      `/api/meals?patient_id=${active.id}`,
    );
    setMeals(data.meals);
  }

  useEffect(() => {
    void load().catch(() => setMeals([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  function applyEstimate() {
    const estimated = estimateCarbs({
      title,
      weightG: weightG ? Number(weightG) : undefined,
      labelCarbsPer100: labelPer100 ? Number(labelPer100) : undefined,
    });
    if (estimated != null) {
      setCarbs(String(estimated));
      setMsg(
        "تم اقتراح الكربوهيدرات من الوزن/الملصق أو الاسم. راجع الرقم قبل الحفظ. التعرف البصري الكامل مستهدف لاحقاً.",
      );
    } else {
      setMsg("أدخل وزن الوجبة ونسبة الكربوهيدرات لكل 100غ من الملصق لتحسين التقدير.");
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!active) return;
    const noteParts = [
      photoName ? `صورة: ${photoName}` : null,
      weightG ? `وزن ${weightG}غ` : null,
      labelPer100 ? `ملصق ${labelPer100}غ/100غ` : null,
    ].filter(Boolean);
    await api("/api/meals", {
      method: "POST",
      body: JSON.stringify({
        patient_id: active.id,
        title,
        carbs_g: carbs ? Number(carbs) : undefined,
        calories: calories ? Number(calories) : undefined,
        note: noteParts.length ? noteParts.join(" · ") : undefined,
      }),
    });
    setTitle("");
    setCarbs("");
    setCalories("");
    setWeightG("");
    setLabelPer100("");
    setPhotoName(null);
    setMsg("تم حفظ الوجبة.");
    await load();
  }

  return (
    <div className="page">
      <h1>الوجبات والكربوهيدرات</h1>
      <p className="lead">
        صوّر الوجبة (اختياري) وأدخل الوزن أو الملصق الغذائي لتحسين تقدير
        الكربوهيدرات. التعرف الآلي على أنواع الطعام ما زال مستهدفاً.
      </p>
      <PatientPicker />
      {msg && <p className="banner ok">{msg}</p>}

      <form className="form-block" onSubmit={onSubmit}>
        <label>
          صورة الوجبة
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setPhotoName(file ? file.name : null);
              if (file && !title) {
                setTitle(`وجبة من صورة — ${file.name.replace(/\.[^.]+$/, "")}`);
              }
            }}
          />
        </label>
        {photoName && <p className="hint">تم اختيار: {photoName}</p>}
        <label>
          وصف الوجبة
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="مثال: غداء — أرز ودجاج"
          />
        </label>
        <div className="row-2">
          <label>
            وزن الوجبة (غ)
            <input
              inputMode="decimal"
              value={weightG}
              onChange={(e) => setWeightG(e.target.value)}
            />
          </label>
          <label>
            كربوهيدرات الملصق لكل 100غ
            <input
              inputMode="decimal"
              value={labelPer100}
              onChange={(e) => setLabelPer100(e.target.value)}
            />
          </label>
        </div>
        <button className="btn ghost" type="button" onClick={applyEstimate}>
          اقترح الكربوهيدرات
        </button>
        <div className="row-2">
          <label>
            كربوهيدرات (غ)
            <input
              inputMode="decimal"
              value={carbs}
              onChange={(e) => setCarbs(e.target.value)}
            />
          </label>
          <label>
            سعرات
            <input
              inputMode="numeric"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
          </label>
        </div>
        <button className="btn primary" type="submit" disabled={!active}>
          حفظ الوجبة
        </button>
      </form>

      <ul className="list">
        {meals.map((m) => (
          <li key={m.id}>
            <strong>{m.title}</strong>
            <span>
              {m.carbs_g != null ? `${m.carbs_g}غ كربوهيدرات` : "بدون كربوهيدرات"}
              {m.calories != null ? ` · ${m.calories} سعرة` : ""}
              {m.note ? ` · ${m.note}` : ""}
            </span>
            <time>
              {new Date(m.recorded_at).toLocaleString("ar-AE", {
                timeZone: "Asia/Dubai",
              })}
            </time>
          </li>
        ))}
      </ul>
    </div>
  );
}
