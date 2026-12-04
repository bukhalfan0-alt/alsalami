"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { formatAppointment } from "@/lib/time";
import type { Appointment } from "@/lib/types";
import { LiveClock } from "./LiveClock";
import { VoiceButton } from "./VoiceButton";

function toDubaiInputValue(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function dubaiInputToIso(value: string) {
  // datetime-local value interpreted as Asia/Dubai (+04:00)
  return new Date(`${value}:00+04:00`).toISOString();
}

export function AppointmentsBoard() {
  const [items, setItems] = useState<Appointment[]>([]);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [startsAt, setStartsAt] = useState(() =>
    toDubaiInputValue(new Date(Date.now() + 60 * 60_000)),
  );
  const [remindMinutes, setRemindMinutes] = useState(15);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const data = await api<{ appointments: Appointment[] }>(
      "/api/appointments?scope=all",
    );
    setItems(data.appointments);
  }

  useEffect(() => {
    refresh().catch((err: Error) => setError(err.message));
  }, []);

  async function createAppointment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/api/appointments", {
        method: "POST",
        body: JSON.stringify({
          title,
          details,
          starts_at: dubaiInputToIso(startsAt),
          remind_minutes: remindMinutes,
        }),
      });
      setTitle("");
      setDetails("");
      setMessage("تم تسجيل الموعد مع التذكير");
      await refresh();
      if (typeof Notification !== "undefined" && Notification.permission === "default") {
        await Notification.requestPermission();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setBusy(false);
    }
  }

  async function markDone(item: Appointment) {
    await api("/api/appointments", {
      method: "PATCH",
      body: JSON.stringify({ id: item.id, done: true }),
    });
    await refresh();
  }

  async function remove(item: Appointment) {
    await api(`/api/appointments?id=${encodeURIComponent(item.id)}`, {
      method: "DELETE",
    });
    await refresh();
  }

  return (
    <div className="section">
      <div className="panel" style={{ marginBottom: "1.2rem" }}>
        <LiveClock compact />
      </div>
      <h2>المواعيد والتذكير</h2>
      <p className="lead">
        حدّد الموعد ووقت التذكير. التطبيق يرسل إشعاراً قبل الموعد أثناء فتحه.
      </p>

      {message ? <div className="banner ok">{message}</div> : null}
      {error ? <div className="banner error">{error}</div> : null}

      <form className="panel form-grid" onSubmit={createAppointment}>
        <label>
          عنوان الموعد
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="اجتماع، زيارة، مكالمة…"
            required
          />
        </label>
        <label>
          التفاصيل
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="مكان أو ملاحظات إضافية"
          />
        </label>
        <div className="row-2">
          <label>
            التاريخ والوقت
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              required
            />
          </label>
          <label>
            تذكير قبل (دقيقة)
            <select
              value={remindMinutes}
              onChange={(e) => setRemindMinutes(Number(e.target.value))}
            >
              <option value={5}>5 دقائق</option>
              <option value={15}>15 دقيقة</option>
              <option value={30}>30 دقيقة</option>
              <option value={60}>ساعة</option>
              <option value={120}>ساعتان</option>
              <option value={1440}>يوم</option>
            </select>
          </label>
        </div>
        <div className="cta-row">
          <VoiceButton
            label="إملاء العنوان"
            onText={(text) => setTitle(text)}
          />
          <button className="btn primary" type="submit" disabled={busy}>
            حفظ الموعد
          </button>
        </div>
      </form>

      <ul className="list">
        {items.map((item) => {
          const soon =
            !item.done &&
            new Date(item.starts_at).getTime() - Date.now() <
              item.remind_minutes * 60_000;
          return (
            <li
              key={item.id}
              className={`list-item${soon ? " due-soon" : ""}`}
              style={item.done ? { opacity: 0.55 } : undefined}
            >
              <div className="item-title">
                {item.done ? "✓ " : ""}
                {item.title}
              </div>
              <div className="item-meta">
                {formatAppointment(item.starts_at)} · تذكير قبل{" "}
                {item.remind_minutes} د
                {item.notified ? " · تم الإشعار" : ""}
              </div>
              {item.details ? (
                <div className="item-body">{item.details}</div>
              ) : null}
              <div className="item-actions">
                {!item.done ? (
                  <button
                    type="button"
                    className="btn ghost tiny"
                    onClick={() => void markDone(item)}
                  >
                    تم
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn danger tiny"
                  onClick={() => void remove(item)}
                >
                  حذف
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
