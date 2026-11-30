import { requireIdentity } from "../../cursor/identity";
import { ensureSeed } from "./seed";

export async function requireOwner(request: Request): Promise<
  | { ownerId: string; name: string; email: string }
  | Response
> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  await ensureSeed(identity.sub);
  return {
    ownerId: identity.sub,
    name: identity.name || "مستخدم",
    email: identity.email || "",
  };
}
