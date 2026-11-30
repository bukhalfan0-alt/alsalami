"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { Meal } from "@/lib/types";
import { PatientPicker } from "./PatientPicker";
import { usePatients } from "./PatientContext";

export function MealsPage() {
  const { active } = usePatients();
  const [meals, setMeals] = useState<Meal[]>([]);
  const [title, setTitle] = useState("");
  const [carbs, setCarbs] = useState("");
  const [calories, setCalories] = useState("");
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

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!active) return;
    await api("/api/meals", {
      method: "POST",
      body: JSON.stringify({
        patient_id: active.id,
        title,
        carbs_g: carbs ? Number(carbs) : undefined,
        calories: calories ? Number(calories) : undefined,
      }),
    });
    setTitle("");
    setCarbs("");
    setCalories("");
    setMsg("تم حفظ الوجبة. تقدير الكربوهيدرات يعتمد على البيانات المدخلة.");
    await load();
  }

  return (
    <div className="page">
      <h1>الوجبات والكربوهيدرات</h1>
      <p className="lead">
        سجّل الوجبات مع الوزن أو الملصق الغذائي لتحسين تقدير الكربوهيدرات.
        التعرف على صور الطعام وظيفة مستهدفة لاحقاً.
      </p>
      <PatientPicker />
      {msg && <p className="banner ok">{msg}</p>}

      <form className="form-block" onSubmit={onSubmit}>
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
