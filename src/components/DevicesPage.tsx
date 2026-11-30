"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { PatientPicker } from "./PatientPicker";
import { usePatients } from "./PatientContext";

type Device = {
  id: string;
  kind: string;
  label: string;
  status: string;
  last_sync_at: string | null;
  note: string | null;
};

const kinds = [
  { id: "freestyle_libre", label: "FreeStyle Libre" },
  { id: "dexcom_g6", label: "Dexcom G6" },
  { id: "dexcom_g7", label: "Dexcom G7" },
  { id: "other", label: "جهاز آخر" },
];

export function DevicesPage() {
  const { active } = usePatients();
  const [devices, setDevices] = useState<Device[]>([]);
  const [kind, setKind] = useState(kinds[0]!.id);
  const [label, setLabel] = useState("حساس سيف");
  const [csv, setCsv] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    if (!active) return;
    const data = await api<{ devices: Device[] }>(
      `/api/devices?patient_id=${active.id}`,
    );
    setDevices(data.devices);
    if (data.devices[0] && !deviceId) setDeviceId(data.devices[0].id);
  }

  useEffect(() => {
    void load().catch(() => setDevices([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  async function addDevice(e: FormEvent) {
    e.preventDefault();
    if (!active) return;
    setErr(null);
    await api("/api/devices", {
      method: "POST",
      body: JSON.stringify({
        patient_id: active.id,
        kind,
        label,
      }),
    });
    setMsg("تم تخصيص الجهاز للمصاب. الربط المباشر غير مكتمل — استخدم CSV.");
    await load();
  }

  async function importCsv(e: FormEvent) {
    e.preventDefault();
    if (!active) return;
    setErr(null);
    setMsg(null);
    try {
      const data = await api<{
        imported: number;
        skipped: number;
        source: string;
        total_parsed: number;
      }>("/api/import/csv", {
        method: "POST",
        body: JSON.stringify({
          patient_id: active.id,
          csv,
          device_id: deviceId || undefined,
        }),
      });
      setMsg(
        `تم استيراد ${data.imported} قراءة من ${data.total_parsed} (${data.source}). تخطي ${data.skipped}.`,
      );
      setCsv("");
      await load();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "فشل الاستيراد");
    }
  }

  function onFile(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsv(String(reader.result || ""));
    reader.readAsText(file);
  }

  return (
    <div className="page">
      <h1>ربط أجهزة قياس السكر</h1>
      <p className="lead">
        خصّص حساساً لكل مصاب (Libre / Dexcom). الربط المباشر لم يكتمل بعد —
        الإدخال اليدوي واستيراد CSV متاحان.
      </p>
      <PatientPicker />
      {msg && <p className="banner ok">{msg}</p>}
      {err && <p className="banner error">{err}</p>}

      <form className="form-block" onSubmit={addDevice}>
        <h2>تخصيص جهاز</h2>
        <label>
          النوع
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {kinds.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          الاسم المعروض
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
          />
        </label>
        <button className="btn primary" type="submit" disabled={!active}>
          حفظ التخصيص
        </button>
      </form>

      <ul className="list">
        {devices.map((d) => (
          <li key={d.id}>
            <strong>
              {d.label} · {kinds.find((k) => k.id === d.kind)?.label || d.kind}
            </strong>
            <span>
              الحالة: {d.status}
              {d.last_sync_at
                ? ` · آخر مزامنة: ${new Date(d.last_sync_at).toLocaleString("ar-AE", { timeZone: "Asia/Dubai" })}`
                : ""}
            </span>
            {d.note && <span>{d.note}</span>}
          </li>
        ))}
        {!devices.length && (
          <li>
            <span>لا أجهزة بعد لهذا المصاب.</span>
          </li>
        )}
      </ul>

      <form className="form-block" onSubmit={importCsv}>
        <h2>استيراد CSV</h2>
        <p className="hint">
          الصق محتوى التصدير من LibreLink / Dexcom Clarity أو ارفع الملف. راجع
          القراءات بعد الاستيراد.
        </p>
        {devices.length > 0 && (
          <label>
            ربط بجهاز
            <select
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
            >
              <option value="">بدون</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          ملف CSV
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={(e) => onFile(e.target.files?.[0] || null)}
          />
        </label>
        <label>
          أو الصق النص
          <textarea
            rows={8}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            placeholder={"Device Timestamp,Historic Glucose mg/dL\n30-11-2026 14:00,145"}
            required
          />
        </label>
        <button className="btn primary" type="submit" disabled={!active || !csv}>
          استيراد القراءات
        </button>
      </form>
    </div>
  );
}
