"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { formatAppointment } from "@/lib/time";
import type { Appointment, Note } from "@/lib/types";
import { LiveClock } from "./LiveClock";
import { VoiceButton } from "./VoiceButton";

export function HomeBoard() {
  const [name, setName] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [quickNote, setQuickNote] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const [me, notesRes, appts] = await Promise.all([
      api<{ name: string }>("/api/me"),
      api<{ notes: Note[] }>("/api/notes"),
      api<{ appointments: Appointment[] }>("/api/appointments?scope=upcoming"),
    ]);
    setName(me.name);
    setNotes(notesRes.notes.slice(0, 4));
    setAppointments(appts.appointments.slice(0, 5));
  }

  useEffect(() => {
    refresh().catch((err: Error) => setError(err.message));
  }, []);

  async function saveQuickNote(text = quickNote) {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/api/notes", {
        method: "POST",
        body: JSON.stringify({ title: body.slice(0, 48), body }),
      });
      setQuickNote("");
      setMessage("تم حفظ الملاحظة");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setBusy(false);
    }
  }

  async function enableNotifications() {
    if (typeof Notification === "undefined") {
      setError("المتصفح لا يدعم الإشعارات");
      return;
    }
    const result = await Notification.requestPermission();
    setMessage(
      result === "granted"
        ? "تم تفعيل الإشعارات. سيذكّرك التطبيق قبل المواعيد."
        : "لم يتم منح إذن الإشعارات",
    );
  }

  return (
    <>
      <section className="hero" aria-label="اليوم والتاريخ والوقت">
        <h1 className="hero-brand">مذكّر</h1>
        <p className="hero-lead">
          {name ? `${name}، ` : ""}
          احفظ ملاحظاتك ومواعيدك بالصوت، وتلقَّ تذكيراً باليوم والتاريخ والوقت عبر
          سيري أو داخل التطبيق.
        </p>
        <LiveClock />
        <div className="cta-row">
          <Link className="btn primary" href="/appointments">
            موعد جديد
          </Link>
          <Link className="btn ghost" href="/siri">
            إعداد سيري
          </Link>
          <button type="button" className="btn ghost" onClick={enableNotifications}>
            تفعيل الإشعارات
          </button>
        </div>
      </section>

      <div className="quick-grid">
        <div className="stat">
          <div className="stat-label">ملاحظات</div>
          <div className="stat-value">{notes.length}</div>
        </div>
        <div className="stat">
          <div className="stat-label">مواعيد قادمة</div>
          <div className="stat-value">{appointments.length}</div>
        </div>
        <div className="stat">
          <div className="stat-label">التوقيت</div>
          <div className="stat-value" style={{ fontSize: "1.15rem" }}>
            آسيا/دبي
          </div>
        </div>
      </div>

      {message ? <div className="banner ok">{message}</div> : null}
      {error ? <div className="banner error">{error}</div> : null}

      <section className="section panel">
        <h2>ملاحظة سريعة بالصوت</h2>
        <p className="lead">قل شيئاً أو اكتبه، ثم احفظه فوراً.</p>
        <div className="form-grid">
          <label>
            نص الملاحظة
            <textarea
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="مثال: اتصل بالعيادة غداً"
            />
          </label>
          <div className="cta-row">
            <VoiceButton onText={(text) => setQuickNote((prev) => (prev ? `${prev} ${text}` : text))} />
            <button
              type="button"
              className="btn primary"
              disabled={busy || !quickNote.trim()}
              onClick={() => void saveQuickNote()}
            >
              حفظ
            </button>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>قادم قريباً</h2>
        <p className="lead">أقرب مواعيدك مع وقت التذكير.</p>
        {appointments.length === 0 ? (
          <p className="muted">لا مواعيد قادمة بعد.</p>
        ) : (
          <ul className="list">
            {appointments.map((item) => {
              const soon =
                new Date(item.starts_at).getTime() - Date.now() <
                item.remind_minutes * 60_000;
              return (
                <li
                  key={item.id}
                  className={`list-item${soon ? " due-soon" : ""}`}
                >
                  <div className="item-title">{item.title}</div>
                  <div className="item-meta">
                    {formatAppointment(item.starts_at)} · تذكير قبل{" "}
                    {item.remind_minutes} دقيقة
                  </div>
                  {item.details ? (
                    <div className="item-body">{item.details}</div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="section">
        <h2>آخر الملاحظات</h2>
        {notes.length === 0 ? (
          <p className="muted">لا ملاحظات بعد — ابدأ من الأعلى أو من صفحة الملاحظات.</p>
        ) : (
          <ul className="list">
            {notes.map((note) => (
              <li
                key={note.id}
                className={`list-item${note.pinned ? " pinned" : ""}`}
              >
                <div className="item-title">{note.title}</div>
                <div className="item-body">{note.body}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
