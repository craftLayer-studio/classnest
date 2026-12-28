import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { addDays } from "@/domain";
import * as t from "../db/schema";
import { DEMO } from "../seed";
import { NOW, setUpDemoWorld, TODAY, type World } from "./test-world";
import {
  acceptClaim,
  claimPayment,
  closeDay,
  dayCloseList,
  daySheet,
  deleteStudent,
  getReceipt,
  listClaims,
  listPayments,
  ownerDashboard,
  parentPage,
  recordPayment,
  refundPayment,
  rejectClaim,
  sendList,
  updateSettings,
  voidPayment,
  type Ctx,
} from ".";

const world = setUpDemoWorld();
let w: World;
let kabir: typeof t.students.$inferSelect;

/** Kabir Jain owes two instalments of ₹2,000. No payment of the demo data falls on the test day. */
beforeEach(async () => {
  w = world.current;
  kabir = await w.student("Kabir Jain");
  const [old] = await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, kabir.id));
  await w.db.delete(t.instalments).where(eq(t.instalments.studentId, kabir.id));
  await w.db.insert(t.instalments).values([1, 2].map((seq) => ({ id: `ins_k${seq}`, orgId: DEMO.orgId, studentId: kabir.id, courseId: old.courseId, seq, dueDate: `2026-1${seq - 1}-10`, amountPaise: 200_000 })));
  await w.db.delete(t.paymentClaims);
  // An institute that never chose a GST type: its GSTIN decides.
  await w.db.update(t.orgs).set({ taxMode: null }).where(eq(t.orgs.id, DEMO.orgId));
  await w.db.delete(t.payments).where(eq(t.payments.paidOn, TODAY));
});

const later = (ctx: Ctx, days: number): Ctx => ({ ...ctx, now: NOW + days * 86_400_000 });
const paid = async () => (await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, kabir.id)).orderBy(t.instalments.seq)).map((i) => i.paidPaise);
const pay = (amountPaise: number, more: Partial<Parameters<typeof recordPayment>[1]> = {}, ctx: Ctx = w.staff) => recordPayment(ctx, { studentId: kabir.id, amountPaise, mode: "cash", ...more });
const paymentOf = async (receiptNo: string) => (await w.db.select().from(t.payments).where(eq(t.payments.receiptNo, receiptNo)))[0];
const number = (receiptNo: string) => Number(receiptNo.split("/").at(-1));
const receipt = async (token: string) => (await getReceipt(w.db, token))!;
const dueNow = async () => (await parentPage(w.db, kabir.parentToken, NOW))!.fees.dueNow;

