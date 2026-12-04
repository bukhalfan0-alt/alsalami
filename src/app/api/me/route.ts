import { ensureSettings, noStore, requireOwner } from "@/lib/auth";
import { greetingForHour, nowParts } from "@/lib/time";

export async function GET(request: Request) {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const settings = await ensureSettings(owner.ownerId, owner.name);
  const clock = nowParts();
  return Response.json(
    {
      name: owner.name,
      email: owner.email,
      timezone: settings.timezone,
      greeting: greetingForHour(),
      clock,
      hasSiriToken: Boolean(settings.siri_token),
    },
    { headers: noStore },
  );
}
