import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  allocatePayment,
  defaulters,
  familyFeeReminder,
  feeReceipt,
  feeReminder,
  formatINR,
  instalmentStatus,
  isDateKey,
  istDateKey,
  needsGstin,
  normalReference,
  outstanding,
  PAYMENT_BACK_DAYS,
  receiptNumber,
  receiptTax,
  reminderDue,
  REMINDER_STAGES,
  daysBetween,
  TAX_LINE,
  taxModeOf,
  taxOnReceipt,
  type ChildDues,
  type DateKey,
  type Instalment,
  type Paise,
  type ReminderStage,
} from "@/domain";
import { messaging } from "../adapters/messaging";
import { upiIntent } from "../adapters/payments";
import type { Db } from "../db/client";
import { guardians, instalments, orgs, paymentAllocations, paymentClaims, payments, refunds, students } from "../db/schema";
import { guardianConsent, guardianConsentMap } from "./consent";
import { newId, newToken, requireRole, StoreError, type Ctx, type Q } from "./core";
import { paidOnOf, requireOpenDay } from "./day-close";
import { getOrg } from "./org";
import { listPayments } from "./receipts";
import { getStudentRecord, lockGuardian, notErased } from "./students";

type InstalmentRow = typeof instalments.$inferSelect;

export function toInstalment(r: InstalmentRow): Instalment {
  return {
    id: r.id,
    seq: r.seq,
    dueDate: r.dueDate,
    amount: r.amountPaise,
    paid: r.paidPaise,
    lateFee: r.lateFeePaise,
    remindersSent: r.remindersSent ? (r.remindersSent.split(",").filter((s) => (REMINDER_STAGES as readonly string[]).includes(s)) as ReminderStage[]) : [],
  };
}

async function studentInstalments(q: Q, orgId: string, studentId: string) {
  return q.select().from(instalments).where(and(eq(instalments.orgId, orgId), eq(instalments.studentId, studentId))).orderBy(instalments.dueDate, instalments.seq);
}

/** Instalments of students who are not erased: the dues staff still follow up. */
export async function currentInstalments(q: Q, orgId: string) {
  const rows = await q.select({ i: instalments }).from(instalments).innerJoin(students, eq(students.id, instalments.studentId)).where(and(eq(instalments.orgId, orgId), notErased));
  return rows.map((r) => r.i);
}

/** The same UPI reference, also when an older receipt saved it with spaces or small letters. */
export const sameReference = (reference: string) => sql`upper(regexp_replace(coalesce(${payments.reference}, ''), '[[:space:]-]', '', 'g')) = ${reference}`;

export interface PaymentInput {
  studentId: string;
  amountPaise: Paise;
  mode: "upi" | "cash" | "card";
  reference?: string;
  /** Day the money came in, up to 7 days back. Default: today. */
  paidOn?: DateKey;
  /** Made by the form, so a second tap returns the first receipt. */
  requestKey?: string;
}

/**
 * Record a payment (UPI confirmed in the bank app, cash or card). The amount is allocated to the oldest
 * dues on the server; the receipt number comes from an atomic per-institute counter. The receipt keeps its
 * own copy of the tax and of the names it prints.
 */
