import {
  ensureSettings,
  noStore,
  ownerFromSiriToken,
  requireOwner,
  rotateSiriToken,
} from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatAppointment, greetingForHour, nowParts } from "@/lib/time";
import type { Appointment, Note } from "@/lib/types";

function speakableToday(appointments: Appointment[], notesCount: number) {
  const clock = nowParts();
  const greeting = greetingForHour();
  const lines = [
    `${greeting}. اليوم ${clock.day}، ${clock.date}. الساعة ${clock.time}.`,
  ];
  if (appointments.length === 0) {
    lines.push("ليس لديك مواعيد قادمة اليوم.");
  } else {
    lines.push(`لديك ${appointments.length} موعد قادم:`);
    for (const item of appointments.slice(0, 5)) {
      lines.push(`${item.title} في ${formatAppointment(item.starts_at)}.`);
    }
  }
  lines.push(`لديك ${notesCount} ملاحظة محفوظة.`);
  return lines.join(" ");
}

async function resolveOwner(request: Request): Promise<string | Response> {
  const url = new URL(request.url);
  const token =
    url.searchParams.get("token") ||
    request.headers.get("x-siri-token") ||
    "";
  if (token) {
    const ownerId = await ownerFromSiriToken(token);
    if (!ownerId) {
      return Response.json(
        { error: "رمز سيري غير صالح", speak: "رمز سيري غير صالح." },
        { status: 401, headers: noStore },
      );
    }
    return ownerId;
  }
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  return owner.ownerId;
}

export async function GET(request: Request) {
  const ownerId = await resolveOwner(request);
  if (ownerId instanceof Response) return ownerId;

  const url = new URL(request.url);
  const action = (url.searchParams.get("action") || "today").toLowerCase();

  if (action === "today" || action === "briefing") {
    const appointments = await sql<Appointment>(
      `select * from appointments
       where owner_id = $1 and done = false
         and (starts_at at time zone 'Asia/Dubai')::date
             = (timezone('Asia/Dubai', now()))::date
       order by starts_at asc`,
      [ownerId],
    );
    const notes = await sql<{ count: string }>(
      "select count(*)::text as count from notes where owner_id = $1",
      [ownerId],
    );
    const speak = speakableToday(appointments, Number(notes[0]?.count || 0));
    return Response.json(
      {
        ok: true,
        action,
        clock: nowParts(),
        appointments,
        notesCount: Number(notes[0]?.count || 0),
        speak,
      },
      { headers: noStore },
    );
  }

  if (action === "list_notes") {
    const notes = await sql<Note>(
      `select * from notes where owner_id = $1
       order by pinned desc, updated_at desc limit 10`,
      [ownerId],
    );
    const speak =
      notes.length === 0
        ? "لا توجد ملاحظات."
        : `أحدث الملاحظات: ${notes.map((n) => n.title).join("، ")}.`;
    return Response.json({ ok: true, notes, speak }, { headers: noStore });
  }

  if (action === "list_appointments") {
    const appointments = await sql<Appointment>(
      `select * from appointments
       where owner_id = $1 and done = false and starts_at >= now()
       order by starts_at asc limit 10`,
      [ownerId],
    );
    const speak =
      appointments.length === 0
        ? "لا توجد مواعيد قادمة."
        : `المواعيد القادمة: ${appointments
            .map((a) => `${a.title} ${formatAppointment(a.starts_at)}`)
            .join("، ")}.`;
    return Response.json(
      { ok: true, appointments, speak },
      { headers: noStore },
    );
  }

  return Response.json(
    { error: "إجراء غير معروف", speak: "الإجراء غير معروف." },
    { status: 400, headers: noStore },
  );
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const isJson = (request.headers.get("content-type") || "").includes(
    "application/json",
  );
  const payload = isJson
    ? ((await request.json().catch(() => ({}))) as Record<string, string>)
    : Object.fromEntries(url.searchParams.entries());

  const token =
    payload.token ||
    url.searchParams.get("token") ||
    request.headers.get("x-siri-token") ||
    "";

  let ownerId: string | null = null;
  if (token) {
    ownerId = await ownerFromSiriToken(token);
    if (!ownerId) {
      return Response.json(
        { error: "رمز سيري غير صالح", speak: "رمز سيري غير صالح." },
        { status: 401, headers: noStore },
      );
    }
  } else {
    const owner = await requireOwner(request);
    if (owner instanceof Response) return owner;
    ownerId = owner.ownerId;
  }

  const action = (
    payload.action ||
    url.searchParams.get("action") ||
    "note"
  ).toLowerCase();

  if (action === "note" || action === "add_note") {
    const text = (payload.text || payload.body || payload.title || "").trim();
    if (!text) {
      return Response.json(
        { error: "نص الملاحظة مطلوب", speak: "ما الملاحظة التي تريد حفظها؟" },
        { status: 400, headers: noStore },
      );
    }
    const title = (payload.title || text.slice(0, 48)).trim();
    const body = payload.body?.trim() || text;
    const rows = await sql<Note>(
      `insert into notes (owner_id, title, body)
       values ($1, $2, $3) returning *`,
      [ownerId, title, body],
    );
    return Response.json(
      {
        ok: true,
        note: rows[0],
        speak: `تم حفظ الملاحظة: ${title}.`,
      },
      { status: 201, headers: noStore },
    );
  }

  if (action === "appointment" || action === "add_appointment") {
    const title = (payload.title || payload.text || "").trim();
    const startsAt = payload.starts_at || payload.when || "";
    if (!title || !startsAt || Number.isNaN(Date.parse(startsAt))) {
      return Response.json(
        {
          error: "العنوان والوقت مطلوبان",
          speak: "أحتاج عنوان الموعد ووقته.",
        },
        { status: 400, headers: noStore },
      );
    }
    const remind = Math.min(
      24 * 60,
      Math.max(0, Number(payload.remind_minutes ?? 15) || 15),
    );
    const rows = await sql<Appointment>(
      `insert into appointments (owner_id, title, details, starts_at, remind_minutes)
       values ($1, $2, $3, $4::timestamptz, $5) returning *`,
      [ownerId, title, (payload.details || "").trim(), startsAt, remind],
    );
    return Response.json(
      {
        ok: true,
        appointment: rows[0],
        speak: `تم تسجيل الموعد ${title} في ${formatAppointment(startsAt)}.`,
      },
      { status: 201, headers: noStore },
    );
  }

  if (action === "rotate_token") {
    const signed = await requireOwner(request);
    if (signed instanceof Response) return signed;
    const settings = await rotateSiriToken(signed.ownerId);
    return Response.json(
      { ok: true, siri_token: settings.siri_token },
      { headers: noStore },
    );
  }

  return Response.json(
    { error: "إجراء غير معروف", speak: "الإجراء غير معروف." },
    { status: 400, headers: noStore },
  );
}

export async function PUT(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const settings = await ensureSettings(owner.ownerId, owner.name);
  return Response.json(
    {
      siri_token: settings.siri_token,
      timezone: settings.timezone,
      endpoints: {
        today: `/api/siri?action=today&token=${settings.siri_token}`,
        addNote: `/api/siri?action=note&token=${settings.siri_token}`,
        addAppointment: `/api/siri?action=appointment&token=${settings.siri_token}`,
      },
    },
    { headers: noStore },
  );
}
