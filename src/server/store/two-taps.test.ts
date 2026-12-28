import { beforeEach, describe, expect, it } from "vitest";
import { count, eq } from "drizzle-orm";
import { onlyMapped, readStudentSheet } from "@/domain";
import type { Db } from "../db/client";
import { createMemoryDb } from "../db/pglite";
import * as t from "../db/schema";
import { DEMO, resetDemo, seedDemo } from "../seed";
import { BASE, NOW } from "./test-world";
import { listBatches, markMessage, prepareImportConsent, recordPayment, reminderSweep, runImport, sendList, undoImport, type Ctx, type ImportInput } from ".";

/*
 * Two requests at the same moment. These tests need a database of their own: the shared test world runs every
 * test inside one transaction, where two requests can never meet.
 */
let db: Db;
let owner: Ctx;
let staff: Ctx;

beforeEach(async () => {
  db = await createMemoryDb();
  await seedDemo(db, NOW);
  const ctxFor = async (phone: string): Promise<Ctx> => {
    const [u] = await db.select().from(t.users).where(eq(t.users.phone, phone));
    return { db, orgId: u.orgId, userId: u.id, role: u.role, now: NOW, baseUrl: BASE };
  };
  owner = await ctxFor(DEMO.owner.phone);
  staff = await ctxFor(DEMO.staff.phone);
});

const statuses = (results: PromiseSettledResult<unknown>[]) => results.map((r) => r.status).sort();

async function sheet(text: string): Promise<ImportInput> {
  const s = readStudentSheet(text);
  const batch = (await listBatches(db, DEMO.orgId)).find((b) => b.name.startsWith("10 Science B"))!;
  return { ...onlyMapped(s, s.columns), fileName: "students.csv", batchFor: {}, defaultBatchId: batch.id, newFeesFrom: null };
}

describe("student import", () => {
  const TEXT = "Student Name\tMobile\tClass\tPending\nOm Sen\t9810000001\t10\t7000\nIra Sen\t9810000001\t8\t0";

  it("creates each student once when the button is tapped twice", async () => {
    const input = await sheet(TEXT);
    const results = await Promise.all([runImport(owner, input), runImport(staff, input)]);
    expect(results.map((r) => r.created).sort()).toEqual([0, 2]);
    expect((await db.select({ n: count() }).from(t.imports))[0].n).toBe(1);
    expect(await db.select().from(t.instalments).where(eq(t.instalments.kind, "opening"))).toHaveLength(1);
  });

  it("is either undone or paid, never both", async () => {
    const { importId } = await runImport(owner, await sheet(TEXT));
    const [om] = await db.select().from(t.students).where(eq(t.students.name, "Om Sen"));
    const results = await Promise.allSettled([undoImport(owner, importId!), recordPayment(staff, { studentId: om.id, amountPaise: 100, mode: "cash" })]);
    expect(statuses(results)).toEqual(["fulfilled", "rejected"]);
    const [{ n: receipts }] = await db.select({ n: count() }).from(t.payments).where(eq(t.payments.studentId, om.id));
    const [{ n: rows }] = await db.select({ n: count() }).from(t.students).where(eq(t.students.id, om.id));
    expect(receipts).toBe(rows);
  });
});

describe("send list", () => {
  it("gets one reminder per family when the daily job runs twice at the same moment", async () => {
    const first = await Promise.all([reminderSweep(db, DEMO.orgId, NOW, BASE), reminderSweep(db, DEMO.orgId, NOW, BASE)]);
    const items = (await db.select().from(t.outbox).where(eq(t.outbox.template, "fee_reminder"))).filter((m) => m.createdAt.getTime() === NOW && m.guardianId);
    expect(items.length).toBeGreaterThan(0);
    expect(new Set(items.map((m) => m.guardianId)).size).toBe(items.length);
    expect(first.reduce((sum, r) => sum + r.sent + r.calls, 0)).toBe(items.length);
    const stages = await db.select({ sent: t.instalments.remindersSent }).from(t.instalments);
    expect(stages.every(({ sent }) => new Set(sent.split(",")).size === sent.split(",").length)).toBe(true);
  });

  it("takes only one answer when two people mark the same message", async () => {
    const [item] = (await sendList(staff)).toSend;
    const results = await Promise.allSettled([markMessage(staff, item.id, "sent"), markMessage(owner, item.id, "skipped")]);
    expect(statuses(results)).toEqual(["fulfilled", "rejected"]);
  });

  it("asks each parent of an import once when the button is tapped twice", async () => {
    const { importId } = await runImport(owner, await sheet("Student Name\tMobile\tClass\nOm Sen\t9810000001\t10"));
    const results = await Promise.all([prepareImportConsent(owner, importId!), prepareImportConsent(staff, importId!)]);
    expect(results.map((r) => r.prepared).sort()).toEqual([0, 1]);
  });
});

describe("demo reset", () => {
  it("works after a visitor has used the new features", async () => {
    const { importId } = await runImport(owner, await sheet("Student Name\tMobile\tClass\nOm Sen\t9810000001\t10"));
    await prepareImportConsent(owner, importId!);
    await markMessage(owner, (await sendList(owner)).toSend[0].id, "sent");
    await resetDemo(db, NOW);
    expect((await db.select({ n: count() }).from(t.imports))[0].n).toBe(0);
    expect(await db.select().from(t.students).where(eq(t.students.name, "Om Sen"))).toHaveLength(0);
  });
});