export async function recordPayment(ctx: Ctx, input: PaymentInput, q: Q = ctx.db) {
  requireRole(ctx, "owner", "staff");
  const reference = input.reference ? normalReference(input.reference) : "";
  if (input.mode === "upi" && !reference) throw new StoreError(400, "Enter the UPI reference (UTR) from the bank app");
  const today = istDateKey(ctx.now);
  const paidOn = input.paidOn ?? today;
  if (!isDateKey(paidOn) || paidOn > today || daysBetween(paidOn, today) > PAYMENT_BACK_DAYS) throw new StoreError(400, `The payment date can be today or up to ${PAYMENT_BACK_DAYS} days back`);
  const run = async (tx: Q) => {
    // The lock comes first: two payments for one student are split one after the other, and an erasure that
    // is running now finishes before the student is looked up.
    await tx.select({ id: students.id }).from(students).where(and(eq(students.id, input.studentId), eq(students.orgId, ctx.orgId))).for("update");
    const { s, g } = await getStudentRecord(tx, ctx.orgId, input.studentId);
    if (input.requestKey) {
      const [saved] = await tx.select({ receiptNo: payments.receiptNo, receiptToken: payments.receiptToken, amount: payments.amountPaise }).from(payments).where(and(eq(payments.orgId, ctx.orgId), eq(payments.studentId, s.id), eq(payments.requestKey, input.requestKey)));
      if (saved && saved.amount !== input.amountPaise) throw new StoreError(409, `Receipt ${saved.receiptNo} for ${formatINR(saved.amount)} is already saved from this form. Reload the page. If the amount is wrong, the owner can cancel that receipt.`);
      if (saved) return saved;
    }
    const guardian = await lockGuardian(tx, ctx.orgId, g.id);
    const rows = await studentInstalments(tx, ctx.orgId, s.id);
    let alloc;
    try {
      alloc = allocatePayment(rows.map(toInstalment), input.amountPaise);
    } catch (e) {
      throw new StoreError(400, (e as Error).message);
    }
    for (const a of alloc) {
      await tx.update(instalments).set({ paidPaise: sql`${instalments.paidPaise} + ${a.amount}` }).where(and(eq(instalments.id, a.instalmentId), eq(instalments.orgId, ctx.orgId)));
    }
    const [org] = await tx.update(orgs).set({ receiptSeq: sql`${orgs.receiptSeq} + 1` }).where(eq(orgs.id, ctx.orgId)).returning();
    // The institute row is locked now, so no cash count and no other receipt can come in between.
    await requireOpenDay(tx, ctx.orgId, paidOn);
    if (input.mode === "upi") {
      const [used] = await tx.select({ receiptNo: payments.receiptNo }).from(payments).where(and(eq(payments.orgId, ctx.orgId), eq(payments.mode, "upi"), eq(payments.status, "valid"), sameReference(reference)));
      if (used) throw new StoreError(409, `This UPI reference is already on receipt ${used.receiptNo}. Check the reference in your bank app.`);
    }
    const receiptNo = receiptNumber(org.receiptPrefix, today, org.receiptSeq);
    const receiptToken = newToken();
    const taxMode = taxModeOf(org);
    const tax = taxOnReceipt(taxMode, input.amountPaise);
    const paymentId = newId("pay");
    const at = new Date(ctx.now);
    await tx.insert(payments).values({
      id: paymentId,
      orgId: ctx.orgId,
      studentId: s.id,
      amountPaise: input.amountPaise,
      gstPaise: tax.cgst + tax.sgst,
      mode: input.mode,
      reference: reference || null,
      receiptNo,
      receiptToken,
      recordedBy: ctx.userId,
      paidOn,
      taxMode,
      taxablePaise: tax.taxable,
      cgstPaise: tax.cgst,
      sgstPaise: tax.sgst,
      billedTo: g.name,
      issuerName: org.name,
      issuerAddress: org.address,
      issuerGstin: needsGstin(taxMode) ? org.gstin : null,
      requestKey: input.requestKey ?? null,
      createdAt: at,
    });
    await tx.insert(paymentAllocations).values(alloc.map((a) => ({ id: newId("alc"), orgId: ctx.orgId, paymentId, instalmentId: a.instalmentId, amountPaise: a.amount })));
    // The parent may have told us about this payment on the parent page.
    if (reference) {
      await tx
        .update(paymentClaims)
        .set({ status: "accepted", paymentId, handledBy: ctx.userId, handledAt: at })
        .where(and(eq(paymentClaims.orgId, ctx.orgId), eq(paymentClaims.studentId, s.id), eq(paymentClaims.status, "pending"), eq(paymentClaims.reference, reference)));
    }
    // A reminder that is still on the send list now asks for too much.
    const waiting = await messaging().withdraw(tx, { orgId: ctx.orgId, template: "fee_reminder", guardianId: g.id }, at);
    if (waiting > 0) await remindSiblings(tx, ctx, guardian, s.id);
    const body = feeReceipt({ student: s.name, amount: input.amountPaise, receiptNo, institute: org.name, link: `${ctx.baseUrl}/receipt/${receiptToken}` }, g.language ?? org.language);
    await messaging().prepare(tx, [{ orgId: ctx.orgId, template: "fee_receipt", key: `receipt:${paymentId}`, to: g.phone, studentId: s.id, guardianId: g.id, body }], at);
    return { receiptNo, receiptToken, amount: input.amountPaise };
  };
  return q === ctx.db ? ctx.db.transaction(run) : run(q);
}

/** A receipt prints what was saved with it. Older receipts have no copy of the names, so those come from today's records. */
export async function getReceipt(db: Db, token: string) {
  const [row] = await db
    .select({ p: payments, student: students.name, grade: students.grade, guardian: guardians.name, org: orgs, refunded: refunds.amountPaise, refundedOn: refunds.paidOn })
    .from(payments)
    .innerJoin(students, eq(students.id, payments.studentId))
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .innerJoin(orgs, eq(orgs.id, payments.orgId))
    .leftJoin(refunds, eq(refunds.paymentId, payments.id))
    .where(eq(payments.receiptToken, token));
  if (!row) return null;
  const { mode, split } = receiptTax(row.p);
  return {
    ...row,
    guardian: row.p.billedTo ?? row.guardian,
    split,
    taxLine: TAX_LINE[mode],
    issuer: { name: row.p.issuerName ?? row.org.name, address: row.p.issuerAddress, gstin: needsGstin(mode) ? (row.p.issuerGstin ?? row.org.gstin) : null },
    paidOn: paidOnOf(row.p),
  };
}