describe("cancelling a receipt", () => {
  it("puts ₹3,000 back on both instalments, and the next receipt takes the next number", async () => {
    const first = await pay(300_000);
    expect(await paid()).toEqual([200_000, 100_000]);
    const p = await paymentOf(first.receiptNo);

    expect(await voidPayment(w.owner, p.id, "Wrong student")).toMatchObject({ receiptNo: first.receiptNo, fromNewest: false });
    expect(await paid()).toEqual([0, 0]);
    const shown = await receipt(first.receiptToken);
    expect(shown.p).toMatchObject({ status: "void", amountPaise: 300_000, voidReason: "Wrong student", voidedBy: w.owner.userId });

    const second = await pay(100_000);
    expect(number(second.receiptNo)).toBe(number(first.receiptNo) + 1);
    await expect(voidPayment(w.owner, p.id, "Once more")).rejects.toThrow(/already cancelled/);
    expect(await paid()).toEqual([100_000, 0]);
  });

  it("takes an old receipt back from the newest paid instalment, and says so", async () => {
    const { receiptNo } = await pay(300_000);
    const p = await paymentOf(receiptNo);
    await w.db.delete(t.paymentAllocations).where(eq(t.paymentAllocations.paymentId, p.id));
    await pay(50_000);
    expect(await paid()).toEqual([200_000, 150_000]);
    expect(await voidPayment(w.owner, p.id, "Bounced")).toMatchObject({ fromNewest: true });
    // The ₹500 of the newer receipt stays on the instalment it settled.
    expect(await paid()).toEqual([0, 50_000]);
  });

  it("never takes an old receipt out of the money of a newer one", async () => {
    const old = await paymentOf((await pay(200_000)).receiptNo);
    await w.db.delete(t.paymentAllocations).where(eq(t.paymentAllocations.paymentId, old.id));
    const newer = await paymentOf((await pay(200_000)).receiptNo);
    expect(await paid()).toEqual([200_000, 200_000]);
    await voidPayment(w.owner, old.id, "Wrong student");
    expect(await paid()).toEqual([0, 200_000]);
    await voidPayment(w.owner, newer.id, "Wrong student");
    expect(await paid()).toEqual([0, 0]);
  });

  it("needs the owner and a reason, and takes the receipt message off the send list", async () => {
    const { receiptNo } = await pay(100_000);
    const p = await paymentOf(receiptNo);
    await expect(voidPayment(w.staff, p.id, "Wrong student")).rejects.toMatchObject({ status: 403 });
    await expect(refundPayment(w.staff, { paymentId: p.id, amountPaise: 100, mode: "cash", reason: "Left early" })).rejects.toMatchObject({ status: 403 });
    await expect(voidPayment(w.owner, p.id, " no ")).rejects.toThrow(/at least 5/);
    const messages = async () => (await sendList(w.staff)).toSend.filter((m) => m.template === "fee_receipt" && m.student === "Kabir Jain");
    expect(await messages()).toHaveLength(1);
    await voidPayment(w.owner, p.id, "Wrong student");
    expect(await messages()).toHaveLength(0);
  });

  it("leaves the money out of the totals and shows the parent a cancelled receipt", async () => {
    const before = (await ownerDashboard(w.owner)).fees.collectedThisMonth;
    const { receiptNo } = await pay(100_000);
    expect((await ownerDashboard(w.owner)).fees.collectedThisMonth).toBe(before + 100_000);
    await voidPayment(w.owner, (await paymentOf(receiptNo)).id, "Wrong student");
    expect((await ownerDashboard(w.owner)).fees.collectedThisMonth).toBe(before);
    expect((await parentPage(w.db, kabir.parentToken, NOW))!.fees.payments.find((p) => p.receiptNo === receiptNo)).toMatchObject({ isCancelled: true });
  });

  it("works for an erased student", async () => {
    const { receiptNo, receiptToken } = await pay(100_000);
    await deleteStudent(w.owner, kabir.id);
    await voidPayment(w.owner, (await paymentOf(receiptNo)).id, "Paid twice");
    expect((await receipt(receiptToken)).p.status).toBe("void");
  });
});

describe("refunds", () => {
  it("need a cancelled receipt, are never more than it, and happen once", async () => {
    const { receiptNo } = await pay(100_000);
    const paymentId = (await paymentOf(receiptNo)).id;
    const refund = (amountPaise: number) => refundPayment(w.owner, { paymentId, amountPaise, mode: "cash", reason: "Left early" });
    await expect(refund(100_000)).rejects.toThrow(/Cancel the receipt first/);
    await voidPayment(w.owner, paymentId, "Left early");
    await expect(refund(100_001)).rejects.toThrow(/not more than the receipt/);
    await expect(refund(0)).rejects.toThrow(/more than zero/);
    await refund(100_000);
    await expect(refund(1)).rejects.toThrow(/already recorded/);
    expect((await listPayments(w.staff, kabir.id)).find((p) => p.receiptNo === receiptNo)).toMatchObject({ cancelled: { reason: "Left early" }, refund: { amount: 100_000, paidOn: TODAY } });
  });
});

