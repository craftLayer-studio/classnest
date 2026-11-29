import type { Db } from "./types";

export type { Db } from "./types";

/** True inside the Cloudflare Workers runtime (workerd). */
export function isWorkers(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

async function createAppDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { createNodePgDb } = await import("./postgres");
    return (await createNodePgDb(url, { migrate: true })).db;
  }
  const { createFileDb } = await import("./pglite");
  return createFileDb();
}

const globalForDb = globalThis as unknown as { classnestDb?: Promise<Db> };

/**
 * App database.
 * - Cloudflare Workers: a new node-postgres client per call over the HYPERDRIVE binding (never shared
 *   across requests). Call it once per request.
 * - Node: one shared database (DATABASE_URL via `pg`, else the PGlite file DB) that migrates on first
 *   use and seeds the demo institute when empty.
 */
export async function getDb(): Promise<Db> {
  if (isWorkers()) {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const { createRequestPgDb } = await import("./postgres");
    return createRequestPgDb(env.HYPERDRIVE.connectionString);
  }
  if (!globalForDb.classnestDb) {
    globalForDb.classnestDb = (async () => {
      const db = await createAppDb();
      const { seedIfEmpty } = await import("../seed");
      await seedIfEmpty(db);
      return db;
    })().catch((err) => {
      globalForDb.classnestDb = undefined;
      throw err;
    });
  }
  return globalForDb.classnestDb;
}
