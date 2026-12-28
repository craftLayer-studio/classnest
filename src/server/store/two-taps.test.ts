import { beforeEach, describe, expect, it } from "vitest";
import { count, eq } from "drizzle-orm";
import { onlyMapped, readStudentSheet } from "@/domain";
import type { Db } from "../db/client";
import { createMemoryDb } from "../db/pglite";
import * as t from "../db/schema";
import { DEMO, resetDemo, seedDemo } from "../seed";
import { BASE, NOW, TODAY } from "./test-world";
import { acceptClaim, closeDay, daySheet, listBatches, listClaims, markMessage, prepareImportConsent, recordPayment, refundPayment, reminderSweep, runImport, sendList, undoImport, voidPayment, type Ctx, type ImportInput } from ".";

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

describe("money", () => {
  const dues = async (studentId: string) => (await db.select().from(t.instalments).where(eq(t.instalments.studentId, studentId))).reduce((sum, i) => sum + i.paidPaise, 0);
  const receipts = async (studentId: string) => db.select().from(t.payments).where(eq(t.payments.studentId, studentId));
  const student = async (name: string) => (await db.select().from(t.students).where(eq(t.students.name, name)))[0];

  it("makes one receipt when Record payment is tapped twice", async () => {
    const { id } = await student("Vihaan Gupta");
    const before = { paid: await dues(id), receipts: (await receipts(id)).length };
    const input = { studentId: id, amountPaise: 100_000, mode: "cash" as const, requestKey: "one-form" };
    const [a, b] = await Promise.all([recordPayment(staff, input), recordPayment(staff, input)]);
    expect(a).toEqual(b);
    expect(await dues(id)).toBe(before.paid + 100_000);
    expect(await receipts(id)).toHaveLength(before.receipts + 1);
  });

  it("does not hide a changed amount behind the receipt that was already saved", async () => {
    const { id } = await student("Vihaan Gupta");
    const input = { studentId: id, amountPaise: 100_000, mode: "cash" as const, requestKey: "changed-form" };
    const { receiptNo } = await recordPayment(staff, input);
    const count = (await receipts(id)).length;
    await expect(recordPayment(staff, { ...input, amountPaise: 80_000 })).rejects.toThrow(`Receipt ${receiptNo} for ₹1,000 is already saved`);
    expect(await receipts(id)).toHaveLength(count);
  });

  it("puts one UPI reference on one receipt when two students are booked at once", async () => {
    const [a, b] = [await student("Vihaan Gupta"), await student("Arjun Rathore")];
    const upi = (studentId: string) => recordPayment(staff, { studentId, amountPaise: 100_000, mode: "upi", reference: "999988887777" });
    expect(statuses(await Promise.allSettled([upi(a.id), upi(b.id)]))).toEqual(["fulfilled", "rejected"]);
  });

  it("cancels and refunds a receipt once", async () => {
    const { id } = await student("Vihaan Gupta");
    const before = await dues(id);
    const { receiptNo } = await recordPayment(staff, { studentId: id, amountPaise: 100_000, mode: "cash" });
    const paymentId = (await receipts(id)).find((p) => p.receiptNo === receiptNo)!.id;
    expect(statuses(await Promise.allSettled([voidPayment(owner, paymentId, "Wrong student"), voidPayment(owner, paymentId, "Wrong student")]))).toEqual(["fulfilled", "rejected"]);
    expect(await dues(id)).toBe(before);
    const refund = () => refundPayment(owner, { paymentId, amountPaise: 100_000, mode: "cash", reason: "Wrong student" });
    expect(statuses(await Promise.allSettled([refund(), refund()]))).toEqual(["fulfilled", "rejected"]);
    expect(await db.select().from(t.refunds)).toHaveLength(1);
  });

  it("accepts a claim once, also while the desk records the same payment", async () => {
    const [claim] = (await listClaims(staff)).pending;
    const before = (await receipts(claim.studentId)).length;
    const desk = recordPayment(staff, { studentId: claim.studentId, amountPaise: claim.amount, mode: "upi", reference: claim.reference });
    expect(statuses(await Promise.allSettled([acceptClaim(staff, claim.id), acceptClaim(owner, claim.id), desk]))).toEqual(["fulfilled", "rejected", "rejected"]);
    expect(await receipts(claim.studentId)).toHaveLength(before + 1);
  });

  it("closes a day once, and a payment at that moment is either counted or refused", async () => {
    const day = await daySheet(staff, TODAY);
    const close = () => closeDay(staff, { date: TODAY, countedPaise: day.cash, stamp: day.stamp });
    const { id } = await student("Vihaan Gupta");
    const results = await Promise.allSettled([close(), close(), recordPayment(staff, { studentId: id, amountPaise: 100_000, mode: "cash" })]);
    expect(statuses(results)).toEqual(["fulfilled", "rejected", "rejected"]);
    expect(await db.select().from(t.dayCloses)).toHaveLength(1);
  });
});

describe("demo reset", () => {
  it("works after a visitor has used the new features", async () => {
    const { importId } = await runImport(owner, await sheet("Student Name\tMobile\tClass\nOm Sen\t9810000001\t10"));
    await prepareImportConsent(owner, importId!);
    await markMessage(owner, (await sendList(owner)).toSend[0].id, "sent");
    const [claim] = (await listClaims(owner)).pending;
    const { receiptNo } = await acceptClaim(owner, claim.id);
    const [p] = await db.select().from(t.payments).where(eq(t.payments.receiptNo, receiptNo));
    await voidPayment(owner, p.id, "Wrong student");
    await refundPayment(owner, { paymentId: p.id, amountPaise: 100, mode: "cash", reason: "Wrong student" });
    const day = await daySheet(owner, TODAY);
    await closeDay(owner, { date: TODAY, countedPaise: day.cash, stamp: day.stamp });
    await resetDemo(db, NOW);
    for (const table of [t.dayCloses, t.refunds]) expect(await db.select().from(table)).toHaveLength(0);
    expect((await db.select({ n: count() }).from(t.imports))[0].n).toBe(0);
    expect(await db.select().from(t.students).where(eq(t.students.name, "Om Sen"))).toHaveLength(0);
  });
});
