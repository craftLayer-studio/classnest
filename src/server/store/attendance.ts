import { and, eq, gte, inArray } from "drizzle-orm";
import {
  absenceAlert,
  arrivalAlert,
  attendancePercent,
  classStarted,
  formatClock,
  istDateKey,
  istMinuteOfDay,
  meetsOn,
  pickCheckinBatch,
  registerDue,
  registerSummary,
  shouldAlert,
  addDays,
  type AttendanceSource,
  type AttendanceStatus,
} from "@/domain";
import { messaging } from "../adapters/messaging";
import type { Db } from "../db/client";
import { attendance, batches, enrolments, guardians, orgs, students } from "../db/schema";
import { batchScope, getBatch, toSlot } from "./batches";
import { guardianConsentMap } from "./consent";
import { newId, notFound, requireRole, StoreError, type Ctx, type Q } from "./core";
import { getOrg } from "./org";

type Org = Awaited<ReturnType<typeof getOrg>>;
type Batch = typeof batches.$inferSelect;

async function enrolledBatches(q: Q, orgId: string, studentId: string) {
  return q
    .select({ b: batches })
    .from(enrolments)
    .innerJoin(batches, eq(batches.id, enrolments.batchId))
    .where(and(eq(enrolments.orgId, orgId), eq(enrolments.studentId, studentId)))
    .then((rows) => rows.map((r) => r.b));
}

/**
 * Pick which batch a check-in belongs to. Normal window: 30 min before start to the end.
 * Demo institutes relax this to "any batch that meets today", so the demo works at any hour.
 */
function resolveBatch(org: Org, from: Batch[], now: number) {
  const slots = from.map((b) => ({ ...toSlot(b), row: b }));
  const inWindow = pickCheckinBatch(slots, now);
  if (inWindow) return { batch: inWindow.row, relaxed: false };
  if (org.isDemo) {
    const today = istDateKey(now);
    const m = istMinuteOfDay(now);
    const todays = slots.filter((s) => meetsOn(s, today)).sort((a, b) => Math.abs(a.startMin - m) - Math.abs(b.startMin - m));
    if (todays[0]) return { batch: todays[0].row, relaxed: true };
  }
  return null;
}

/** Upsert a mark. A late arrival overrides an absence. Returns whether the status changed. */
async function setMark(q: Q, p: { orgId: string; studentId: string; batchId: string; date: string; status: AttendanceStatus; source: AttendanceSource; at: number }) {
  const [existing] = await q
    .select()
    .from(attendance)
    .where(and(eq(attendance.orgId, p.orgId), eq(attendance.studentId, p.studentId), eq(attendance.batchId, p.batchId), eq(attendance.date, p.date)));
  if (existing) {
    if (existing.status === p.status) return { changed: false, id: existing.id };
    // `alertSent` stays: one absence message a day is enough, also when a mark is corrected twice.
    await q.update(attendance).set({ status: p.status, source: p.source, markedAt: new Date(p.at) }).where(eq(attendance.id, existing.id));
    return { changed: true, id: existing.id };
  }
  // The register may be closed between the read above and this insert. The person at the gate or desk then wins.
  const [row] = await q
    .insert(attendance)
    .values({ id: newId("att"), orgId: p.orgId, studentId: p.studentId, batchId: p.batchId, date: p.date, status: p.status, source: p.source, markedAt: new Date(p.at) })
    .onConflictDoUpdate({ target: [attendance.orgId, attendance.studentId, attendance.batchId, attendance.date], set: { status: p.status, source: p.source, markedAt: new Date(p.at) } })
    .returning({ id: attendance.id });
  return { changed: true, id: row.id };
}

const absenceKey = (studentId: string, batchId: string, date: string) => `absence:${studentId}:${batchId}:${date}`;
const arrivalKey = (attendanceId: string) => `arrival:${attendanceId}`;

/** The mark was corrected. A message that nobody opened leaves the send list and no longer counts as the message of the day. */
async function withdrawAlert(q: Q, orgId: string, key: string, attendanceId: string, now: number) {
  const taken = await messaging().withdraw(q, { orgId, key }, new Date(now));
  if (taken > 0) await q.update(attendance).set({ alertSent: false }).where(and(eq(attendance.id, attendanceId), eq(attendance.orgId, orgId)));
}

function requireActive(student: { name: string; status: string }) {
  if (student.status !== "active") throw new StoreError(409, `${student.name} is not active yet (guardian consent pending)`);
}

