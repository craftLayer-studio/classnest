/* pnpm db:migrate — apply the committed Drizzle SQL migrations to DATABASE_URL (plain Node `pg`). */
import { createNodePgDb } from "./postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Point it at the Postgres database to migrate.");
  const { pool } = await createNodePgDb(url, { migrate: true });
  await pool.end();
  console.log("Migrations applied.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
  console.error(err);
  process.exit(1);
});
