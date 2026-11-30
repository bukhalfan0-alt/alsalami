import { requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Meal } from "@/lib/types";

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
  const rows = await sql<Meal>(
    `select * from meals where owner_id = $1 and patient_id = $2
     order by recorded_at desc limit 100`,
    [owner.ownerId, patientId],
  );
  return Response.json(
    { meals: rows },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const body = (await request.json()) as {
    patient_id?: string;
    title?: string;
    carbs_g?: number;
    calories?: number;
    note?: string;
  };
  const title = body.title?.trim();
  if (!body.patient_id || !title) {
    return Response.json({ error: "بيانات ناقصة" }, { status: 400 });
  }
  const owned = await sql<{ id: string }>(
    `select id from patients where id = $1 and owner_id = $2`,
    [body.patient_id, owner.ownerId],
  );
  if (!owned[0]) {
    return Response.json({ error: "غير موجود" }, { status: 404 });
  }
  const rows = await sql<Meal>(
    `insert into meals (owner_id, patient_id, title, carbs_g, calories, note)
     values ($1, $2, $3, $4, $5, $6) returning *`,
    [
      owner.ownerId,
      body.patient_id,
      title,
      body.carbs_g ?? null,
      body.calories ?? null,
      body.note?.trim() || null,
    ],
  );
  return Response.json(
    { meal: rows[0] },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}
