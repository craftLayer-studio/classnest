import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { isUpiReference, istDateKey, MIN_REASON, normalReference, takeBack, type Paise } from "@/domain";
import { messaging } from "../adapters/messaging";
import { instalments, paymentAllocations, payments, refunds, students, users } from "../db/schema";
import { newId, notFound, requireRole, StoreError, type Ctx, type Q } from "./core";
import { afterLastClose, lockOrg, paidOnOf, requireOpenDay } from "./day-close";
import { lockGuardian } from "./students";

/** The receipt, with the student, the guardian and the institute locked in the usual order. Works for erased students too. */
async function lockReceipt(tx: Q, ctx: Ctx, paymentId: string) {
  const mine = and(eq(payments.id, paymentId), eq(payments.orgId, ctx.orgId));
  const [found] = await tx.select({ studentId: payments.studentId }).from(payments).where(mine);
  if (!found) notFound("Receipt");
  const [student] = await tx.select({ id: students.id, guardianId: students.guardianId }).from(students).where(and(eq(students.id, found.studentId), eq(students.orgId, ctx.orgId))).for("update");
  await lockGuardian(tx, ctx.orgId, student.guardianId);
  await lockOrg(tx, ctx.orgId);
  const [p] = await tx.select().from(payments).where(mine).for("update");
  return { p, guardianId: student.guardianId };
}

/** What an old receipt can have settled: the paid part of each instalment without the money of newer receipts. */
async function paidByOldReceipts(tx: Q, ctx: Ctx, p: typeof payments.$inferSelect) {
  const dues = await tx.select().from(instalments).where(and(eq(instalments.orgId, ctx.orgId), eq(instalments.studentId, p.studentId)));
  const newer = await tx
    .select({ instalmentId: paymentAllocations.instalmentId, amount: paymentAllocations.amountPaise })
    .from(paymentAllocations)
    .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
    .where(and(eq(paymentAllocations.orgId, ctx.orgId), eq(payments.studentId, p.studentId), eq(payments.status, "valid"), ne(payments.id, p.id)));
  const taken = (id: string) => newer.filter((a) => a.instalmentId === id).reduce((sum, a) => sum + a.amount, 0);
  return dues.map((d) => ({ id: d.id, dueDate: d.dueDate, seq: d.seq, paid: Math.max(0, d.paidPaise - taken(d.id)) }));
}

/**
 * Cancel a receipt. It is never edited or deleted: it keeps its number and shows "Cancelled". The money goes back
 * on the instalments it settled. Receipts from before allocations take it from the newest paid instalment first,
 * and never from money that a newer receipt settled.
 */
export async function voidPayment(ctx: Ctx, paymentId: string, reasonText: string) {
  requireRole(ctx, "owner");
  const reason = reasonText.trim().slice(0, 300);
  if (reason.length < MIN_REASON) throw new StoreError(400, `Write the reason in at least ${MIN_REASON} characters`);
  return ctx.db.transaction(async (tx) => {
    const { p, guardianId } = await lockReceipt(tx, ctx, paymentId);
    if (p.status === "void") throw new StoreError(409, `Receipt ${p.receiptNo} is already cancelled`);
    const saved = await tx.select().from(paymentAllocations).where(and(eq(paymentAllocations.paymentId, p.id), eq(paymentAllocations.orgId, ctx.orgId)));
    const back = saved.length > 0 ? saved.map((a) => ({ instalmentId: a.instalmentId, amount: a.amountPaise })) : takeBack(await paidByOldReceipts(tx, ctx, p), p.amountPaise);
    for (const b of back) {
      await tx.update(instalments).set({ paidPaise: sql`${instalments.paidPaise} - ${b.amount}` }).where(and(eq(instalments.id, b.instalmentId), eq(instalments.orgId, ctx.orgId)));
    }
    const at = await afterLastClose(tx, ctx);
    await tx.update(payments).set({ status: "void", voidedBy: ctx.userId, voidedAt: at, voidReason: reason }).where(and(eq(payments.id, p.id), eq(payments.orgId, ctx.orgId)));
    // The receipt message is no longer true, and a waiting reminder now asks for too little.
    await messaging().withdraw(tx, { orgId: ctx.orgId, key: `receipt:${p.id}` }, at);
    await messaging().withdraw(tx, { orgId: ctx.orgId, template: "fee_reminder", guardianId }, at);
    return { receiptNo: p.receiptNo, fromNewest: saved.length === 0, instalments: back.length };
  });
}

