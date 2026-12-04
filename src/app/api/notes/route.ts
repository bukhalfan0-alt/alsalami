import { noStore, requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Note } from "@/lib/types";

export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const rows = await sql<Note>(
    `select * from notes
     where owner_id = $1
     order by pinned desc, updated_at desc
     limit 200`,
    [owner.ownerId],
  );
  return Response.json({ notes: rows }, { headers: noStore });
}

export async function POST(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    body?: string;
    pinned?: boolean;
  };
  const title = (body.title || "").trim();
  const text = (body.body || "").trim();
  if (!title && !text) {
    return Response.json(
      { error: "أدخل عنواناً أو نص الملاحظة" },
      { status: 400, headers: noStore },
    );
  }
  const rows = await sql<Note>(
    `insert into notes (owner_id, title, body, pinned)
     values ($1, $2, $3, $4)
     returning *`,
    [owner.ownerId, title || "ملاحظة", text, Boolean(body.pinned)],
  );
  return Response.json({ note: rows[0] }, { status: 201, headers: noStore });
}

export async function PATCH(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    title?: string;
    body?: string;
    pinned?: boolean;
  };
  if (!body.id) {
    return Response.json({ error: "معرّف مطلوب" }, { status: 400, headers: noStore });
  }
  const rows = await sql<Note>(
    `update notes set
       title = coalesce($3, title),
       body = coalesce($4, body),
       pinned = coalesce($5, pinned),
       updated_at = now()
     where id = $1 and owner_id = $2
     returning *`,
    [
      body.id,
      owner.ownerId,
      body.title === undefined ? null : body.title.trim(),
      body.body === undefined ? null : body.body.trim(),
      body.pinned === undefined ? null : Boolean(body.pinned),
    ],
  );
  if (!rows[0]) {
    return Response.json({ error: "غير موجود" }, { status: 404, headers: noStore });
  }
  return Response.json({ note: rows[0] }, { headers: noStore });
}

export async function DELETE(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return Response.json({ error: "معرّف مطلوب" }, { status: 400, headers: noStore });
  }
  await sql("delete from notes where id = $1 and owner_id = $2", [
    id,
    owner.ownerId,
  ]);
  return new Response(null, { status: 204, headers: noStore });
}
