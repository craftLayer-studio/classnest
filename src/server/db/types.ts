import path from "node:path";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import type * as schema from "./schema";

/**
 * One Drizzle type for every driver. PGlite (file in dev, memory in tests) and node-postgres
 * (DATABASE_URL, or Hyperdrive on Cloudflare Workers) share the same query builder API; we type
 * against the PGlite flavour. Type-only import: no PGlite code is loaded from here.
 */
export type Db = PgliteDatabase<typeof schema>;

/** Committed drizzle-kit SQL migrations. Read from disk only on Node (never on Workers). */
export const MIGRATIONS_FOLDER = path.join(process.cwd(), "src/server/db/migrations");
