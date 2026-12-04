import { noStore, requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Appointment } from "@/lib/types";

export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") || "upcoming";

  const rows =
    scope === "all"
      ? await sql<Appointment>(
          `select * from appointments
           where owner_id = $1
           order by starts_at asc
           limit 300`,
          [owner.ownerId],
        )
      : await sql<Appointment>(
          `select * from appointments
           where owner_id = $1 and done = false
             and starts_at >= now() - interval '2 hours'
           order by starts_at asc
           limit 100`,
          [owner.ownerId],
        );

  return Response.json({ appointments: rows }, { headers: noStore });
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    details?: string;
    starts_at?: string;
    remind_minutes?: number;
  };
  const title = (body.title || "").trim();
  if (!title) {
    return Response.json(
      { error: "عنوان الموعد مطلوب" },
      { status: 400, headers: noStore },
    );
  }
  if (!body.starts_at || Number.isNaN(Date.parse(body.starts_at))) {
    return Response.json(
      { error: "وقت الموعد غير صالح" },
      { status: 400, headers: noStore },
    );
  }
  const remind = Math.min(
    24 * 60,
    Math.max(0, Number(body.remind_minutes ?? 15) || 15),
  );
  const rows = await sql<Appointment>(
    `insert into appointments (owner_id, title, details, starts_at, remind_minutes)
     values ($1, $2, $3, $4::timestamptz, $5)
     returning *`,
    [
      owner.ownerId,
      title,
      (body.details || "").trim(),
      body.starts_at,
      remind,
    ],
  );
  return Response.json(
    { appointment: rows[0] },
    { status: 201, headers: noStore },
  );
}

export async function PATCH(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    title?: string;
    details?: string;
    starts_at?: string;
    remind_minutes?: number;
    done?: boolean;
    notified?: boolean;
  };
  if (!body.id) {
    return Response.json({ error: "معرّف مطلوب" }, { status: 400, headers: noStore });
  }
  const rows = await sql<Appointment>(
    `update appointments set
       title = coalesce($3, title),
       details = coalesce($4, details),
       starts_at = coalesce($5::timestamptz, starts_at),
       remind_minutes = coalesce($6, remind_minutes),
       done = coalesce($7, done),
       notified = coalesce($8, notified)
     where id = $1 and owner_id = $2
     returning *`,
    [
      body.id,
      owner.ownerId,
      body.title === undefined ? null : body.title.trim(),
      body.details === undefined ? null : body.details.trim(),
      body.starts_at === undefined ? null : body.starts_at,
      body.remind_minutes === undefined ? null : body.remind_minutes,
      body.done === undefined ? null : Boolean(body.done),
      body.notified === undefined ? null : Boolean(body.notified),
    ],
  );
  if (!rows[0]) {
    return Response.json({ error: "غير موجود" }, { status: 404, headers: noStore });
  }
  return Response.json({ appointment: rows[0] }, { headers: noStore });
}

export async function DELETE(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return Response.json({ error: "معرّف مطلوب" }, { status: 400, headers: noStore });
  }
  await sql("delete from appointments where id = $1 and owner_id = $2", [
    id,
    owner.ownerId,
  ]);
  return new Response(null, { status: 204, headers: noStore });
}
