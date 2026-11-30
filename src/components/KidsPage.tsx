"use client";

import { useMemo, useState } from "react";
import { usePatients } from "./PatientContext";

const cheers = [
  "أحسنت! كل قراءة خطوة للأمام.",
  "أنت بطل اليوم — واصل!",
  "ماء، حركة، وابتسامة… رائع!",
  "سجلّك منظم مثل الصقر.",
];

const avatars: Record<string, string> = {
  child: "🧒",
  camel: "🐪",
  falcon: "🦅",
  adult: "🙂",
};

export function KidsPage() {
  const { patients, active, setActiveId } = usePatients();
  const kids = patients.filter((p) => p.mode === "kids");
  const focus = kids.find((p) => p.id === active?.id) || kids[0] || null;
  const [cheer, setCheer] = useState(cheers[0]!);

  const avatar = useMemo(
    () => (focus ? avatars[focus.avatar] || avatars.child : avatars.child),
    [focus],
  );

  return (
    <div className="page kids-page">
      <h1>واجهة الأطفال</h1>
      <p className="lead">
        أزرار كبيرة ورسائل تشجيعية. الشخصيات الإماراتية (طفل، جمل، صقر) رموز
        بسيطة حالياً — الرسوم المتحركة قيد التطوير.
      </p>

      <div className="kids-picker">
        {kids.map((k) => (
          <button
            key={k.id}
            type="button"
            className={focus?.id === k.id ? "kids-chip on" : "kids-chip"}
            onClick={() => setActiveId(k.id)}
          >
            <span className="kids-emoji">{avatars[k.avatar] || "🧒"}</span>
            {k.name}
          </button>
        ))}
        {!kids.length && (
          <p className="muted">أضف مصاباً بواجهة أطفال من صفحة العائلة.</p>
        )}
      </div>

      {focus && (
        <section className="kids-stage">
          <div className="mascot" aria-hidden="true">
            <span className="mascot-face">{avatar}</span>
            <span className="mascot-glow" />
          </div>
          <p className="kids-hello">مرحباً {focus.name}!</p>
          <p className="kids-cheer">{cheer}</p>
          <div className="kids-actions">
            <a className="kids-btn" href="/log">
              سجّل السكر
            </a>
            <a className="kids-btn secondary" href="/meals">
              وجبتي
            </a>
            <button
              type="button"
              className="kids-btn ghost"
              onClick={() =>
                setCheer(cheers[Math.floor(Math.random() * cheers.length)]!)
              }
            >
              رسالة جديدة
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
