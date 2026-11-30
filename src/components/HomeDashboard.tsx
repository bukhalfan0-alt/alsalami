"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import {
  glucoseStatus,
  trendColor,
  trendFromReadings,
  trendLabel,
  type Reading,
} from "@/lib/types";
import { AlertBanner } from "./AlertBanner";
import { PatientPicker } from "./PatientPicker";
import { usePatients } from "./PatientContext";

function avg(values: number[]) {
  if (!values.length) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

function withinHours(readings: Reading[], hours: number) {
  const cutoff = Date.now() - hours * 60 * 60 * 1000;
  return readings.filter((r) => new Date(r.recorded_at).getTime() >= cutoff);
}

export function HomeDashboard() {
  const { active, loading, error, viewerName } = usePatients();
  const [readings, setReadings] = useState<Reading[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setBusy(true);
    api<{ readings: Reading[] }>(
      `/api/readings?patient_id=${active.id}&days=30`,
    )
      .then((data) => {
        if (!cancelled) setReadings(data.readings);
      })
      .catch(() => {
        if (!cancelled) setReadings([]);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  const values = readings.map((r) => r.value_mgdl);
  const trend = trendFromReadings(values);
  const latest = readings[0];
  const status =
    latest && active
      ? glucoseStatus(latest.value_mgdl, active.target_low, active.target_high)
      : null;

  const d1 = avg(withinHours(readings, 24).map((r) => r.value_mgdl));
  const d7 = avg(
    readings
      .filter(
        (r) =>
          new Date(r.recorded_at).getTime() >=
          Date.now() - 7 * 24 * 60 * 60 * 1000,
      )
      .map((r) => r.value_mgdl),
  );
  const d30 = avg(values);

  return (
    <div className="page home-page">
      <section className="hero-panel">
        <div className="hero-copy">
          <p className="eyebrow">مرحباً{viewerName ? ` ${viewerName}` : ""}</p>
          <h1 className="hero-brand">Glucose AI</h1>
          <p className="hero-lead">
            تابع السكر والوجبات والتحاليل والأنسولين في مكان واحد — بالعربية
            ولملف مستقل لكل مصاب.
          </p>
          <div className="cta-row">
            <Link href="/log" className="btn primary">
              تسجيل قراءة
            </Link>
            <Link href="/ai" className="btn ghost">
              ملخص الذكاء الاصطناعي
            </Link>
          </div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="orbit" />
          <div className="pulse-ring" />
        </div>
      </section>

      <PatientPicker />
      <AlertBanner />

      {error && <p className="banner error">{error}</p>}
      {(loading || busy) && !latest && (
        <p className="muted center">جاري تحميل القراءات…</p>
      )}

      {active && latest && (
        <section className="reading-block">
          <div className="reading-main">
            <p className="reading-label">آخر قراءة — {active.name}</p>
            <p
              className={`reading-value status-${status}`}
              style={{ ["--trend" as string]: trendColor(trend) }}
            >
              {latest.value_mgdl}
              <span className="unit">mg/dL</span>
              <span className="trend-arrow" aria-label={trendLabel(trend)}>
                {trend === "up" ? "↗" : trend === "down" ? "↘" : trend === "stable" ? "→" : "·"}
              </span>
            </p>
            <div className="trend-pills" role="list">
              <span
                role="listitem"
                className={trend === "up" ? "pill up on" : "pill up"}
              >
                ارتفاع
              </span>
              <span
                role="listitem"
                className={trend === "down" ? "pill down on" : "pill down"}
              >
                هبوط
              </span>
              <span
                role="listitem"
                className={trend === "stable" ? "pill stable on" : "pill stable"}
              >
                مستقر
              </span>
            </div>
            <p className="hint">
              استقرار الاتجاه لا يعني أن مستوى السكر طبيعي. النطاق المستهدف:{" "}
              {active.target_low}–{active.target_high} mg/dL
            </p>
          </div>

          <div className="summary-grid">
            <div className="stat">
              <span className="stat-label">24 ساعة</span>
              <span className="stat-value">{d1 ?? "—"}</span>
            </div>
            <div className="stat">
              <span className="stat-label">7 أيام</span>
              <span className="stat-value">{d7 ?? "—"}</span>
            </div>
            <div className="stat">
              <span className="stat-label">30 يوماً</span>
              <span className="stat-value">{d30 ?? "—"}</span>
            </div>
          </div>
        </section>
      )}

      {active && readings.length > 0 && (
        <section className="history">
          <h2>السجلات السابقة</h2>
          <ul className="timeline">
            {readings.slice(0, 12).map((r, i) => (
              <li
                key={r.id}
                className="timeline-item"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <span className="t-value">{r.value_mgdl}</span>
                <span className="t-meta">
                  {new Date(r.recorded_at).toLocaleString("ar-AE", {
                    timeZone: "Asia/Dubai",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}{" "}
                  · {r.source === "manual" ? "يدوي" : r.source}
                  {r.note ? ` · ${r.note}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="sample-note">
        البيانات الأولية عينة توضيحية (مثل قراءات سيف في الدليل) ويمكنك تعديلها
        أو إضافة مصابين جدد.
      </p>
    </div>
  );
}