/** Mark present in `batchId`, or in the batch of `from` whose class is on now. `from` holds only batches the student is enrolled in. */
async function markPresent(q: Q, org: Org, student: { id: string; name: string; guardianId: string; status: string }, source: AttendanceSource, now: number, from: Batch[], batchId?: string) {
  requireActive(student);
  let batch;
  let relaxed = false;
  if (batchId) {
    batch = from.find((b) => b.id === batchId);
    if (!batch) throw new StoreError(404, "Student is not in this batch");
  } else {
    const r = resolveBatch(org, from, now);
    if (!r) throw new StoreError(409, `No class for ${student.name} right now`);
    batch = r.batch;
    relaxed = r.relaxed;
  }
  const date = istDateKey(now);
  const res = await setMark(q, { orgId: org.id, studentId: student.id, batchId: batch.id, date, status: "present", source, at: now });
  if (res.changed) await withdrawAlert(q, org.id, absenceKey(student.id, batch.id, date), res.id, now);
  // Arrival alerts are an opt-in add-on (alert mode "all"); absence-only is the default.
  if (res.changed && shouldAlert(org.alertMode, "present")) {
    const consent = (await guardianConsentMap(q, org.id, [student.guardianId])).get(student.guardianId)!;
    if (consent.service_updates) {
      const [g] = await q.select().from(guardians).where(eq(guardians.id, student.guardianId));
      const body = arrivalAlert({ student: student.name, batch: batch.name, institute: org.name, time: formatClock(istMinuteOfDay(now)) }, g.language ?? org.language);
      await messaging().prepare(q, [{ orgId: org.id, template: "arrival_alert", key: arrivalKey(res.id), to: g.phone, studentId: student.id, guardianId: g.id, body }], new Date(now));
      await q.update(attendance).set({ alertSent: true }).where(eq(attendance.id, res.id));
    }
  }
  return { student: student.name, batch: batch.name, startMin: batch.startMin, alreadyMarked: !res.changed, relaxed };
}

/** Public: a student scans the entrance QR with their own phone and enters (or has saved) their card code. */
export async function selfCheckIn(db: Db, entranceToken: string, cardCode: string, now: number) {
  const [org] = await db.select().from(orgs).where(eq(orgs.entranceToken, entranceToken));
  if (!org) notFound("Entrance QR");
  const code = cardCode.trim().toUpperCase();
  const [student] = await db.select().from(students).where(and(eq(students.orgId, org.id), eq(students.cardToken, code)));
  if (!student) throw new StoreError(404, "Card code not recognised. Check the code on your ID card.");
  return db.transaction(async (tx) => markPresent(tx, org, student, "qr_self", now, await enrolledBatches(tx, org.id, student.id)));
}

export async function entranceInfo(db: Db, entranceToken: string) {
  const [org] = await db.select({ name: orgs.name, city: orgs.city, isDemo: orgs.isDemo }).from(orgs).where(eq(orgs.entranceToken, entranceToken));
  return org ?? null;
}

/** Staff: the kiosk scans the QR on a student's ID card. A teacher can scan only students of their own batches. */
export async function cardScan(ctx: Ctx, cardCode: string, batchId?: string) {
  requireRole(ctx, "owner", "staff", "teacher");
  const org = await getOrg(ctx.db, ctx.orgId);
  const code = cardCode.trim().toUpperCase();
  const [student] = await ctx.db.select().from(students).where(and(eq(students.orgId, ctx.orgId), eq(students.cardToken, code)));
  if (!student) throw new StoreError(404, "Card not recognised");
  const enrolled = await enrolledBatches(ctx.db, ctx.orgId, student.id);
  const allowed = ctx.role === "teacher" ? enrolled.filter((b) => b.teacherId === ctx.userId) : enrolled;
  if (ctx.role === "teacher" && allowed.length === 0) throw new StoreError(403, "This student is not in your batches");
  return ctx.db.transaction((tx) => markPresent(tx, org, student, "qr_card", ctx.now, allowed, batchId));
}