describe("a receipt keeps its own copy", () => {
  it("of the tax and the names, whatever the settings say later", async () => {
    await updateSettings(w.owner, { gstin: null, address: "12 MG Road, Indore" });
    const plain = await pay(118_000);
    const before = await receipt(plain.receiptToken);
    expect(before).toMatchObject({ split: null, taxLine: null, issuer: { name: DEMO.name, address: "12 MG Road, Indore", gstin: null } });

    await updateSettings(w.owner, { gstin: "23ABCDE1234F1Z5", name: "New Name", address: "Elsewhere" });
    const after = await receipt(plain.receiptToken);
    expect(after).toMatchObject({ split: null, issuer: before.issuer, guardian: before.guardian });

    const taxed = await receipt((await pay(118_000)).receiptToken);
    expect(taxed).toMatchObject({ split: { taxable: 100_000, cgst: 9_000, sgst: 9_000 }, issuer: { name: "New Name", gstin: "23ABCDE1234F1Z5" } });
  });

  it("and a receipt from before the copies stays without GST when a GSTIN is added", async () => {
    await updateSettings(w.owner, { gstin: null });
    const { receiptNo, receiptToken } = await pay(118_000);
    await w.db.update(t.payments).set({ taxMode: null, taxablePaise: null, cgstPaise: null, sgstPaise: null, billedTo: null, issuerName: null, issuerGstin: null, paidOn: null }).where(eq(t.payments.receiptNo, receiptNo));
    await updateSettings(w.owner, { gstin: "23ABCDE1234F1Z5" });
    expect(await receipt(receiptToken)).toMatchObject({ split: null, issuer: { gstin: null }, paidOn: TODAY });
  });

  it("shows no tax for the composition scheme and for exempt fees", async () => {
    await updateSettings(w.owner, { taxMode: "composition" });
    expect(await receipt((await pay(10_000)).receiptToken)).toMatchObject({ split: null, taxLine: expect.stringContaining("not eligible to collect tax") });
    await updateSettings(w.owner, { taxMode: "exempt_school" });
    expect(await receipt((await pay(10_000)).receiptToken)).toMatchObject({ split: null, issuer: { gstin: null } });
    await updateSettings(w.owner, { gstin: null });
    await expect(updateSettings(w.owner, { taxMode: "regular_18" })).rejects.toThrow(/needs your GSTIN/);
    await expect(updateSettings(w.owner, { taxMode: "none", gstin: "23ABCDE1234F1Z5" })).rejects.toThrow(/Choose the GST type/);
  });
});

describe("recording a payment", () => {
  it("refuses a UPI reference that is on another receipt, unless that one is cancelled", async () => {
    const first = await pay(50_000, { mode: "upi", reference: "4321 8765 0987" });
    await expect(pay(50_000, { mode: "upi", reference: "432187650987" })).rejects.toThrow(/already on receipt/);
    await voidPayment(w.owner, (await paymentOf(first.receiptNo)).id, "Wrong amount");
    await expect(pay(60_000, { mode: "upi", reference: "432187650987" })).resolves.toMatchObject({ receiptNo: expect.any(String) });
  });

  it("can be dated up to 7 days back, not further and not into the future", async () => {
    const { receiptToken } = await pay(10_000, { paidOn: addDays(TODAY, -7) });
    expect((await receipt(receiptToken)).paidOn).toBe("2026-11-18");
    for (const paidOn of [addDays(TODAY, -8), addDays(TODAY, 1), "2026-11-31"]) await expect(pay(10_000, { paidOn })).rejects.toThrow(/up to 7 days back/);
  });
});

