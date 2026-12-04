"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { Note } from "@/lib/types";
import { LiveClock } from "./LiveClock";
import { VoiceButton } from "./VoiceButton";

export function NotesBoard() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const data = await api<{ notes: Note[] }>("/api/notes");
    setNotes(data.notes);
  }

  useEffect(() => {
    refresh().catch((err: Error) => setError(err.message));
  }, []);

  async function createNote(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/api/notes", {
        method: "POST",
        body: JSON.stringify({ title, body }),
      });
      setTitle("");
      setBody("");
      setMessage("تم حفظ الملاحظة");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setBusy(false);
    }
  }

  async function togglePin(note: Note) {
    await api("/api/notes", {
      method: "PATCH",
      body: JSON.stringify({ id: note.id, pinned: !note.pinned }),
    });
    await refresh();
  }

  async function remove(note: Note) {
    await api(`/api/notes?id=${encodeURIComponent(note.id)}`, {
      method: "DELETE",
    });
    await refresh();
  }

  return (
    <div className="section">
      <div className="panel" style={{ marginBottom: "1.2rem" }}>
        <LiveClock compact />
      </div>
      <h2>الملاحظات</h2>
      <p className="lead">اكتب أو تكلم — ملاحظاتك تُحفظ لحسابك.</p>

      {message ? <div className="banner ok">{message}</div> : null}
      {error ? <div className="banner error">{error}</div> : null}

      <form className="panel form-grid" onSubmit={createNote}>
        <label>
          العنوان
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان قصير"
          />
        </label>
        <label>
          النص
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="تفاصيل الملاحظة"
            required
          />
        </label>
        <div className="cta-row">
          <VoiceButton
            label="إملاء بالصوت"
            onText={(text) => setBody((prev) => (prev ? `${prev} ${text}` : text))}
          />
          <button className="btn primary" type="submit" disabled={busy}>
            حفظ الملاحظة
          </button>
        </div>
      </form>

      <ul className="list">
        {notes.map((note) => (
          <li
            key={note.id}
            className={`list-item${note.pinned ? " pinned" : ""}`}
          >
            <div className="item-title">{note.title}</div>
            <div className="item-body">{note.body}</div>
            <div className="item-actions">
              <button
                type="button"
                className="btn ghost tiny"
                onClick={() => void togglePin(note)}
              >
                {note.pinned ? "إلغاء التثبيت" : "تثبيت"}
              </button>
              <button
                type="button"
                className="btn danger tiny"
                onClick={() => void remove(note)}
              >
                حذف
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