export async function defaulterList(ctx: Ctx) {
  requireRole(ctx, "owner", "staff");
  const org = await getOrg(ctx.db, ctx.orgId);
  const today = istDateKey(ctx.now);
  const rows = await currentInstalments(ctx.db, ctx.orgId);
  const byStudent = new Map<string, Instalment[]>();
  for (const r of rows) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), toInstalment(r)]);
  const list = defaulters([...byStudent.entries()].map(([studentId, ins]) => ({ studentId, instalments: ins })), today, org.graceDays);
  if (list.length === 0) return [];
  const info = await ctx.db
    .select({ id: students.id, name: students.name, grade: students.grade, guardianId: students.guardianId, guardianName: guardians.name, phone: guardians.phone })
    .from(students)
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .where(and(eq(students.orgId, ctx.orgId), inArray(students.id, list.map((d) => d.studentId))));
  const consent = await guardianConsentMap(ctx.db, ctx.orgId, [...new Set(info.map((i) => i.guardianId))]);
  return list.map((d) => {
    const i = info.find((x) => x.id === d.studentId)!;
    const sent = byStudent.get(d.studentId)!.flatMap((x) => x.remindersSent);
    // Opening dues stay silent until the owner starts their reminders.
    const remindersOff = !rows.some((r) => r.studentId === d.studentId && r.remindersOn && r.dueDate <= today && outstanding(toInstalment(r)) > 0);
    return { ...d, ...i, canMessage: consent.get(i.guardianId)?.service_updates ?? false, remindersOff, lastReminder: sent.length ? sent[sent.length - 1] : null };
  });
}

/** Total due now (everything due today or earlier) and the next upcoming instalment. */
function duesSummary(rows: InstalmentRow[], today: string) {
  const ins = rows.map(toInstalment);
  const dueNow = ins.filter((i) => outstanding(i) > 0 && daysBetween(i.dueDate, today) >= 0);
  const next = ins.filter((i) => outstanding(i) > 0 && daysBetween(i.dueDate, today) < 0)[0] ?? null;
  return { dueNow: dueNow.reduce((s, i) => s + outstanding(i), 0), oldest: dueNow[0]?.dueDate ?? null, next, totalOutstanding: ins.reduce((s, i) => s + outstanding(i), 0) };
}

/** Days before the due date from which an instalment is part of a reminder: the first reminder stage. */
const REMINDER_LEAD_DAYS = 3;

type FamilyRow = { i: InstalmentRow; name: string; parentToken: string; status: string };

/** Open instalments of every child of one guardian. Old dues only once their reminders are on. */
async function familyInstalments(q: Q, orgId: string, guardianId: string): Promise<FamilyRow[]> {
  const rows = await q
    .select({ i: instalments, name: students.name, parentToken: students.parentToken, status: students.status })
    .from(instalments)
    .innerJoin(students, eq(students.id, instalments.studentId))
    .where(and(eq(instalments.orgId, orgId), eq(students.guardianId, guardianId), eq(instalments.remindersOn, true), notErased))
    .orderBy(instalments.dueDate, instalments.seq);
  return rows.filter((r) => outstanding(toInstalment(r.i)) > 0);
}

/** One line per child: all months that are due now or within three days. */
function duesByChild(rows: FamilyRow[], today: string, baseUrl: string): ChildDues[] {
  const byStudent = new Map<string, FamilyRow[]>();
  for (const r of rows) byStudent.set(r.i.studentId, [...(byStudent.get(r.i.studentId) ?? []), r]);
  return [...byStudent.values()].map((own) => ({
    student: own[0].name,
    amount: own.reduce((sum, r) => sum + outstanding(toInstalment(r.i)), 0),
    due: own[0].i.dueDate,
    overdue: daysBetween(own[0].i.dueDate, today) > 0,
    link: `${baseUrl}/p/${own[0].parentToken}`,
  }));
}

type ReminderJob = { orgId: string; now: number; baseUrl: string };

/**
 * One fee reminder per guardian and day. It adds up all children and all due months, and takes the place of an
 * older one nobody has sent. Returns false when today's reminder is already on the list, sent or skipped.
 */
