import type { Db } from "../db/client";
import { orgs } from "../db/schema";
import { reminderSweep } from "./fees";

/**
 * Background jobs for every institute: fee reminders and late fees. Safe to run repeatedly (idempotent).
 * Attendance is not a job: only a person closing a register marks students absent.
 */
export async function runJobs(db: Db, now: number, baseUrl: string) {
  const all = await db.select({ id: orgs.id }).from(orgs);
  const out = [];
  for (const o of all) {
    const reminders = await reminderSweep(db, o.id, now, baseUrl);
    out.push({ orgId: o.id, reminders });
  }
  return out;
}
