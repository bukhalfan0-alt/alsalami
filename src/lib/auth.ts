import { randomBytes } from "node:crypto";
import { getIdentity, requireIdentity } from "../../cursor/identity";
import { sql } from "./db";
import type { UserSettings } from "./types";

export async function requireOwner(request: Request): Promise<
  | { ownerId: string; name: string; email: string }
  | Response
> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  await ensureSettings(identity.sub, identity.name || "");
  return {
    ownerId: identity.sub,
    name: identity.name || "مستخدم",
    email: identity.email || "",
  };
}

export async function optionalOwner(request: Request) {
  const identity = await getIdentity(request);
  if (!identity.verified) return null;
  await ensureSettings(identity.sub, identity.name || "");
  return {
    ownerId: identity.sub,
    name: identity.name || "مستخدم",
    email: identity.email || "",
  };
}

export async function ownerFromSiriToken(
  token: string,
): Promise<string | null> {
  const trimmed = token.trim();
  if (!trimmed) return null;
  const rows = await sql<UserSettings>(
    "select * from user_settings where siri_token = $1 limit 1",
    [trimmed],
  );
  return rows[0]?.owner_id ?? null;
}

export async function ensureSettings(
  ownerId: string,
  displayName = "",
): Promise<UserSettings> {
  const existing = await sql<UserSettings>(
    "select * from user_settings where owner_id = $1 limit 1",
    [ownerId],
  );
  if (existing[0]) {
    if (displayName && existing[0].display_name !== displayName) {
      await sql(
        "update user_settings set display_name = $2 where owner_id = $1",
        [ownerId, displayName],
      );
      return { ...existing[0], display_name: displayName };
    }
    return existing[0];
  }
  const siriToken = randomBytes(18).toString("base64url");
  const created = await sql<UserSettings>(
    `insert into user_settings (owner_id, siri_token, display_name)
     values ($1, $2, $3)
     returning *`,
    [ownerId, siriToken, displayName],
  );
  return created[0]!;
}

export async function rotateSiriToken(ownerId: string): Promise<UserSettings> {
  const siriToken = randomBytes(18).toString("base64url");
  const rows = await sql<UserSettings>(
    `update user_settings set siri_token = $2 where owner_id = $1 returning *`,
    [ownerId, siriToken],
  );
  if (rows[0]) return rows[0];
  return ensureSettings(ownerId);
}

export const noStore = {
  "cache-control": "private, no-store",
};
