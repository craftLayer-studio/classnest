import { and, count, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { formatINR, isUpiReference, MIN_REASON, normalReference, outstanding, type Paise } from "@/domain";
import type { Db } from "../db/client";
import { guardians, instalments, paymentClaims, payments, students, users } from "../db/schema";
import { newId, notFound, requireRole, StoreError, type Ctx, type Q } from "./core";
import { recordPayment, sameReference, toInstalment } from "./fees";
import { notErased } from "./students";

/** Claims of one student that nobody has looked at yet. More than this is a mistake or a joke. */
const MAX_PENDING = 3;
const SHOWN_TO_PARENT_DAYS = 30;
const HANDLED_LIMIT = 20;

/**
 * Public: "I have paid" from the parent page. It proves nothing and changes no dues. Staff look for the money
 * in the bank app and then accept it, which makes the receipt, or reject it with a reason.
 */
export async function claimPayment(db: Db, token: string, input: { amountPaise: Paise; reference: string }, now: number) {
  const reference = normalReference(input.reference);
  if (!isUpiReference(reference)) throw new StoreError(400, "Enter the UPI reference (UTR) from your payment app: 12 digits, or the longer id it shows");
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(students).where(and(eq(students.parentToken, token), notErased)).for("update");
    if (!s) notFound("Parent link");
    const rows = await tx.select().from(instalments).where(and(eq(instalments.orgId, s.orgId), eq(instalments.studentId, s.id)));
    const open = rows.reduce((sum, r) => sum + outstanding(toInstalment(r)), 0);
    if (input.amountPaise <= 0 || input.amountPaise > open) throw new StoreError(400, open > 0 ? `Enter the amount you paid, up to ${formatINR(open)}` : "No fees are open for this student");
    const pending = await tx.select({ reference: paymentClaims.reference }).from(paymentClaims).where(and(eq(paymentClaims.orgId, s.orgId), eq(paymentClaims.studentId, s.id), eq(paymentClaims.status, "pending")));
    if (pending.some((c) => c.reference === reference)) throw new StoreError(409, "You have already told us about this payment");
    if (pending.length >= MAX_PENDING) throw new StoreError(409, "The institute has not checked your earlier payments yet. Please call them.");
    const [used] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.orgId, s.orgId), eq(payments.studentId, s.id), ne(payments.status, "void"), sameReference(reference)));
    if (used) throw new StoreError(409, "This payment already has a receipt. You find it on this page.");
    await tx.insert(paymentClaims).values({ id: newId("clm"), orgId: s.orgId, studentId: s.id, amountPaise: input.amountPaise, reference, createdAt: new Date(now) });
    return { saved: true };
  });
}

/** What the parent sees: claims that wait, and claims that were rejected lately, with the reason. */
export async function parentClaims(q: Q, orgId: string, studentId: string, now: number) {
  const since = new Date(now - SHOWN_TO_PARENT_DAYS * 86_400_000);
  const rows = await q
    .select()
    .from(paymentClaims)
    .where(and(eq(paymentClaims.orgId, orgId), eq(paymentClaims.studentId, studentId), inArray(paymentClaims.status, ["pending", "rejected"]), gte(paymentClaims.createdAt, since)))
    .orderBy(desc(paymentClaims.createdAt));
  return rows.map((c) => ({ id: c.id, amount: c.amountPaise, reference: c.reference, status: c.status, reason: c.reason, at: c.createdAt.getTime() }));
}

export async function pendingClaimCount(ctx: Ctx) {
  const [{ n }] = await ctx.db.select({ n: count() }).from(paymentClaims).where(and(eq(paymentClaims.orgId, ctx.orgId), eq(paymentClaims.status, "pending")));
  return n;
}

/** Claims that wait, oldest first, then the ones handled last. */
export async function listClaims(ctx: Ctx) {
  requireRole(ctx, "owner", "staff");
  const read = () =>
    ctx.db
      .select({ c: paymentClaims, student: students.name, guardian: guardians.name, phone: guardians.phone, handledBy: users.name, receiptNo: payments.receiptNo, receiptToken: payments.receiptToken })
      .from(paymentClaims)
      .innerJoin(students, eq(students.id, paymentClaims.studentId))
      .innerJoin(guardians, eq(guardians.id, students.guardianId))
      .leftJoin(users, eq(users.id, paymentClaims.handledBy))
      .leftJoin(payments, eq(payments.id, paymentClaims.paymentId));
  const mine = eq(paymentClaims.orgId, ctx.orgId);
  const [pending, handled] = await Promise.all([
    read().where(and(mine, eq(paymentClaims.status, "pending"))).orderBy(paymentClaims.createdAt),
    read().where(and(mine, ne(paymentClaims.status, "pending"))).orderBy(desc(paymentClaims.handledAt)).limit(HANDLED_LIMIT),
  ]);
  const view = ({ c, ...r }: (typeof pending)[number]) => ({ ...r, id: c.id, studentId: c.studentId, amount: c.amountPaise, reference: c.reference, status: c.status, reason: c.reason, at: c.createdAt.getTime(), handledAt: c.handledAt?.getTime() ?? null });
  return { pending: pending.map(view), handled: handled.map(view) };
}
export type ClaimRow = Awaited<ReturnType<typeof listClaims>>["pending"][number];

async function lockPending(tx: Q, ctx: Ctx, claimId: string) {
  const [c] = await tx.select().from(paymentClaims).where(and(eq(paymentClaims.id, claimId), eq(paymentClaims.orgId, ctx.orgId))).for("update");
  if (!c) notFound("Claim");
  if (c.status !== "pending") throw new StoreError(409, c.status === "accepted" ? "This payment already has a receipt" : "This claim is already rejected");
  return c;
}

/** The money is in the bank account. `recordPayment` makes the receipt and closes the claim with the same reference. */
export async function acceptClaim(ctx: Ctx, claimId: string, paidOn?: string) {
  requireRole(ctx, "owner", "staff");
  return ctx.db.transaction(async (tx) => {
    const [found] = await tx.select({ studentId: paymentClaims.studentId }).from(paymentClaims).where(and(eq(paymentClaims.id, claimId), eq(paymentClaims.orgId, ctx.orgId)));
    if (!found) notFound("Claim");
    // Same order as a payment at the desk: the student first.
    await tx.select({ id: students.id }).from(students).where(and(eq(students.id, found.studentId), eq(students.orgId, ctx.orgId))).for("update");
    const c = await lockPending(tx, ctx, claimId);
    return recordPayment(ctx, { studentId: c.studentId, amountPaise: c.amountPaise, mode: "upi", reference: c.reference, paidOn, requestKey: `claim:${c.id}` }, tx);
  });
}

export async function rejectClaim(ctx: Ctx, claimId: string, reasonText: string) {
  requireRole(ctx, "owner", "staff");
  const reason = reasonText.trim().slice(0, 200);
  if (reason.length < MIN_REASON) throw new StoreError(400, `Write the reason in at least ${MIN_REASON} characters. The parent sees it.`);
  return ctx.db.transaction(async (tx) => {
    await lockPending(tx, ctx, claimId);
    await tx.update(paymentClaims).set({ status: "rejected", reason, handledBy: ctx.userId, handledAt: new Date(ctx.now) }).where(and(eq(paymentClaims.id, claimId), eq(paymentClaims.orgId, ctx.orgId)));
    return { status: "rejected" as const };
  });
}
