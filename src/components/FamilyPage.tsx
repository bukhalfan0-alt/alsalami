"use client";

import { FormEvent, useState } from "react";
import { api } from "@/lib/api-client";
import type { Patient } from "@/lib/types";
import { usePatients } from "./PatientContext";

export function FamilyPage() {
  const { patients, refresh, viewerName } = usePatients();
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("مصاب");
  const [mode, setMode] = useState<"adult" | "kids">("adult");
  const [avatar, setAvatar] = useState("child");
  const [msg, setMsg] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    await api<{ patient: Patient }>("/api/patients", {
      method: "POST",
      body: JSON.stringify({ name, relation, mode, avatar }),
    });
    setName("");
    setMsg("تمت إضافة المصاب مع عزل سجلاته الطبية.");
    await refresh();
  }

  return (
    <div className="page">
      <h1>إدارة العائلة والصلاحيات</h1>
      <p className="lead">
        أضف عدة مصابين ومقدمي رعاية. السجلات معزولة لكل شخص تحت حسابك
        {viewerName ? ` (${viewerName})` : ""}.
      </p>
      {msg && <p className="banner ok">{msg}</p>}

      <ul className="list family-list">
        {patients.map((p) => (
          <li key={p.id}>
            <strong>{p.name}</strong>
            <span>
              {p.relation} · {p.mode === "kids" ? "واجهة أطفال" : "كبار"} · هدف{" "}
              {p.target_low}–{p.target_high}
            </span>
          </li>
        ))}
      </ul>

      <form className="form-block" onSubmit={onSubmit}>
        <h2>إضافة مصاب</h2>
        <label>
          الاسم
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label>
          العلاقة
          <input
            value={relation}
            onChange={(e) => setRelation(e.target.value)}
          />
        </label>
        <label>
          الواجهة
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as "adult" | "kids")}
          >
            <option value="adult">كبار</option>
            <option value="kids">أطفال</option>
          </select>
        </label>
        <label>
          الشخصية
          <select value={avatar} onChange={(e) => setAvatar(e.target.value)}>
            <option value="child">طفل</option>
            <option value="camel">جمل</option>
            <option value="falcon">صقر</option>
            <option value="adult">بالغ</option>
          </select>
        </label>
        <button className="btn primary" type="submit">
          إضافة
        </button>
      </form>
    </div>
  );
}
