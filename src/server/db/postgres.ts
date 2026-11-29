/* node-postgres databases: a shared pool for plain Node (DATABASE_URL) and a per-request pool for Workers. */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import { MIGRATIONS_FOLDER, type Db } from "./types";

/** Long-lived pool for a Node server or CLI. Applies committed migrations when `migrate` is true. */
export async function createNodePgDb(url: string, opts: { migrate: boolean }): Promise<{ db: Db; pool: Pool }> {
  const pool = new Pool({ connectionString: url, max: 5 });
  const db = drizzle(pool, { schema }) as unknown as Db;
  if (opts.migrate) {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db as never, { migrationsFolder: MIGRATIONS_FOLDER });
  }
  return { db, pool };
}

/**
 * Per-request database for Cloudflare Workers. Hyperdrive does the pooling, so each request gets its
 * own short-lived pool (`maxUses: 1`) and nothing is shared across requests. No migrations or seeding
 * here: run `pnpm db:migrate` and `pnpm db:seed` against the database before deploying.
 */
export function createRequestPgDb(connectionString: string): Db {
  const pool = new Pool({ connectionString, max: 1, maxUses: 1 });
  return drizzle(pool, { schema }) as unknown as Db;
}
