import { beforeEach, describe, expect, it } from "vitest";
import { count, eq } from "drizzle-orm";
import { addDays } from "@/domain";
import * as t from "../db/schema";
import { DEMO } from "../seed";
import { at, BASE, NOW, TODAY, setUpDemoWorld, type World } from "./test-world";
import {
  admitEnquiry,
  admitStudent,
  cardScan,
  defaulterList,
  deleteStudent,
  feeOverview,
  getConsentRequest,
  getReceipt,
  listBatches,
  listEnquiries,
  listStudents,
  ownerDashboard,
  parentPage,
  recordPayment,
  reminderSweep,
  resendConsent,
  selfCheckIn,
  sendFeeReminder,
  studentDetail,
  testDetail,
  todayBoard,
} from ".";

const world = setUpDemoWorld();
let w: World;
beforeEach(() => {
  w = world.current;
});

const rowsOf = async (table: typeof t.attendance | typeof t.marks | typeof t.enrolments | typeof t.consentRequests | typeof t.instalments | typeof t.payments, studentId: string) =>
  (await w.db.select({ n: count() }).from(table).where(eq(table.studentId, studentId)))[0].n;

/** Vihaan Gupta: paid the first instalment only, so he has a receipt and overdue fees. */
describe("erasing a student who has paid", () => {
  it("keeps every payment and every receipt exactly as it was", async () => {
    const s = await w.student("Vihaan Gupta");
    await recordPayment(w.staff, { studentId: s.id, amountPaise: 50_000, mode: "cash" });
    const payments = () => w.db.select().from(t.payments).orderBy(t.payments.id);
    const before = await payments();
    const mine = before.filter((p) => p.studentId === s.id);
    expect(mine.length).toBeGreaterThanOrEqual(2);
    const receiptsBefore = await Promise.all(mine.map((p) => getReceipt(w.db, p.receiptToken)));

    expect(await deleteStudent(w.owner, s.id)).toEqual({ receiptsKept: mine.length });

    expect(await payments()).toEqual(before);
    const receiptsAfter = await Promise.all(mine.map((p) => getReceipt(w.db, p.receiptToken)));
    expect(receiptsAfter).toEqual(receiptsBefore);
    expect(receiptsAfter[0]).toMatchObject({ student: "Vihaan Gupta", guardian: "Ramesh Gupta" });
  });

  it("gives the next receipt the next number", async () => {
    const s = await w.student("Vihaan Gupta");
    const first = await recordPayment(w.staff, { studentId: s.id, amountPaise: 10_000, mode: "cash" });
    await deleteStudent(w.owner, s.id);
    const other = await w.student("Arjun Rathore");
    const next = await recordPayment(w.staff, { studentId: other.id, amountPaise: 10_000, mode: "cash" });
    const seq = (no: string) => Number(no.split("/").pop());
    expect(seq(next.receiptNo)).toBe(seq(first.receiptNo) + 1);
  });

  it("erases what the receipts do not need and rotates the card and the parent link", async () => {
    const s = await w.student("Aarav Sharma");
    const [link] = await w.db.select().from(t.consentRequests).where(eq(t.consentRequests.studentId, s.id));
    await deleteStudent(w.owner, s.id);

    for (const table of [t.attendance, t.marks, t.enrolments, t.consentRequests]) expect(await rowsOf(table, s.id)).toBe(0);
    const left = await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, s.id));
    expect(left.every((i) => i.paidPaise > 0)).toBe(true);
    expect(await parentPage(w.db, s.parentToken, NOW)).toBeNull();
    expect(await getConsentRequest(w.db, link.token)).toBeNull();
    await expect(selfCheckIn(w.db, DEMO.entranceToken, s.cardToken, NOW)).rejects.toThrow(/not recognised/);
    await expect(cardScan(w.staff, s.cardToken)).rejects.toThrow(/not recognised/);
  });

  it("hides the student from every staff list", async () => {
    const s = await w.student("Vihaan Gupta");
    const evening = { ...w.owner, now: at(20 * 60) };
    const { receiptNo } = await recordPayment(w.staff, { studentId: s.id, amountPaise: 10_000, mode: "cash" });
    expect((await defaulterList(evening)).map((d) => d.studentId)).toContain(s.id);
    const overdueBefore = (await ownerDashboard(evening)).fees;
    await deleteStudent(w.owner, s.id);

    expect((await listStudents(w.staff)).map((x) => x.id)).not.toContain(s.id);
    await expect(studentDetail(w.staff, s.id)).rejects.toThrow(/not found/);
    expect((await todayBoard(evening)).batches.flatMap((b) => b.students.map((x) => x.id))).not.toContain(s.id);
    const [test] = await w.db.select().from(t.tests).where(eq(t.tests.name, "Unit Test 2: Electricity"));
    expect((await testDetail(w.owner, test.id)).rows.map((r) => r.studentId)).not.toContain(s.id);
    expect((await defaulterList(evening)).map((d) => d.studentId)).not.toContain(s.id);
    expect((await feeOverview(evening)).upcoming.map((u) => u.studentId)).not.toContain(s.id);
    // The money stays visible: receipts are still in the payment list and in this month's total.
    expect((await feeOverview(evening)).recent.map((r) => r.receiptNo)).toContain(receiptNo);
    const after = (await ownerDashboard(evening)).fees;
    expect(after.overdueNow).toBeLessThan(overdueBefore.overdueNow);
    expect(after.collectedThisMonth).toBe(overdueBefore.collectedThisMonth);
  });

  it("stops dues reminders, late fees, new payments and consent messages", async () => {
    const s = await w.student("Vihaan Gupta");
    const [g] = await w.db.select().from(t.guardians).where(eq(t.guardians.id, s.guardianId));
    // Make one part-paid instalment that would be due for a reminder and a late fee.
    await recordPayment(w.staff, { studentId: s.id, amountPaise: 10_000, mode: "cash" });
    await w.db.update(t.instalments).set({ remindersSent: "", lateFeePaise: 0 }).where(eq(t.instalments.studentId, s.id));
    await deleteStudent(w.owner, s.id);
    const before = await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, s.id));

    await reminderSweep(w.db, DEMO.orgId, NOW, BASE);
    expect((await w.messagesNow("fee_reminder")).filter((m) => m.toPhone === g.phone)).toHaveLength(0);
    expect(await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, s.id))).toEqual(before);
    await expect(sendFeeReminder(w.staff, s.id)).rejects.toThrow(/not found/);
    await expect(recordPayment(w.staff, { studentId: s.id, amountPaise: 100, mode: "cash" })).rejects.toThrow(/not found/);
    await expect(resendConsent(w.staff, s.id)).rejects.toThrow(/not found/);
    await expect(deleteStudent(w.owner, s.id)).rejects.toThrow(/not found/);
  });

  it("frees the seat and lets the same child join again", async () => {
    const s = await w.student("Aarav Sharma");
    const morning = async () => (await listBatches(w.db, DEMO.orgId)).find((b) => b.name.startsWith("10 Science A"))!;
    const before = await morning();
    const [g] = await w.db.select().from(t.guardians).where(eq(t.guardians.id, s.guardianId));
    await deleteStudent(w.owner, s.id);
    expect((await morning()).enrolled).toBe(before.enrolled - 1);
    const again = await admitStudent(w.staff, { name: "Aarav Sharma", grade: "Class 10", isMinor: true, guardianName: g.name, guardianPhone: g.phone, relation: "Father", batchIds: [before.id], discountPaise: 0, firstDue: TODAY });
    expect(again.studentId).not.toBe(s.id);
    expect((await morning()).enrolled).toBe(before.enrolled);
  });

  it("removes the names and phone from the enquiry the student came from", async () => {
    const [enquiry] = (await listEnquiries(w.staff)).filter((e) => e.stage === "fee_discussed");
    const b = await w.batch("12 Physics");
    const { studentId } = await admitEnquiry(w.staff, enquiry.id, { batchIds: [b.id], discountPaise: 0, firstDue: addDays(TODAY, -1) });
    await recordPayment(w.staff, { studentId, amountPaise: 10_000, mode: "cash" });
    await deleteStudent(w.owner, studentId);
    const after = (await listEnquiries(w.staff)).find((e) => e.id === enquiry.id)!;
    expect(after).toMatchObject({ stage: "admitted", studentName: "Erased", guardianName: "Erased", phone: "", note: "", studentId: null });
  });
});

describe("erasing a student without payments", () => {
  it("deletes the record completely", async () => {
    const s = await w.student("Meher Arora");
    const [{ n: paymentsBefore }] = await w.db.select({ n: count() }).from(t.payments);
    expect(await rowsOf(t.payments, s.id)).toBe(0);
    expect(await deleteStudent(w.owner, s.id)).toEqual({ receiptsKept: 0 });
    expect(await w.student("Meher Arora")).toBeUndefined();
    expect(await rowsOf(t.instalments, s.id)).toBe(0);
    expect((await w.db.select({ n: count() }).from(t.payments))[0].n).toBe(paymentsBefore);
  });

  it("is for the owner of the same institute only", async () => {
    const s = await w.student("Meher Arora");
    await expect(deleteStudent(w.staff, s.id)).rejects.toThrow(/access/);
    await expect(deleteStudent(w.arjun, s.id)).rejects.toThrow(/access/);
    await expect(deleteStudent({ ...w.owner, orgId: "org_other" }, s.id)).rejects.toThrow(/not found/);
  });
});