describe("closing the day", () => {
  it("needs a note when ₹8,000 is counted and ₹8,500 is expected", async () => {
    await w.db.update(t.instalments).set({ amountPaise: 500_000 }).where(eq(t.instalments.studentId, kabir.id));
    await pay(850_000);
    await pay(20_000, { mode: "upi", reference: "111122223333" });
    const sheet = await daySheet(w.staff, TODAY);
    expect(sheet).toMatchObject({ cash: 850_000, upi: 20_000, from: TODAY });
    expect(sheet.receipts.map((r) => r.recordedBy)).toEqual([DEMO.staff.name, DEMO.staff.name]);
    const close = (note?: string) => closeDay(w.staff, { date: TODAY, countedPaise: 800_000, stamp: sheet.stamp, note });
    await expect(close()).rejects.toThrow(/₹500 is missing/);
    await expect(close("  ?")).rejects.toThrow(/note/);
    await expect(close("₹500 given for chalk")).resolves.toMatchObject({ date: TODAY });
    expect((await dayCloseList(w.owner)).closes).toMatchObject([{ expected: 850_000, counted: 800_000, note: "₹500 given for chalk", by: DEMO.staff.name }]);
    await expect(daySheet(w.staff, TODAY)).rejects.toThrow(/already closed/);
  });

  it("asks to look again when a receipt arrived during the count", async () => {
    const sheet = await daySheet(w.staff, TODAY);
    await pay(10_000);
    await expect(closeDay(w.staff, { date: TODAY, countedPaise: sheet.cash, stamp: sheet.stamp })).rejects.toThrow(/changed while you counted/);
  });

  it("takes no more payments for a closed day, and shows a later void on the next sheet", async () => {
    const { receiptNo } = await pay(100_000);
    const sheet = await daySheet(w.staff, TODAY);
    await closeDay(w.staff, { date: TODAY, countedPaise: 100_000, stamp: sheet.stamp });
    await expect(pay(10_000)).rejects.toThrow(/already counted and closed/);
    await expect(pay(10_000, { paidOn: TODAY }, later(w.staff, 1))).rejects.toThrow(/already counted and closed/);
    await pay(30_000, {}, later(w.staff, 1));

    const p = await paymentOf(receiptNo);
    await voidPayment(w.owner, p.id, "Left the class");
    await expect(refundPayment(w.owner, { paymentId: p.id, amountPaise: 100_000, mode: "cash", reason: "Left the class" })).rejects.toThrow(/already counted and closed/);
    await refundPayment(later(w.owner, 1), { paymentId: p.id, amountPaise: 100_000, mode: "cash", reason: "Left the class" });
    const next = await daySheet(later(w.staff, 1), addDays(TODAY, 1));
    expect(next).toMatchObject({ from: addDays(TODAY, 1), cash: -70_000, cancelled: [{ receiptNo, voidedBy: DEMO.owner.name }], refunds: [{ receiptNo, amount: 100_000 }] });
    // The count of the closed day itself stays as it was.
    expect((await dayCloseList(w.owner)).closes[0]).toMatchObject({ date: TODAY, expected: 100_000 });
  });

  it("leaves a mistyped receipt out, but counts one that was paid and given back", async () => {
    const typo = await pay(100_000);
    const left = await pay(50_000);
    await voidPayment(w.owner, (await paymentOf(typo.receiptNo)).id, "Typed twice");
    const leftId = (await paymentOf(left.receiptNo)).id;
    await voidPayment(w.owner, leftId, "Changed their mind");
    await refundPayment(w.owner, { paymentId: leftId, amountPaise: 20_000, mode: "cash", reason: "Part refund" });
    expect((await daySheet(w.staff, TODAY)).cash).toBe(30_000);
  });

  it("covers every day since the last count", async () => {
    const sheet = await daySheet(w.staff, TODAY);
    await closeDay(w.staff, { date: TODAY, countedPaise: sheet.cash, stamp: sheet.stamp });
    await pay(10_000, {}, later(w.staff, 1));
    await pay(20_000, {}, later(w.staff, 3));
    expect(await daySheet(later(w.staff, 3), addDays(TODAY, 3))).toMatchObject({ from: addDays(TODAY, 1), cash: 30_000 });
    expect((await dayCloseList(later(w.staff, 3))).openDays).toEqual([3, 2, 1].map((n) => addDays(TODAY, n)));
  });
});

