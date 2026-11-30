import { evaluateAlertsForPatient } from "@/lib/alerts";
import { requireOwner } from "@/lib/auth";
import { parseGlucoseCsv } from "@/lib/csv-import";
import { sql } from "@/lib/db";
import type { Patient } from "@/lib/types";

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;

  const body = (await request.json()) as {
    patient_id?: string;
    csv?: string;
    device_id?: string;
  };
  if (!body.patient_id || !body.csv?.trim()) {
    return Response.json({ error: "patient_id و csv مطلوبان" }, { status: 400 });
  }

  const patients = await sql<Patient>(
    `select * from patients where id = $1 and owner_id = $2`,
    [body.patient_id, owner.ownerId],
  );
  const patient = patients[0];
  if (!patient) {
    return Response.json({ error: "غير موجود" }, { status: 404 });
  }

  const parsed = parseGlucoseCsv(body.csv);
  if (!parsed.readings.length) {
    return Response.json(
      { error: "لم يُعثر على قراءات صالحة في الملف", skipped: parsed.skipped },
      { status: 400 },
    );
  }

  let imported = 0;
  for (const r of parsed.readings) {
    const exists = await sql<{ id: string }>(
      `select id from readings
       where owner_id = $1 and patient_id = $2
         and value_mgdl = $3 and recorded_at = $4::timestamptz
       limit 1`,
      [owner.ownerId, body.patient_id, r.value_mgdl, r.recorded_at],
    );
    if (exists[0]) continue;
    await sql(
      `insert into readings (owner_id, patient_id, value_mgdl, source, note, recorded_at)
       values ($1, $2, $3, $4, $5, $6::timestamptz)`,
      [
        owner.ownerId,
        body.patient_id,
        r.value_mgdl,
        r.source,
        r.note || null,
        r.recorded_at,
      ],
    );
    imported++;
  }

  if (body.device_id) {
    await sql(
      `update devices set last_sync_at = now(), status = 'csv_imported'
       where id = $1 and owner_id = $2 and patient_id = $3`,
      [body.device_id, owner.ownerId, body.patient_id],
    );
  }

  const alerts = await evaluateAlertsForPatient(
    owner.ownerId,
    body.patient_id,
    patient.name,
  );

  return Response.json(
    {
      imported,
      skipped: parsed.skipped,
      source: parsed.source,
      total_parsed: parsed.readings.length,
      alerts_created: alerts.length,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
