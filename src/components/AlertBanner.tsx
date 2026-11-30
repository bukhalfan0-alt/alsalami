"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { usePatients } from "./PatientContext";

type AlertRow = {
  id: string;
  title: string;
  body: string;
  severity: string;
  acknowledged: boolean;
};

export function AlertBanner() {
  const { active } = usePatients();
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    "default",
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) {
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission);
  }, []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    api<{ alerts: AlertRow[] }>(`/api/alerts?patient_id=${active.id}`)
      .then((data) => {
        if (cancelled) return;
        const open = data.alerts.filter((a) => !a.acknowledged).slice(0, 3);
        setAlerts(open);
        if (
          open[0] &&
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          const lastId = sessionStorage.getItem("glucose-last-notify");
          if (lastId !== open[0].id) {
            new Notification(open[0].title, { body: open[0].body });
            sessionStorage.setItem("glucose-last-notify", open[0].id);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setAlerts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  async function enableBrowserNotify() {
    if (!("Notification" in window)) return;
    const result = await Notification.requestPermission();
    setPermission(result);
  }

  if (!alerts.length && permission === "granted") return null;

  return (
    <div className="home-alerts">
      {permission === "default" && (
        <button type="button" className="btn ghost" onClick={() => void enableBrowserNotify()}>
          تفعيل تنبيهات المتصفح
        </button>
      )}
      {alerts.map((a) => (
        <Link key={a.id} href="/alerts" className={`banner alert-banner sev-${a.severity}`}>
          <strong>{a.title}</strong>
          <span>{a.body}</span>
        </Link>
      ))}
    </div>
  );
}