async function prepareReminder(tx: Q, job: ReminderJob, guardian: typeof guardians.$inferSelect, rows: FamilyRow[]) {
  const org = await getOrg(tx, job.orgId);
  const today = istDateKey(job.now);
  const at = new Date(job.now);
  const key = `fees:${guardian.id}:${today}`;
  const children = duesByChild(rows, today, job.baseUrl);
  const lang = guardian.language ?? org.language;
  const body =
    children.length === 1
      ? feeReminder({ ...children[0], institute: org.name }, lang)
      : familyFeeReminder({ institute: org.name, total: children.reduce((sum, c) => sum + c.amount, 0), children }, lang);
  const added = await messaging().prepare(tx, [{ orgId: job.orgId, template: "fee_reminder", key, to: guardian.phone, guardianId: guardian.id, body }], at);
  if (added.length > 0) await messaging().withdraw(tx, { orgId: job.orgId, template: "fee_reminder", guardianId: guardian.id, exceptKey: key }, at);
  return added.length > 0;
}

const dueForReminder = (rows: FamilyRow[], today: string) => rows.filter((r) => daysBetween(today, r.i.dueDate) <= REMINDER_LEAD_DAYS);

/** A family reminder left the list because one child paid. What the brothers and sisters owe still needs one. */
async function remindSiblings(tx: Q, job: ReminderJob, guardian: typeof guardians.$inferSelect, paidFor: string) {
  const rows = dueForReminder(await familyInstalments(tx, job.orgId, guardian.id), istDateKey(job.now));
  if (rows.some((r) => r.i.studentId !== paidFor)) await prepareReminder(tx, job, guardian, rows);
}

/** "Prepare reminder" for one student. The text covers the whole family. Fee reminders are utility messages: service_updates consent is enough. */
export async function sendFeeReminder(ctx: Ctx, studentId: string) {
  requireRole(ctx, "owner", "staff");
  const { s, g } = await getStudentRecord(ctx.db, ctx.orgId, studentId);
  const consent = await guardianConsent(ctx.db, ctx.orgId, g.id);
  if (!consent.service_updates) throw new StoreError(409, `${g.name} has not opted in to WhatsApp updates. Call instead.`);
  const today = istDateKey(ctx.now);
  return ctx.db.transaction(async (tx) => {
    const guardian = await lockGuardian(tx, ctx.orgId, g.id);
    const open = await familyInstalments(tx, ctx.orgId, g.id);
    const due = dueForReminder(open, today);
    // Nothing due yet: remind of this student's next instalment.
    const rows = due.length > 0 ? due : open.filter((r) => r.i.studentId === s.id).slice(0, 1);
    if (rows.length === 0) {
      const all = await studentInstalments(tx, ctx.orgId, s.id);
      throw new StoreError(409, duesSummary(all, today).dueNow > 0 ? "Reminders for old dues are off. The owner can start them on the Fees page." : "Nothing is due");
    }
    return { prepared: await prepareReminder(tx, ctx, guardian, rows) };
  });
}

/** Families without WhatsApp consent get an item too: the send list then shows a call button. */
export async function sendAllDefaulterReminders(ctx: Ctx) {
  const list = await defaulterList(ctx);
  const today = istDateKey(ctx.now);
  const families = new Map(list.filter((d) => !d.remindersOff).map((d) => [d.guardianId, d.canMessage]));
  let sent = 0;
  let skipped = 0;
  for (const [guardianId, canMessage] of families) {
    const added = await ctx.db.transaction(async (tx) => {
      const guardian = await lockGuardian(tx, ctx.orgId, guardianId);
      const rows = dueForReminder(await familyInstalments(tx, ctx.orgId, guardianId), today);
      return rows.length > 0 && (await prepareReminder(tx, ctx, guardian, rows));
    });
    if (!added) continue;
    if (canMessage) sent++;
    else skipped++;
  }
  return { sent, skipped };
}

/** The institute's flat late fee is added once, after the grace period. */
const needsLateFee = (org: { lateFeePaise: number; graceDays: number }, ins: Instalment, today: string) =>
  org.lateFeePaise > 0 && ins.lateFee === 0 && instalmentStatus(ins, today, org.graceDays) === "defaulting";

/**
 * Daily reminder job: D-3, D0, D+3, D+7 for every open instalment of active students. Also adds the institute's
 * flat late fee once an instalment passes the grace period. Opening dues are left out until the owner starts
 * their reminders. `calls` counts families without WhatsApp consent.
 */
