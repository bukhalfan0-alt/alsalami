"use client";

import { useEffect, useRef } from "react";
import { api } from "@/lib/api-client";
import { formatAppointment } from "@/lib/time";
import type { Appointment } from "@/lib/types";

async function ensurePermission() {
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  const result = await Notification.requestPermission();
  return result === "granted";
}

export function ReminderWatcher() {
  const fired = useRef(new Set<string>());

  useEffect(() => {
    let cancelled = false;

    async function check() {
      try {
        const data = await api<{ appointments: Appointment[] }>(
          "/api/appointments?scope=upcoming",
        );
        if (cancelled) return;
        const now = Date.now();
        for (const item of data.appointments) {
          const start = new Date(item.starts_at).getTime();
          const remindAt = start - item.remind_minutes * 60_000;
          const key = `${item.id}:${item.remind_minutes}`;
          if (fired.current.has(key)) continue;
          if (now >= remindAt && now <= start + 5 * 60_000) {
            const ok = await ensurePermission();
            if (ok) {
              new Notification(`تذكير: ${item.title}`, {
                body: `${formatAppointment(item.starts_at)}${
                  item.details ? ` — ${item.details}` : ""
                }`,
                tag: key,
                lang: "ar",
                dir: "rtl",
              });
            }
            fired.current.add(key);
            await api("/api/appointments", {
              method: "PATCH",
              body: JSON.stringify({ id: item.id, notified: true }),
            }).catch(() => undefined);
          }
        }
      } catch {
        // silent while signed-out / offline
      }
    }

    void ensurePermission();
    void check();
    const id = window.setInterval(check, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  return null;
}
