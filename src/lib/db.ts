import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

type DbGlobal = {
  __glucosePool?: pg.Pool;
  __glucoseLocal?: Promise<PGlite>;
  __glucoseSeedLocks?: Map<string, Promise<void>>;
};

const g = globalThis as typeof globalThis & DbGlobal;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    g.__glucosePool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await g.__glucosePool.query(text, params)).rows as T[];
  }
  g.__glucoseLocal ??= startLocal().catch((error: unknown) => {
    g.__glucoseLocal = undefined;
    throw error;
  });
  return (await (await g.__glucoseLocal).query<T>(text, params)).rows;
}

export function seedLock(ownerId: string, work: () => Promise<void>): Promise<void> {
  g.__glucoseSeedLocks ??= new Map();
  const existing = g.__glucoseSeedLocks.get(ownerId);
  if (existing) return existing;
  const pending = work().finally(() => {
    g.__glucoseSeedLocks?.delete(ownerId);
  });
  g.__glucoseSeedLocks.set(ownerId, pending);
  return pending;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
