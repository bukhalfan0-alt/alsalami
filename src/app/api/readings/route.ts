import { evaluateAlertsForPatient } from "@/lib/alerts";
import { requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Patient, Reading } from "@/lib/types";

export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;

  const { searchParams } = new URL(request.url);
  const patientId = searchParams.get("patient_id");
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

  const days = Math.min(Math.max(Number(searchParams.get("days") || "7"), 1), 90);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const rows = await sql<Reading>(
    `select * from readings
     where owner_id = $1 and patient_id = $2
       and recorded_at >= $3::timestamptz
     order by recorded_at desc
     limit 500`,
    [owner.ownerId, patientId, since],
  );
  return Response.json(
    { readings: rows },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;

  const body = (await request.json()) as {
    patient_id?: string;
    value_mgdl?: number;
    source?: string;
    note?: string;
    recorded_at?: string;
  };
  if (!body.patient_id || body.value_mgdl == null) {
    return Response.json({ error: "بيانات ناقصة" }, { status: 400 });
  }
  const value = Number(body.value_mgdl);
  if (!Number.isFinite(value) || value < 20 || value > 600) {
    return Response.json({ error: "قيمة غير صالحة" }, { status: 400 });
  }

  const owned = await sql<Patient>(
    `select * from patients where id = $1 and owner_id = $2`,
    [body.patient_id, owner.ownerId],
  );
  if (!owned[0]) {
    return Response.json({ error: "غير موجود" }, { status: 404 });
  }

  const rows = await sql<Reading>(
    `insert into readings (owner_id, patient_id, value_mgdl, source, note, recorded_at)
     values ($1, $2, $3, $4, $5, coalesce($6::timestamptz, now()))
     returning *`,
    [
      owner.ownerId,
      body.patient_id,
      Math.round(value),
      body.source?.trim() || "manual",
      body.note?.trim() || null,
      body.recorded_at || null,
    ],
  );
  const alerts = await evaluateAlertsForPatient(
    owner.ownerId,
    body.patient_id,
    owned[0].name,
  );
  return Response.json(
    { reading: rows[0], alerts_created: alerts.length },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}
