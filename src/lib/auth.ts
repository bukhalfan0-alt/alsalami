import { createHash } from "node:crypto";
import { getIdentity } from "../../cursor/identity";
import { ensureSeed } from "./seed";

function cookieValue(request: Request, name: string): string {
  const raw = request.headers.get("cookie") || "";
  const parts = raw.split(";").map((p) => p.trim());
  for (const part of parts) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i) === name) {
      return decodeURIComponent(part.slice(i + 1));
    }
  }
  return "";
}

function familyOwnerId(key: string): string {
  const digest = createHash("sha256").update(key).digest("hex").slice(0, 24);
  return `family:${digest}`;
}

export async function requireOwner(request: Request): Promise<
  | { ownerId: string; name: string; email: string }
  | Response
> {
  const identity = await getIdentity(request);
  if (identity.verified) {
    await ensureSeed(identity.sub);
    return {
      ownerId: identity.sub,
      name: identity.name || "مستخدم",
      email: identity.email || "",
    };
  }

  const familyKey = process.env.FAMILY_ACCESS_KEY?.trim() ?? "";
  if (familyKey !== "") {
    const provided =
      request.headers.get("x-family-key")?.trim() ||
      cookieValue(request, "family_key");
    if (provided && provided === familyKey) {
      const ownerId = familyOwnerId(familyKey);
      await ensureSeed(ownerId);
      return { ownerId, name: "العائلة", email: "" };
    }
    return Response.json(
      { error: "unauthorized", reason: "family_key_required" },
      { status: 401 },
    );
  }

  return Response.json(
    { error: "unauthorized", reason: identity.reason },
    { status: 401 },
  );
}
