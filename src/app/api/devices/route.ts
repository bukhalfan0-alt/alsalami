import { requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";

type Device = {
  id: string;
  owner_id: string;
  patient_id: string;
  kind: string;
  label: string;
  status: string;
  last_sync_at: string | null;
  note: string | null;
  created_at: string;
};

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
  const devices = await sql<Device>(
    `select * from devices where owner_id = $1 and patient_id = $2
     order by created_at desc`,
    [owner.ownerId, patientId],
  );
  return Response.json(
    { devices },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const body = (await request.json()) as {
    patient_id?: string;
    kind?: string;
    label?: string;
    note?: string;
  };
  const kind = body.kind?.trim();
  const label = body.label?.trim();
  if (!body.patient_id || !kind || !label) {
    return Response.json({ error: "بيانات ناقصة" }, { status: 400 });
  }
  const allowed = ["freestyle_libre", "dexcom_g6", "dexcom_g7", "other"];
  if (!allowed.includes(kind)) {
    return Response.json({ error: "نوع جهاز غير مدعوم" }, { status: 400 });
  }
  const owned = await sql<{ id: string }>(
    `select id from patients where id = $1 and owner_id = $2`,
    [body.patient_id, owner.ownerId],
  );
  if (!owned[0]) {
    return Response.json({ error: "غير موجود" }, { status: 404 });
  }
  const rows = await sql<Device>(
    `insert into devices (owner_id, patient_id, kind, label, status, note)
     values ($1, $2, $3, $4, 'csv_ready', $5) returning *`,
    [
      owner.ownerId,
      body.patient_id,
      kind,
      label,
      body.note?.trim() ||
        "الربط المباشر غير مكتمل — استخدم استيراد CSV أو الإدخال اليدوي.",
    ],
  );
  return Response.json(
    { device: rows[0] },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}
