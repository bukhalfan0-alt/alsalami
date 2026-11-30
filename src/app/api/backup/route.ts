import { requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";

export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;

  const [patients, readings, meals, activities, labs] = await Promise.all([
    sql(`select * from patients where owner_id = $1`, [owner.ownerId]),
    sql(`select * from readings where owner_id = $1`, [owner.ownerId]),
    sql(`select * from meals where owner_id = $1`, [owner.ownerId]),
    sql(`select * from activities where owner_id = $1`, [owner.ownerId]),
    sql(`select * from labs where owner_id = $1`, [owner.ownerId]),
  ]);

  const payload = {
    version: "glucose-ai-v9.4",
    exported_at: new Date().toISOString(),
    patients,
    readings,
    meals,
    activities,
    labs,
  };

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="glucose-ai-backup.json"`,
      "cache-control": "private, no-store",
    },
  });
}
