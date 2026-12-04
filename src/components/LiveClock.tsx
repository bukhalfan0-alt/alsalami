"use client";

import { useEffect, useState } from "react";
import { greetingForHour, nowParts } from "@/lib/time";

export function LiveClock({ compact = false }: { compact?: boolean }) {
  const [parts, setParts] = useState(() => nowParts());
  const [greeting, setGreeting] = useState(() => greetingForHour());

  useEffect(() => {
    const tick = () => {
      setParts(nowParts());
      setGreeting(greetingForHour());
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  if (compact) {
    return (
      <div className="clock-block">
        <div className="clock-greeting">{greeting}</div>
        <div className="clock-day">
          {parts.day} · {parts.date}
        </div>
        <div className="clock-time" style={{ fontSize: "2rem" }}>
          {parts.time}
        </div>
      </div>
    );
  }

  return (
    <div className="clock-block">
      <div className="clock-greeting">{greeting}</div>
      <div className="clock-day">{parts.day}</div>
      <div className="clock-date">{parts.date}</div>
      <div className="clock-time">{parts.time}</div>
    </div>
  );
}
