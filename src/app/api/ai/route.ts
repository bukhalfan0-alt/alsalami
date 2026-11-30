import { summarizeArabic } from "@/lib/ai-local";
import { requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Lab, Meal, Patient, Reading } from "@/lib/types";

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;

  const body = (await request.json()) as {
    patient_id?: string;
    question?: string;
  };
  if (!body.patient_id) {
    return Response.json({ error: "patient_id مطلوب" }, { status: 400 });
  }

  const patients = await sql<Patient>(
    `select * from patients where id = $1 and owner_id = $2`,
    [body.patient_id, owner.ownerId],
  );
  const patient = patients[0];
  if (!patient) {
    return Response.json({ error: "غير موجود" }, { status: 404 });
  }

  const [readings, meals, labs] = await Promise.all([
    sql<Reading>(
      `select * from readings where owner_id = $1 and patient_id = $2
       order by recorded_at desc limit 40`,
      [owner.ownerId, body.patient_id],
    ),
    sql<Meal>(
      `select * from meals where owner_id = $1 and patient_id = $2
       order by recorded_at desc limit 10`,
      [owner.ownerId, body.patient_id],
    ),
    sql<Lab>(
      `select * from labs where owner_id = $1 and patient_id = $2
       order by recorded_at desc limit 20`,
      [owner.ownerId, body.patient_id],
    ),
  ]);

  const answer = summarizeArabic({
    patientName: patient.name,
    readings,
    meals,
    labs,
    question: body.question,
  });

  return Response.json(
    { answer, engine: "local-arabic" },
    { headers: { "cache-control": "private, no-store" } },
  );
}