describe('"I have paid"', () => {
  const claim = (reference = "4321 8765 0987", amountPaise = 150_000) => claimPayment(w.db, kabir.parentToken, { amountPaise, reference }, NOW);

  it("changes no dues until somebody accepts it, and then makes one receipt", async () => {
    const before = await dueNow();
    await claim();
    expect(await dueNow()).toBe(before);
    expect((await parentPage(w.db, kabir.parentToken, NOW))!.claims).toMatchObject([{ status: "pending", amount: 150_000, reference: "432187650987" }]);
    const [c] = (await listClaims(w.staff)).pending;
    expect(c).toMatchObject({ student: "Kabir Jain", guardian: "Alok Jain" });

    const receipts = async () => (await listPayments(w.staff, kabir.id)).filter((p) => p.reference === "432187650987");
    const made = await acceptClaim(w.staff, c.id);
    expect(await receipts()).toMatchObject([{ receiptNo: made.receiptNo, amount: 150_000, mode: "upi", recordedBy: DEMO.staff.name }]);
    expect(await dueNow()).toBe(before - 150_000);
    await expect(acceptClaim(w.staff, c.id)).rejects.toThrow(/already has a receipt/);
    await expect(rejectClaim(w.staff, c.id, "Not found")).rejects.toThrow(/already has a receipt/);
    expect(await receipts()).toHaveLength(1);
    expect((await listClaims(w.staff)).handled[0]).toMatchObject({ status: "accepted", receiptNo: made.receiptNo });
  });

  it("is closed when the desk records the same payment itself", async () => {
    await claim();
    await pay(150_000, { mode: "upi", reference: "432187650987" });
    expect((await listClaims(w.staff)).pending).toHaveLength(0);
    await expect(claim()).rejects.toThrow(/already has a receipt/);
  });

  it("can be rejected with a reason that the parent sees", async () => {
    await claim();
    const [c] = (await listClaims(w.staff)).pending;
    await expect(rejectClaim(w.staff, c.id, "no")).rejects.toThrow(/at least 5/);
    await rejectClaim(w.staff, c.id, "Not in our bank account yet");
    expect((await parentPage(w.db, kabir.parentToken, NOW))!.claims).toMatchObject([{ status: "rejected", reason: "Not in our bank account yet" }]);
    expect(await dueNow()).toBeGreaterThan(0);
    // The parent can try again with the same reference.
    await expect(claim()).resolves.toEqual({ saved: true });
  });

  it("refuses nonsense, too much money and a flood", async () => {
    await expect(claim("paid!")).rejects.toThrow(/UPI reference/);
    await expect(claim("432187650987", 400_001)).rejects.toThrow(/up to ₹4,000/);
    await expect(claimPayment(w.db, "nobody", { amountPaise: 100, reference: "432187650987" }, NOW)).rejects.toThrow(/not found/);
    await claim("100000000001");
    await expect(claim("1000 0000 0001")).rejects.toThrow(/already told us/);
    await claim("100000000002");
    await claim("100000000003");
    await expect(claim("100000000004")).rejects.toThrow(/Please call/);
  });

  it("is deleted when the student is erased", async () => {
    await pay(10_000);
    await claim();
    await deleteStudent(w.owner, kabir.id);
    expect(await w.db.select().from(t.paymentClaims).where(eq(t.paymentClaims.studentId, kabir.id))).toHaveLength(0);
  });
});

describe("another institute", () => {
  it("sees and changes none of this", async () => {
    const { receiptNo } = await pay(100_000);
    const p = await paymentOf(receiptNo);
    await claimPayment(w.db, kabir.parentToken, { amountPaise: 1_000, reference: "432187650987" }, NOW);
    const [c] = (await listClaims(w.staff)).pending;
    await w.db.insert(t.orgs).values({ id: "org_other", name: "Other", city: "Pune", upiVpa: "o@bank", upiPayee: "O", receiptPrefix: "O", entranceToken: "x1", posterToken: "x2" });
    const other: Ctx = { ...w.owner, orgId: "org_other" };
    expect(await listPayments(other)).toEqual([]);
    expect(await listPayments(other, kabir.id)).toEqual([]);
    expect(await listClaims(other)).toEqual({ pending: [], handled: [] });
    expect(await daySheet(other, TODAY)).toMatchObject({ cash: 0, receipts: [], cancelled: [], refunds: [] });
    await expect(voidPayment(other, p.id, "Not mine")).rejects.toThrow(/not found/);
    await expect(refundPayment(other, { paymentId: p.id, amountPaise: 1, mode: "cash", reason: "Not mine" })).rejects.toThrow(/not found/);
    await expect(acceptClaim(other, c.id)).rejects.toThrow(/not found/);
    await expect(rejectClaim(other, c.id, "Not mine")).rejects.toThrow(/not found/);
    // A closed day of one institute closes nothing for the other.
    const sheet = await daySheet(other, TODAY);
    await w.db.insert(t.users).values({ id: "usr_other", orgId: "org_other", role: "owner", name: "Other", phone: "+919800000009" });
    await closeDay({ ...other, userId: "usr_other" }, { date: TODAY, countedPaise: 0, stamp: sheet.stamp });
    await expect(pay(10_000)).resolves.toBeTruthy();
    expect(await w.db.select().from(t.dayCloses).where(and(eq(t.dayCloses.orgId, DEMO.orgId)))).toHaveLength(0);
    for (const call of [listClaims(w.arjun), listPayments(w.arjun), daySheet(w.arjun, TODAY)]) await expect(call).rejects.toMatchObject({ status: 403 });
  });
});