export async function reminderSweep(db: Db, orgId: string, now: number, baseUrl: string) {
  const org = await getOrg(db, orgId);
  const today = istDateKey(now);
  const rows = await db
    .select({ i: instalments, guardianId: students.guardianId })
    .from(instalments)
    .innerJoin(students, eq(students.id, instalments.studentId))
    .where(and(eq(instalments.orgId, orgId), eq(students.status, "active"), eq(instalments.remindersOn, true)));
  const families = new Set(rows.filter((r) => needsLateFee(org, toInstalment(r.i), today) || reminderDue(toInstalment(r.i), today)).map((r) => r.guardianId));
  const total = { sent: 0, calls: 0, lateFees: 0 };
  for (const guardianId of families) {
    // Read again under the lock: a payment may have arrived since the list above.
    await db.transaction(async (tx) => {
      const guardian = await lockGuardian(tx, orgId, guardianId);
      const open = await familyInstalments(tx, orgId, guardianId);
      const late = open.filter((r) => r.status === "active" && needsLateFee(org, toInstalment(r.i), today)).map((r) => r.i.id);
      if (late.length > 0) await tx.update(instalments).set({ lateFeePaise: org.lateFeePaise }).where(and(eq(instalments.orgId, orgId), inArray(instalments.id, late)));
      total.lateFees += late.length;
      const current = open.map((r) => (late.includes(r.i.id) ? { ...r, i: { ...r.i, lateFeePaise: org.lateFeePaise } } : r));
      const stages = current.flatMap((r) => {
        const ins = toInstalment(r.i);
        const stage = r.status === "active" ? reminderDue(ins, today) : null;
        return stage ? [{ id: ins.id, remindersSent: [...ins.remindersSent, stage].join(",") }] : [];
      });
      if (stages.length === 0) return;
      const added = await prepareReminder(tx, { orgId, now, baseUrl }, guardian, dueForReminder(current, today));
      for (const s of stages) await tx.update(instalments).set({ remindersSent: s.remindersSent }).where(and(eq(instalments.id, s.id), eq(instalments.orgId, orgId)));
      if (!added) return;
      if ((await guardianConsent(tx, orgId, guardianId)).service_updates) total.sent++;
      else total.calls++;
    });
  }
  return total;
}

/** Fee section of the parent page: dues, a UPI intent link for the amount due now, and receipts. */
export async function parentFees(q: Q, org: typeof orgs.$inferSelect, studentId: string, studentName: string, now: number) {
  const today = istDateKey(now);
  const rows = await studentInstalments(q, org.id, studentId);
  const sum = duesSummary(rows, today);
  const payAmount = sum.dueNow || sum.next?.amount || 0;
  const pays = await q.select().from(payments).where(and(eq(payments.orgId, org.id), eq(payments.studentId, studentId))).orderBy(desc(payments.createdAt));
  return {
    instalments: rows.map((r) => ({ ...toInstalment(r), kind: r.kind, status: instalmentStatus(toInstalment(r), today, org.graceDays), outstanding: outstanding(toInstalment(r)) })),
    dueNow: sum.dueNow,
    totalOutstanding: sum.totalOutstanding,
    payAmount,
    upiLink: payAmount > 0 ? upiIntent.collectLink({ vpa: org.upiVpa, payee: org.upiPayee, amount: payAmount, note: `Fee ${studentName}`.slice(0, 50), reference: `CN${studentId.slice(-10)}` }) : null,
    payments: pays.map((p) => ({ receiptNo: p.receiptNo, receiptToken: p.receiptToken, amount: p.amountPaise, mode: p.mode, paidOn: paidOnOf(p), isCancelled: p.status === "void" })),
  };
}

export async function feeOverview(ctx: Ctx) {
  requireRole(ctx, "owner", "staff");
  const rows = await ctx.db
    .select({ i: instalments, name: students.name })
    .from(instalments)
    .innerJoin(students, eq(students.id, instalments.studentId))
    .where(and(eq(instalments.orgId, ctx.orgId), notErased))
    .orderBy(instalments.dueDate);
  const org = await getOrg(ctx.db, ctx.orgId);
  const today = istDateKey(ctx.now);
  const upcoming = rows.filter((r) => outstanding(toInstalment(r.i)) > 0 && daysBetween(today, r.i.dueDate) >= 0 && daysBetween(today, r.i.dueDate) <= 14);
  return {
    upcoming: upcoming.map((r) => ({ studentId: r.i.studentId, name: r.name, dueDate: r.i.dueDate, outstanding: outstanding(toInstalment(r.i)), status: instalmentStatus(toInstalment(r.i), today, org.graceDays) })),
    recent: await listPayments(ctx),
  };
}