/** Staff: one-tap present/absent on the batch list. A tapped absence prepares no message until the register is closed. */
export async function staffMark(ctx: Ctx, p: { batchId: string; studentId: string; status: AttendanceStatus }) {
  requireRole(ctx, "owner", "staff", "teacher");
  const batch = await getBatch(ctx, p.batchId);
  const [enr] = await ctx.db.select().from(enrolments).where(and(eq(enrolments.orgId, ctx.orgId), eq(enrolments.batchId, p.batchId), eq(enrolments.studentId, p.studentId)));
  if (!enr) throw new StoreError(404, "Student is not in this batch");
  const [student] = await ctx.db.select().from(students).where(and(eq(students.id, p.studentId), eq(students.orgId, ctx.orgId)));
  if (p.status === "present") {
    const org = await getOrg(ctx.db, ctx.orgId);
    return ctx.db.transaction((tx) => markPresent(tx, org, student, "staff", ctx.now, [batch], batch.id));
  }
  requireActive(student);
  await ctx.db.transaction(async (tx) => {
    const res = await setMark(tx, { orgId: ctx.orgId, studentId: p.studentId, batchId: p.batchId, date: istDateKey(ctx.now), status: "absent", source: "staff", at: ctx.now });
    if (res.changed) await withdrawAlert(tx, ctx.orgId, arrivalKey(res.id), res.id, ctx.now);
  });
  return { student: student.name, status: "absent" };
}

/** Today's register of one batch: its active students, their marks and who would be marked absent now. */
async function loadRegister(q: Q, ctx: Ctx, batchId: string) {
  const batch = await getBatch(ctx, batchId, q);
  const date = istDateKey(ctx.now);
  if (!meetsOn(toSlot(batch), date)) throw new StoreError(409, `${batch.name} does not meet today`);
  if (!classStarted(toSlot(batch), ctx.now)) throw new StoreError(409, `${batch.name} has not started yet`);
  const rows = await q
    .select({ id: students.id, name: students.name, guardianId: students.guardianId, phone: guardians.phone, language: guardians.language, mark: attendance })
    .from(enrolments)
    .innerJoin(students, eq(students.id, enrolments.studentId))
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .leftJoin(attendance, and(eq(attendance.orgId, ctx.orgId), eq(attendance.studentId, students.id), eq(attendance.batchId, batch.id), eq(attendance.date, date)))
    .where(and(eq(enrolments.orgId, ctx.orgId), eq(enrolments.batchId, batch.id), eq(students.status, "active")))
    .orderBy(students.name);
  const summary = registerSummary(rows);
  const toConfirm = rows.filter((r) => summary.toConfirm.includes(r.id));
  const consent = await guardianConsentMap(q, ctx.orgId, [...new Set(toConfirm.map((r) => r.guardianId))]);
  const absent = toConfirm.map((r) => ({ ...r, canMessage: consent.get(r.guardianId)?.service_updates ?? false }));
  return { batch, date, total: rows.length, summary, absent };
}

/** First step of closing a register: the names that would be marked absent. Writes nothing. */
export async function registerPreview(ctx: Ctx, batchId: string) {
  requireRole(ctx, "owner", "staff", "teacher");
  const r = await loadRegister(ctx.db, ctx, batchId);
  return { batch: r.batch.name, total: r.total, askIfHeld: r.summary.askIfHeld, absent: r.absent.map((s) => ({ id: s.id, name: s.name, canMessage: s.canMessage })) };
}

/**
 * Second step: a person confirmed the names. This is the only place that writes an absence for an unmarked
 * student or prepares an absence message. `confirmedAbsent` holds the ids the person saw; it is only compared
 * with the register, so nobody becomes absent whose name was not on the screen.
 */
