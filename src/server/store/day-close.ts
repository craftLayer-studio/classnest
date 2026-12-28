import { and, desc, eq, gt, gte, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { addDays, cashDifference, formatDate, isDateKey, istDateKey, istInstant, MIN_REASON, type DateKey, type Paise } from "@/domain";
import { dayCloses, orgs, payments, refunds, students, users } from "../db/schema";
import { newId, requireRole, StoreError, type Ctx, type Q } from "./core";

/** Day the money came in. Older receipts have no own date: then it is the IST day they were recorded. */
export const paidOnOf = (p: Pick<typeof payments.$inferSelect, "paidOn" | "createdAt">): DateKey => p.paidOn ?? istDateKey(p.createdAt.getTime());
const paidOnSql = sql<string>`coalesce(${payments.paidOn}, to_char(${payments.createdAt} at time zone interval '05:30', 'YYYY-MM-DD'))`;

async function lastClose(q: Q, orgId: string) {
  const [last] = await q.select().from(dayCloses).where(eq(dayCloses.orgId, orgId)).orderBy(desc(dayCloses.date)).limit(1);
  return last ?? null;
}

/** Payments, voids, refunds and the cash count wait for each other. Taken after the student and the guardian. */
export async function lockOrg(tx: Q, orgId: string) {
  await tx.select({ id: orgs.id }).from(orgs).where(eq(orgs.id, orgId)).for("no key update");
}

/** A counted day takes no new money. Call it while the institute row is locked. */
export async function requireOpenDay(tx: Q, orgId: string, day: DateKey) {
  const last = await lastClose(tx, orgId);
  if (last && day <= last.date) throw new StoreError(409, `The cash of ${formatDate(day)} is already counted and closed. Record it on ${formatDate(addDays(last.date, 1))} or later.`);
}

/** The moment of a void. Never before the last cash count, so it always shows up on the next sheet. */
export async function afterLastClose(tx: Q, ctx: Ctx): Promise<Date> {
  const last = await lastClose(tx, ctx.orgId);
  return new Date(Math.max(ctx.now, last ? last.closedAt.getTime() + 1 : 0));
}

type Mode = "cash" | "upi" | "card";

async function readSheet(q: Q, ctx: Ctx, date: DateKey) {
  if (!isDateKey(date) || date > istDateKey(ctx.now)) throw new StoreError(400, "Choose today or an earlier day");
  const last = await lastClose(q, ctx.orgId);
  if (last && date <= last.date) throw new StoreError(409, `${formatDate(date)} is already closed`);
  // The first count covers one day. Every later one starts the day after the one before.
  const from = last ? addDays(last.date, 1) : date;
  const start = new Date(istInstant(from, 0));
  const voider = alias(users, "voider");
  const read = () =>
    q
      .select({ p: payments, student: students.name, recordedBy: users.name, voidedBy: voider.name, refunded: refunds.amountPaise })
      .from(payments)
      .innerJoin(students, eq(students.id, payments.studentId))
      .leftJoin(users, eq(users.id, payments.recordedBy))
      .leftJoin(voider, eq(voider.id, payments.voidedBy))
      .leftJoin(refunds, eq(refunds.paymentId, payments.id));
  const mine = eq(payments.orgId, ctx.orgId);
  const received = await read().where(and(mine, gte(payments.createdAt, start), gte(paidOnSql, from), lte(paidOnSql, date))).orderBy(payments.createdAt);
  const cancelled = await read().where(and(mine, eq(payments.status, "void"), last ? gt(payments.voidedAt, last.closedAt) : gte(payments.voidedAt, start))).orderBy(payments.voidedAt);
  const back = await q
    .select({ r: refunds, student: students.name, receiptNo: payments.receiptNo })
    .from(refunds)
    .innerJoin(payments, eq(payments.id, refunds.paymentId))
    .innerJoin(students, eq(students.id, refunds.studentId))
    .where(and(eq(refunds.orgId, ctx.orgId), gte(refunds.paidOn, from), lte(refunds.paidOn, date)))
    .orderBy(refunds.createdAt);

  // A void receipt was a typing mistake, so its money never came. With a refund it did come, and went back.
  const counts = (r: (typeof received)[number]) => r.p.status === "valid" || r.refunded !== null;
  const total = (mode: Mode): Paise =>
    received.filter((r) => counts(r) && r.p.mode === mode).reduce((sum, r) => sum + r.p.amountPaise, 0) - back.filter((b) => b.r.mode === mode).reduce((sum, b) => sum + b.r.amountPaise, 0);
  const totals = { cash: total("cash"), upi: total("upi"), card: total("card") };
  return {
    from,
    date,
    ...totals,
    /** The person sends it back with the count. It differs when anything changed since the sheet was shown. */
    stamp: [from, date, totals.cash, totals.upi, totals.card, received.length, cancelled.length, back.length].join("/"),
    receipts: received.map((r) => ({ id: r.p.id, receiptNo: r.p.receiptNo, receiptToken: r.p.receiptToken, student: r.student, amount: r.p.amountPaise, mode: r.p.mode, paidOn: paidOnOf(r.p), recordedBy: r.recordedBy, isVoid: r.p.status === "void", counts: counts(r) })),
    cancelled: cancelled.map((r) => ({ id: r.p.id, receiptNo: r.p.receiptNo, student: r.student, amount: r.p.amountPaise, mode: r.p.mode, paidOn: paidOnOf(r.p), voidedBy: r.voidedBy, reason: r.p.voidReason ?? "" })),
    refunds: back.map((b) => ({ id: b.r.id, receiptNo: b.receiptNo, student: b.student, amount: b.r.amountPaise, mode: b.r.mode, reason: b.r.reason })),
  };
}

export type DaySheet = Awaited<ReturnType<typeof readSheet>>;

/** What should be in the cash box, with every receipt behind it. */
export async function daySheet(ctx: Ctx, date: DateKey) {
  requireRole(ctx, "owner", "staff");
  return readSheet(ctx.db, ctx, date);
}

/** Save the cash count. It cannot be changed: a mistake found later shows up on the next sheet. */
export async function closeDay(ctx: Ctx, input: { date: DateKey; countedPaise: Paise; stamp: string; note?: string }) {
  requireRole(ctx, "owner", "staff");
  if (!Number.isInteger(input.countedPaise) || input.countedPaise < 0) throw new StoreError(400, "Enter the cash you counted");
  const note = input.note?.trim() ?? "";
  return ctx.db.transaction(async (tx) => {
    await lockOrg(tx, ctx.orgId);
    const sheet = await readSheet(tx, ctx, input.date);
    if (sheet.stamp !== input.stamp) throw new StoreError(409, "The receipts changed while you counted. Check the new amounts and close again.");
    const difference = cashDifference(sheet.cash, input.countedPaise);
    if (difference.amount !== 0 && note.length < MIN_REASON) throw new StoreError(400, `${difference.text}. Write a short note about it, then close the day.`);
    await tx.insert(dayCloses).values({
      id: newId("day"),
      orgId: ctx.orgId,
      fromDate: sheet.from,
      date: sheet.date,
      expectedCashPaise: sheet.cash,
      countedCashPaise: input.countedPaise,
      upiPaise: sheet.upi,
      cardPaise: sheet.card,
      note: note.slice(0, 300) || null,
      closedBy: ctx.userId,
      closedAt: new Date(ctx.now),
    });
    return { date: sheet.date, difference: difference.text };
  });
}

/** Earlier cash counts, and the days that can be closed next. */
export async function dayCloseList(ctx: Ctx, limit = 14) {
  requireRole(ctx, "owner", "staff");
  const rows = await ctx.db.select({ d: dayCloses, by: users.name }).from(dayCloses).leftJoin(users, eq(users.id, dayCloses.closedBy)).where(eq(dayCloses.orgId, ctx.orgId)).orderBy(desc(dayCloses.date)).limit(limit);
  const today = istDateKey(ctx.now);
  const last = rows[0]?.d.date ?? null;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  return {
    openDays: week.filter((d) => last === null || d > last),
    closes: rows.map(({ d, by }) => ({ id: d.id, from: d.fromDate, date: d.date, expected: d.expectedCashPaise, counted: d.countedCashPaise, upi: d.upiPaise, card: d.cardPaise, note: d.note, by, at: d.closedAt.getTime() })),
  };
}
