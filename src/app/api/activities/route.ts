import { requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Activity } from "@/lib/types";

export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const patientId = new URL(request.url).searchParams.get("patient_id");
  if (!patientId) {
    return Response.json({ error: "patient_id مطلوب" }, { status: 400 });
  }
  const owned = await sql<{ id: string }>(
    `select id from patients where id = $1 and owner_id = $2`,
    [patientId, owner.ownerId],
  );
  if (!owned[0]) {
    return Response.json({ error: "غير موجود" }, { status: 404 });
  }
  const rows = await sql<Activity>(
    `select * from activities where owner_id = $1 and patient_id = $2
     order by recorded_at desc limit 200`,
    [owner.ownerId, patientId],
  );
  return Response.json(
    { activities: rows },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const body = (await request.json()) as {
    patient_id?: string;
    kind?: string;
    value?: number;
    unit?: string;
    note?: string;
  };
  const kind = body.kind?.trim();
  if (!body.patient_id || !kind) {
    return Response.json({ error: "بيانات ناقصة" }, { status: 400 });
  }
  const owned = await sql<{ id: string }>(
    `select id from patients where id = $1 and owner_id = $2`,
    [body.patient_id, owner.ownerId],
  );
  if (!owned[0]) {
    return Response.json({ error: "غير موجود" }, { status: 404 });
  }
  const rows = await sql<Activity>(
    `insert into activities (owner_id, patient_id, kind, value, unit, note)
     values ($1, $2, $3, $4, $5, $6) returning *`,
    [
      owner.ownerId,
      body.patient_id,
      kind,
      body.value ?? null,
      body.unit?.trim() || null,
      body.note?.trim() || null,
    ],
  );
  return Response.json(
    { activity: rows[0] },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}
