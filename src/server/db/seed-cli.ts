/*
 * pnpm db:seed — seed the demo institute (Shikhar Demo Academy, fictional) into DATABASE_URL, or the
 * PGlite file DB when DATABASE_URL is empty. Idempotent: does nothing when the demo institute already
 * exists. `pnpm db:seed --reset` deletes and recreates the demo institute only.
 */
import { eq } from "drizzle-orm";
import * as t from "./schema";
import { DEMO, resetDemo, seedDemo } from "../seed";
import type { Db } from "./types";

async function open(): Promise<{ db: Db; close: () => Promise<void> }> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { createNodePgDb } = await import("./postgres");
    const { db, pool } = await createNodePgDb(url, { migrate: true });
    return { db, close: () => pool.end() };
  }
  const { createFileDb } = await import("./pglite");
  const db = await createFileDb();
  return { db, close: async () => {} };
}

async function main() {
  const { db, close } = await open();
  if (process.argv.includes("--reset")) {
    await resetDemo(db);
    console.log("Reset and seeded Shikhar Demo Academy (demo data).");
  } else {
    const existing = await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.id, DEMO.orgId));
    if (existing.length > 0) {
      console.log("Shikhar Demo Academy already present; nothing to do.");
    } else {
      await seedDemo(db);
      console.log("Seeded Shikhar Demo Academy (demo data).");
    }
  }
  await close();
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
  console.error(err);
  process.exit(1);
});
