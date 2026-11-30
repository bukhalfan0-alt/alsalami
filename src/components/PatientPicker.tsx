"use client";

import { usePatients } from "./PatientContext";

export function PatientPicker() {
  const { patients, active, setActiveId, loading } = usePatients();
  if (loading) return <div className="picker muted">جاري التحميل…</div>;
  if (!patients.length) return null;

  return (
    <div className="picker" role="group" aria-label="اختيار المصاب">
      {patients.map((p) => (
        <button
          key={p.id}
          type="button"
          className={active?.id === p.id ? "chip active" : "chip"}
          onClick={() => setActiveId(p.id)}
        >
          <span className="chip-name">{p.name}</span>
          <span className="chip-meta">{p.relation}</span>
        </button>
      ))}
    </div>
  );
}
