import {
  ensureAlertSettings,
  evaluateAlertsForPatient,
  type AlertRow,
  type AlertSetting,
} from "@/lib/alerts";
import { requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Patient } from "@/lib/types";

export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const { searchParams } = new URL(request.url);
  const patientId = searchParams.get("patient_id");

  if (patientId) {
    const owned = await sql<Patient>(
      `select * from patients where id = $1 and owner_id = $2`,
      [patientId, owner.ownerId],
    );
    if (!owned[0]) {
      return Response.json({ error: "غير موجود" }, { status: 404 });
    }
    await evaluateAlertsForPatient(
      owner.ownerId,
      patientId,
      owned[0].name,
    );
    const settings = await ensureAlertSettings(
      owner.ownerId,
      patientId,
      { high: owned[0].target_high, low: owned[0].target_low },
    );
    const alerts = await sql<AlertRow>(
      `select * from alerts where owner_id = $1 and patient_id = $2
       order by created_at desc limit 50`,
      [owner.ownerId, patientId],
    );
    return Response.json(
      { alerts, settings },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const alerts = await sql<AlertRow>(
    `select * from alerts where owner_id = $1
     order by created_at desc limit 100`,
    [owner.ownerId],
  );
  return Response.json(
    { alerts },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const body = (await request.json()) as {
    patient_id?: string;
    high_enabled?: boolean;
    low_enabled?: boolean;
    gap_enabled?: boolean;
    high_mgdl?: number;
    low_mgdl?: number;
    gap_minutes?: number;
    acknowledge_id?: string;
  };

  if (body.acknowledge_id) {
    await sql(
      `update alerts set acknowledged = true
       where id = $1 and owner_id = $2`,
      [body.acknowledge_id, owner.ownerId],
    );
    return Response.json(
      { ok: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (!body.patient_id) {
    return Response.json({ error: "patient_id مطلوب" }, { status: 400 });
  }
  const owned = await sql<{ id: string }>(
    `select id from patients where id = $1 and owner_id = $2`,
    [body.patient_id, owner.ownerId],
  );
  if (!owned[0]) {
    return Response.json({ error: "غير موجود" }, { status: 404 });
  }

  await ensureAlertSettings(owner.ownerId, body.patient_id);
  const rows = await sql<AlertSetting>(
    `update alert_settings set
       high_enabled = coalesce($3, high_enabled),
       low_enabled = coalesce($4, low_enabled),
       gap_enabled = coalesce($5, gap_enabled),
       high_mgdl = coalesce($6, high_mgdl),
       low_mgdl = coalesce($7, low_mgdl),
       gap_minutes = coalesce($8, gap_minutes)
     where owner_id = $1 and patient_id = $2
     returning *`,
    [
      owner.ownerId,
      body.patient_id,
      body.high_enabled ?? null,
      body.low_enabled ?? null,
      body.gap_enabled ?? null,
      body.high_mgdl ?? null,
      body.low_mgdl ?? null,
      body.gap_minutes ?? null,
    ],
  );
  return Response.json(
    { settings: rows[0] },
    { headers: { "cache-control": "private, no-store" } },
  );
}
