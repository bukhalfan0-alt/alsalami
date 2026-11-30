"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import type { Lab } from "@/lib/types";
import { PatientPicker } from "./PatientPicker";
import { usePatients } from "./PatientContext";

export function LabsPage() {
  const { active } = usePatients();
  const [labs, setLabs] = useState<Lab[]>([]);
  const [testName, setTestName] = useState("HbA1c");
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState("%");
  const [rawReport, setRawReport] = useState("");
  const [candidates, setCandidates] = useState<
    { test_name: string; value: string; unit: string }[]
  >([]);

  async function load() {
    if (!active) return;
    const data = await api<{ labs: Lab[] }>(
      `/api/labs?patient_id=${active.id}`,
    );
    setLabs(data.labs);
  }

  useEffect(() => {
    void load().catch(() => setLabs([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  const comparisons = useMemo(() => {
    const byName = new Map<string, Lab[]>();
    for (const lab of labs) {
      const list = byName.get(lab.test_name) || [];
      list.push(lab);
      byName.set(lab.test_name, list);
    }
    return [...byName.entries()].map(([name, items]) => ({
      name,
      newest: items[0],
      previous: items[1],
    }));
  }, [labs]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!active) return;
    await api("/api/labs", {
      method: "POST",
      body: JSON.stringify({
        patient_id: active.id,
        test_name: testName,
        value,
        unit: unit || undefined,
      }),
    });
    setValue("");
    await load();
  }

  function extractFromText() {
    const found: { test_name: string; value: string; unit: string }[] = [];
    const hba = rawReport.match(/HbA1c\s*[:=]?\s*([0-9]+(?:\.[0-9]+)?)\s*%?/i);
    if (hba) found.push({ test_name: "HbA1c", value: hba[1]!, unit: "%" });
    const cp = rawReport.match(
      /C[- ]?Peptide\s*[:=]?\s*([0-9]+(?:\.[0-9]+)?)/i,
    );
    if (cp) found.push({ test_name: "C-Peptide", value: cp[1]!, unit: "ng/mL" });
    setCandidates(found);
  }

  async function confirmCandidate(c: {
    test_name: string;
    value: string;
    unit: string;
  }) {
    if (!active) return;
    await api("/api/labs", {
      method: "POST",
      body: JSON.stringify({
        patient_id: active.id,
        test_name: c.test_name,
        value: c.value,
        unit: c.unit,
      }),
    });
    setCandidates((prev) => prev.filter((x) => x !== c));
    await load();
  }

  return (
    <div className="page">
      <h1>الملف الطبي والتحاليل</h1>
      <p className="lead">
        ملف مستقل لكل مصاب مع مقارنة تاريخية. راجع النتائج المستخرجة قبل الحفظ.
      </p>
      <PatientPicker />

      <section className="compare">
        <h2>مقارنة التحاليل</h2>
        <div className="table">
          <div className="tr head">
            <span>الفحص</span>
            <span>السابق</span>
            <span>الجديد</span>
          </div>
          {comparisons.map((c) => (
            <div className="tr" key={c.name}>
              <span>{c.name}</span>
              <span>{c.previous ? `${c.previous.value}${c.previous.unit ? ` ${c.previous.unit}` : ""}` : "—"}</span>
              <span>{c.newest ? `${c.newest.value}${c.newest.unit ? ` ${c.newest.unit}` : ""}` : "—"}</span>
            </div>
          ))}
        </div>
      </section>

      <form className="form-block" onSubmit={onSubmit}>
        <h2>إضافة نتيجة</h2>
        <label>
          اسم الفحص
          <input
            value={testName}
            onChange={(e) => setTestName(e.target.value)}
            required
          />
        </label>
        <div className="row-2">
          <label>
            القيمة
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
          </label>
          <label>
            الوحدة
            <input value={unit} onChange={(e) => setUnit(e.target.value)} />
          </label>
        </div>
        <button className="btn primary" type="submit" disabled={!active}>
          حفظ النتيجة
        </button>
      </form>

      <section className="form-block">
        <h2>استخراج من نص التقرير</h2>
        <p className="hint">جزئي — الصق نص التقرير ثم أكّد النتائج المرشحة.</p>
        <textarea
          rows={4}
          value={rawReport}
          onChange={(e) => setRawReport(e.target.value)}
          placeholder="مثال: HbA1c: 7.1%  C-Peptide: 0.7"
        />
        <button className="btn ghost" type="button" onClick={extractFromText}>
          استخراج مرشّح
        </button>
        <ul className="list">
          {candidates.map((c, i) => (
            <li key={`${c.test_name}-${i}`}>
              <strong>
                {c.test_name}: {c.value} {c.unit}
              </strong>
              <button
                type="button"
                className="btn tiny"
                onClick={() => void confirmCandidate(c)}
              >
                تأكيد الحفظ
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
