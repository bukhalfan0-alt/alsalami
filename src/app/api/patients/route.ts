import { requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Patient } from "@/lib/types";

export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;

  const rows = await sql<Patient>(
    `select * from patients where owner_id = $1 order by created_at asc`,
    [owner.ownerId],
  );
  return Response.json(
    { patients: rows, viewer: { name: owner.name, email: owner.email } },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;

  const body = (await request.json()) as {
    name?: string;
    birth_year?: number;
    relation?: string;
    mode?: string;
    avatar?: string;
    target_low?: number;
    target_high?: number;
  };
  const name = body.name?.trim();
  if (!name) {
    return Response.json({ error: "الاسم مطلوب" }, { status: 400 });
  }

  const rows = await sql<Patient>(
    `insert into patients (owner_id, name, birth_year, relation, mode, avatar, target_low, target_high)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning *`,
    [
      owner.ownerId,
      name,
      body.birth_year ?? null,
      body.relation?.trim() || "مصاب",
      body.mode === "kids" ? "kids" : "adult",
      body.avatar?.trim() || "child",
      body.target_low ?? 70,
      body.target_high ?? 180,
    ],
  );
  return Response.json(
    { patient: rows[0] },
    { status: 201, headers: { "cache-control": "private, no-store" } },
  );
}
