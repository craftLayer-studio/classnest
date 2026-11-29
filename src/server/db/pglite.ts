/*
 * Embedded PGlite databases for development (file) and tests (memory).
 * Only imported dynamically from client.ts. The Cloudflare build aliases this module away
 * (see next.config.ts), so PGlite and its WASM never reach the Worker bundle.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";
import { MIGRATIONS_FOLDER, type Db } from "./types";

/** In-memory PGlite with migrations applied. Used by tests. */
export async function createMemoryDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return db;
}

/** File-backed PGlite at PGLITE_DIR (default ./.data/pglite) with migrations applied. Used by `pnpm dev`. */
export async function createFileDb(): Promise<Db> {
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data/pglite");
  mkdirSync(dir, { recursive: true });
  const db = drizzle(new PGlite(dir), { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return db;
}
