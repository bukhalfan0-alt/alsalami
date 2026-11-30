export async function POST(request: Request) {
  const familyKey = process.env.FAMILY_ACCESS_KEY?.trim() ?? "";
  if (familyKey === "") {
    return Response.json(
      { error: "تسجيل العائلة غير مفعّل على هذا السيرفر" },
      { status: 400 },
    );
  }

  const body = (await request.json()) as { key?: string };
  const key = body.key?.trim() || "";
  if (!key || key !== familyKey) {
    return Response.json({ error: "مفتاح غير صحيح" }, { status: 401 });
  }

  const secure = request.url.startsWith("https:");
  const cookie = [
    `family_key=${encodeURIComponent(key)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=2592000",
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");

  return Response.json(
    { ok: true },
    {
      headers: {
        "set-cookie": cookie,
        "cache-control": "private, no-store",
      },
    },
  );
}

export async function DELETE() {
  return Response.json(
    { ok: true },
    {
      headers: {
        "set-cookie":
          "family_key=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
        "cache-control": "private, no-store",
      },
    },
  );
}