/** Money given back for a cancelled receipt. The owner decides, and it happens on an open day: today. */
export async function refundPayment(ctx: Ctx, input: { paymentId: string; amountPaise: Paise; mode: "upi" | "cash" | "card"; reference?: string; reason: string }) {
  requireRole(ctx, "owner");
  const reason = input.reason.trim().slice(0, 300);
  if (reason.length < MIN_REASON) throw new StoreError(400, `Write the reason in at least ${MIN_REASON} characters`);
  const reference = input.reference ? normalReference(input.reference) : null;
  if (input.mode === "upi" && !(reference && isUpiReference(reference))) throw new StoreError(400, "Enter the UPI reference (UTR) of the refund");
  return ctx.db.transaction(async (tx) => {
    const { p } = await lockReceipt(tx, ctx, input.paymentId);
    if (p.status !== "void") throw new StoreError(409, "Cancel the receipt first. Then record the refund.");
    if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0 || input.amountPaise > p.amountPaise) throw new StoreError(400, "A refund is more than zero and not more than the receipt");
    const [existing] = await tx.select({ id: refunds.id }).from(refunds).where(eq(refunds.paymentId, p.id));
    if (existing) throw new StoreError(409, `The refund for receipt ${p.receiptNo} is already recorded`);
    const today = istDateKey(ctx.now);
    await requireOpenDay(tx, ctx.orgId, today);
    await tx.insert(refunds).values({ id: newId("rfd"), orgId: ctx.orgId, studentId: p.studentId, paymentId: p.id, amountPaise: input.amountPaise, mode: input.mode, reference, reason, approvedBy: ctx.userId, paidOn: today, createdAt: new Date(ctx.now) });
    return { receiptNo: p.receiptNo };
  });
}

const PAYMENT_LIMIT = 50;

/** Latest receipts with who recorded them, cancelled ones included. `studentId`: all receipts of one student. */
export async function listPayments(ctx: Ctx, studentId?: string) {
  requireRole(ctx, "owner", "staff");
  const voider = alias(users, "voider");
  const query = ctx.db
    .select({ p: payments, student: students.name, recordedBy: users.name, voidedBy: voider.name })
    .from(payments)
    .innerJoin(students, eq(students.id, payments.studentId))
    .leftJoin(users, eq(users.id, payments.recordedBy))
    .leftJoin(voider, eq(voider.id, payments.voidedBy))
    .where(and(eq(payments.orgId, ctx.orgId), studentId === undefined ? undefined : eq(payments.studentId, studentId)))
    .orderBy(desc(payments.createdAt));
  const rows = await (studentId === undefined ? query.limit(PAYMENT_LIMIT) : query);
  const back = rows.length ? await ctx.db.select().from(refunds).where(and(eq(refunds.orgId, ctx.orgId), inArray(refunds.paymentId, rows.map((r) => r.p.id)))) : [];
  return rows.map(({ p, student, recordedBy, voidedBy }) => {
    const refund = back.find((b) => b.paymentId === p.id);
    return {
      id: p.id,
      studentId: p.studentId,
      student,
      receiptNo: p.receiptNo,
      receiptToken: p.receiptToken,
      amount: p.amountPaise,
      mode: p.mode,
      reference: p.reference,
      paidOn: paidOnOf(p),
      recordedBy,
      at: p.createdAt.getTime(),
      cancelled: p.status === "void" ? { by: voidedBy, at: p.voidedAt!.getTime(), reason: p.voidReason ?? "" } : null,
      refund: refund ? { amount: refund.amountPaise, mode: refund.mode, paidOn: refund.paidOn, reason: refund.reason } : null,
    };
  });
}
export type PaymentRow = Awaited<ReturnType<typeof listPayments>>[number];
