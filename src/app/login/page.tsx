"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(data?.error || "فشل الدخول");
      }
      router.replace("/");
      router.refresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "فشل الدخول");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page login-page">
      <h1>دخول العائلة</h1>
      <p className="lead">
        أدخل مفتاح العائلة الذي ضبطته في السيرفر (`FAMILY_ACCESS_KEY`) لحماية
        السجلات الطبية على النطاق العام.
      </p>
      <form className="form-block" onSubmit={onSubmit}>
        <label>
          مفتاح العائلة
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>
        {err && <p className="banner error">{err}</p>}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "جاري الدخول…" : "دخول"}
        </button>
      </form>
    </div>
  );
}
