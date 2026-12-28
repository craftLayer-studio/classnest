import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach } from "vitest";
import { istInstant } from "@/domain";
import type { Db } from "../db/client";
import { createMemoryDb } from "../db/pglite";
import * as t from "../db/schema";
import { DEMO, seedDemo } from "../seed";
import type { Ctx } from "./core";

/** A Wednesday at 4:20 pm IST: "10 Science B (evening)" started at 4:00 pm, "12 Physics JEE" starts at 5:30 pm. */
export const TODAY = "2026-11-25";
export const at = (minuteOfDay: number) => istInstant(TODAY, minuteOfDay);
export const NOW = at(16 * 60 + 20);
export const BASE = "http://test.local";

/** The demo institute with a context for each role. */
async function demoWorld(db: Db) {
  const ctxFor = async (phone: string): Promise<Ctx> => {
    const [u] = await db.select().from(t.users).where(eq(t.users.phone, phone));
    return { db, orgId: u.orgId, userId: u.id, role: u.role, now: NOW, baseUrl: BASE };
  };
  return {
    db,
    owner: await ctxFor(DEMO.owner.phone),
    staff: await ctxFor(DEMO.staff.phone),
    arjun: await ctxFor(DEMO.teacher.phone),
    kavita: await ctxFor(DEMO.teacher2.phone),
    batch: async (prefix: string) => {
      const all = await db.select().from(t.batches).where(eq(t.batches.orgId, DEMO.orgId));
      return all.find((b) => b.name.startsWith(prefix))!;
    },
    student: async (name: string) => (await db.select().from(t.students).where(eq(t.students.name, name)))[0],
    todayMarks: async () => db.select().from(t.attendance).where(eq(t.attendance.date, TODAY)),
    messagesNow: async (template: string) => (await db.select().from(t.outbox).where(eq(t.outbox.template, template))).filter((m) => m.createdAt.getTime() >= NOW),
  };
}

export type World = Awaited<ReturnType<typeof demoWorld>>;

/**
 * Test helper: one seeded in-memory database per test file. Each test runs inside a transaction that is
 * rolled back afterwards, which is much faster than building a new database for every test.
 */
export function setUpDemoWorld(): { current: World } {
  const world = {} as { current: World };
  let db: Db;
  let rollBack: () => void;
  let done: Promise<unknown>;
  beforeAll(async () => {
    db = await createMemoryDb();
    await seedDemo(db, NOW);
  }, 60_000);
  beforeEach(async () => {
    await new Promise<void>((ready, failed) => {
      done = db
        .transaction(async (tx) => {
          world.current = await demoWorld(tx as unknown as Db);
          const finished = new Promise<never>((_, reject) => (rollBack = () => reject(new Error("roll back"))));
          ready();
          await finished;
        })
        .catch(failed);
    });
  });
  afterEach(async () => {
    rollBack();
    await done;
  });
  return world;
}
