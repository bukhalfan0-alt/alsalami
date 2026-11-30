"use client";

import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { PatientPicker } from "./PatientPicker";
import { usePatients } from "./PatientContext";

type AlertRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  severity: string;
  reading_value: number | null;
  acknowledged: boolean;
  created_at: string;
};

type Settings = {
  high_enabled: boolean;
  low_enabled: boolean;
  gap_enabled: boolean;
  high_mgdl: number;
  low_mgdl: number;
  gap_minutes: number;
};

export function AlertsPage() {
  const { active } = usePatients();
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    if (!active) return;
    const data = await api<{ alerts: AlertRow[]; settings: Settings }>(
      `/api/alerts?patient_id=${active.id}`,
    );
    setAlerts(data.alerts);
    setSettings(data.settings);
  }

  useEffect(() => {
    void load().catch(() => {
      setAlerts([]);
      setSettings(null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    if (!active || !settings) return;
    await api("/api/alerts", {
      method: "POST",
      body: JSON.stringify({ patient_id: active.id, ...settings }),
    });
    setMsg("تم حفظ إعدادات التنبيه. إشعارات الهاتف الفعلية غير مكتملة.");
    await load();
  }

  async function ack(id: string) {
    await api("/api/alerts", {
      method: "POST",
      body: JSON.stringify({ acknowledge_id: id }),
    });
    await load();
  }

  return (
    <div className="page">
      <h1>التنبيهات</h1>
      <p className="lead">
        تنبيهات داخل التطبيق للارتفاع والانخفاض وانقطاع البيانات. لا يجوز
        الاعتماد عليها بديلاً عن تنبيهات الحساس الأصلية على الآيفون والأندرويد.
      </p>
      <PatientPicker />
      {msg && <p className="banner ok">{msg}</p>}

      {settings && (
        <form className="form-block" onSubmit={saveSettings}>
          <h2>إعدادات المصاب</h2>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.high_enabled}
              onChange={(e) =>
                setSettings({ ...settings, high_enabled: e.target.checked })
              }
            />
            تنبيه الارتفاع
          </label>
          <label>
            حد الارتفاع (mg/dL)
            <input
              type="number"
              value={settings.high_mgdl}
              onChange={(e) =>
                setSettings({ ...settings, high_mgdl: Number(e.target.value) })
              }
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.low_enabled}
              onChange={(e) =>
                setSettings({ ...settings, low_enabled: e.target.checked })
              }
            />
            تنبيه الانخفاض
          </label>
          <label>
            حد الانخفاض (mg/dL)
            <input
              type="number"
              value={settings.low_mgdl}
              onChange={(e) =>
                setSettings({ ...settings, low_mgdl: Number(e.target.value) })
              }
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.gap_enabled}
              onChange={(e) =>
                setSettings({ ...settings, gap_enabled: e.target.checked })
              }
            />
            تنبيه انقطاع البيانات
          </label>
          <label>
            دقائق بدون قراءة
            <input
              type="number"
              value={settings.gap_minutes}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  gap_minutes: Number(e.target.value),
                })
              }
            />
          </label>
          <button className="btn primary" type="submit">
            حفظ الإعدادات
          </button>
        </form>
      )}

      <section className="form-block">
        <h2>مركز التنبيهات</h2>
        <ul className="list">
          {alerts.map((a) => (
            <li key={a.id} className={`alert-item sev-${a.severity}`}>
              <strong>{a.title}</strong>
              <span>{a.body}</span>
              <time>
                {new Date(a.created_at).toLocaleString("ar-AE", {
                  timeZone: "Asia/Dubai",
                })}
                {a.acknowledged ? " · تم الاطلاع" : ""}
              </time>
              {!a.acknowledged && (
                <button
                  type="button"
                  className="btn tiny"
                  onClick={() => void ack(a.id)}
                >
                  تم
                </button>
              )}
            </li>
          ))}
          {!alerts.length && (
            <li>
              <span>لا تنبيهات حالياً.</span>
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