export async function closeRegister(ctx: Ctx, p: { batchId: string; confirmedAbsent: string[]; classHeld: boolean }) {
  requireRole(ctx, "owner", "staff", "teacher");
  const org = await getOrg(ctx.db, ctx.orgId);
  return ctx.db.transaction(async (tx) => {
    // Two people closing the same register wait for each other, so no parent gets two messages.
    await tx.select({ id: batches.id }).from(batches).where(and(eq(batches.id, p.batchId), eq(batches.orgId, ctx.orgId))).for("no key update");
    const r = await loadRegister(tx, ctx, p.batchId);
    if (r.summary.state === "empty") throw new StoreError(409, "This batch has no active students");
    if (r.summary.state === "closed") throw new StoreError(409, "This register is already closed");
    if (r.absent.some((s) => !p.confirmedAbsent.includes(s.id))) throw new StoreError(409, "The register changed. Check the names again.");
    if (r.summary.askIfHeld && !p.classHeld) throw new StoreError(409, "Was the class held? More than half of the batch would be marked absent.");

    const at = new Date(ctx.now);
    const mark = { orgId: ctx.orgId, batchId: r.batch.id, date: r.date, status: "absent" as const, source: "auto" as const, markedAt: at };
    const unmarked = r.absent.filter((s) => !s.mark);
    const tapped = r.absent.flatMap((s) => (s.mark ? [s.mark.id] : []));
    // A student who checks in at this very moment keeps the "present" mark.
    const added = unmarked.length ? await tx.insert(attendance).values(unmarked.map((s) => ({ ...mark, id: newId("att"), studentId: s.id }))).onConflictDoNothing().returning() : [];
    const confirmed = tapped.length ? await tx.update(attendance).set({ source: mark.source, markedAt: at }).where(and(inArray(attendance.id, tapped), eq(attendance.status, "absent"))).returning() : [];

    let messagesPrepared = 0;
    let withoutConsent = 0;
    for (const row of [...added, ...confirmed]) {
      const s = r.absent.find((x) => x.id === row.studentId)!;
      if (!s.canMessage) withoutConsent++;
      if (row.alertSent) continue;
      // Without consent the send list shows a call button for the same item.
      const body = absenceAlert({ student: s.name, batch: r.batch.name, startMin: r.batch.startMin, institute: org.name, date: r.date, phone: org.phone }, s.language ?? org.language);
      const added = await messaging().prepare(tx, [{ orgId: ctx.orgId, template: "absence_alert", key: absenceKey(s.id, r.batch.id, r.date), to: s.phone, studentId: s.id, guardianId: s.guardianId, body }], at);
      if (!s.canMessage || added.length === 0) continue;
      await tx.update(attendance).set({ alertSent: true }).where(eq(attendance.id, row.id));
      messagesPrepared++;
    }
    return { markedAbsent: added.length + confirmed.length, messagesPrepared, withoutConsent };
  });
}

/** Today's batches with every enrolled student and their mark. Reading it never writes a mark. */
export async function todayBoard(ctx: Ctx) {
  const date = istDateKey(ctx.now);
  const bs = (await ctx.db.select().from(batches).where(batchScope(ctx)).orderBy(batches.startMin)).filter((b) => meetsOn(toSlot(b), date));
  if (bs.length === 0) return { date, batches: [] };
  const ids = bs.map((b) => b.id);
  const enr = await ctx.db
    .select({ batchId: enrolments.batchId, id: students.id, name: students.name, grade: students.grade, status: students.status, cardToken: students.cardToken })
    .from(enrolments)
    .innerJoin(students, eq(students.id, enrolments.studentId))
    .where(and(eq(enrolments.orgId, ctx.orgId), inArray(enrolments.batchId, ids)))
    .orderBy(students.name);
  const marks = await ctx.db.select().from(attendance).where(and(eq(attendance.orgId, ctx.orgId), eq(attendance.date, date), inArray(attendance.batchId, ids)));
  return {
    date,
    batches: bs.map((b) => {
      const list = enr
        .filter((e) => e.batchId === b.id)
        .map((e) => {
          const m = marks.find((x) => x.batchId === b.id && x.studentId === e.id);
          return { id: e.id, name: e.name, grade: e.grade, active: e.status === "active", mark: m ? { status: m.status, source: m.source, alertSent: m.alertSent, at: m.markedAt.getTime() } : null };
        });
      const { state } = registerSummary(list.filter((s) => s.active));
      return {
        id: b.id,
        name: b.name,
        room: b.room,
        startMin: b.startMin,
        endMin: b.endMin,
        register: { state, canClose: state === "open" && classStarted(toSlot(b), ctx.now), notClosedYet: state === "open" && registerDue(toSlot(b), ctx.now) },
        students: list,
        present: list.filter((s) => s.mark?.status === "present").length,
        absent: list.filter((s) => s.mark?.status === "absent").length,
      };
    }),
  };
}

export async function attendanceSince(q: Q, orgId: string, fromDate: string) {
  return q.select({ studentId: attendance.studentId, status: attendance.status, date: attendance.date, batchId: attendance.batchId }).from(attendance).where(and(eq(attendance.orgId, orgId), gte(attendance.date, fromDate)));
}

export async function studentAttendancePercent(q: Q, orgId: string, studentId: string, now: number, days = 30) {
  const rows = await q.select({ status: attendance.status }).from(attendance).where(and(eq(attendance.orgId, orgId), eq(attendance.studentId, studentId), gte(attendance.date, addDays(istDateKey(now), -days))));
  return { percent: attendancePercent(rows), sessions: rows.length, absences: rows.filter((r) => r.status === "absent").length };
}
