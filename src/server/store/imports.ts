import { and, count, desc, eq, gte, inArray, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import { formatINR, isDateKey, istDateKey, outstanding, planInstalments, planStudentImport, isPrivateColumn, MAX_IMPORT_ROWS, type DateKey, type ImportPlan, type ImportRequest } from "@/domain";
import { forgetMessages } from "../adapters/messaging";
import { attendance, consentRecords, consentRequests, courses, enrolments, guardians, imports, instalments, marks, orgs, payments, students } from "../db/schema";
import { listBatches, type BatchRow } from "./batches";
import { newCardCode, newId, newToken, notFound, requireRole, StoreError, type Ctx, type Q } from "./core";
import { toInstalment } from "./fees";
import { notErased } from "./students";

export interface ImportInput extends ImportRequest {
  fileName: string;
  /** First due date of the course fee plan. Null: only the dues of the sheet are saved. */
  newFeesFrom: DateKey | null;
}

const UNDO_MS = 24 * 60 * 60_000;
/** Rows per insert, so a statement stays far below the parameter limit of Postgres. */
const CHUNK = 200;
const PREVIEW_ROWS = 50;

function chunks<T>(rows: T[]): T[][] {
  return Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => rows.slice(i * CHUNK, (i + 1) * CHUNK));
}

function checkInput(ctx: Ctx, input: ImportInput) {
  if (input.rows.length === 0) throw new StoreError(400, "There are no rows to import");
  if (input.rows.length > MAX_IMPORT_ROWS) throw new StoreError(400, `One import can have ${MAX_IMPORT_ROWS} rows. Split the sheet and import it in parts.`);
  for (const field of ["name", "phone"] as const) if (!input.columns.some((c) => c.field === field)) throw new StoreError(400, `Choose the column with the ${field === "name" ? "student name" : "parent's mobile number"}`);
  if (new Set(input.columns.map((c) => c.field)).size !== input.columns.length) throw new StoreError(400, "Two columns are matched to the same field");
  const hidden = input.columns.find((c) => isPrivateColumn(c.header));
  if (hidden) throw new StoreError(400, `ClassNest never imports the column "${hidden.header}"`);
  if (input.newFeesFrom !== null && (!isDateKey(input.newFeesFrom) || input.newFeesFrom < istDateKey(ctx.now))) throw new StoreError(400, "New fees can start today or later");
}

/** What this sheet would do now. Used by the preview and, after the lock, by the import itself. */
async function buildPlan(q: Q, ctx: Ctx, input: ImportInput) {
  const batches = await listBatches(q, ctx.orgId);
  const existing = await q
    .select({ name: students.name, phone: guardians.phone, admissionNo: students.admissionNo })
    .from(students)
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .where(and(eq(students.orgId, ctx.orgId), notErased));
  const cs = await q.select().from(courses).where(eq(courses.orgId, ctx.orgId));
  return { batches, courses: new Map(cs.map((c) => [c.id, c])), plan: planStudentImport({ request: input, batches, existing, today: istDateKey(ctx.now) }) };
}

/** First step: show what would happen. Writes nothing. */
export async function previewImport(ctx: Ctx, input: ImportInput) {
  requireRole(ctx, "owner", "staff");
  checkInput(ctx, input);
  const { batches, courses: byId, plan } = await buildPlan(ctx.db, ctx, input);
  const batchOf = new Map(batches.map((b) => [b.id, b]));
  const newFees = input.newFeesFrom ? plan.ready.reduce((sum, r) => sum + byId.get(batchOf.get(r.batchId)!.courseId)!.feePaise, 0) : 0;
  return {
    total: input.rows.length,
    ready: plan.ready.slice(0, PREVIEW_ROWS).map((r) => ({ row: r.row, name: r.name, phone: r.phone, guardianName: r.guardianName, batch: batchOf.get(r.batchId)!.name, openingDues: r.openingDues })),
    readyCount: plan.ready.length,
    problems: plan.problems,
    alreadyHere: plan.alreadyHere.slice(0, PREVIEW_ROWS),
    alreadyHereCount: plan.alreadyHere.length,
    classes: plan.classes,
    fullBatches: plan.fullBatches,
    openingTotal: plan.openingTotal,
    openingCount: plan.ready.filter((r) => r.openingDues > 0).length,
    newFees,
  };
}

/** The guardian id for each phone. A saved guardian keeps the saved name; siblings in the sheet share one new guardian. */
async function guardianIds(tx: Q, ctx: Ctx, ready: ImportPlan["ready"], createdAt: Date) {
  const phones = [...new Set(ready.map((r) => r.phone))];
  const load = async () => {
    const rows = [];
    for (const part of chunks(phones)) rows.push(...(await tx.select({ id: guardians.id, phone: guardians.phone }).from(guardians).where(and(eq(guardians.orgId, ctx.orgId), inArray(guardians.phone, part)))));
    return new Map(rows.map((g) => [g.phone, g.id]));
  };
  const saved = await load();
  const missing = phones.filter((p) => !saved.has(p)).map((phone) => {
    const family = ready.filter((r) => r.phone === phone);
    const named = family.find((r) => r.guardianName !== `Parent of ${r.name}`) ?? family[0];
    return { id: newId("gdn"), orgId: ctx.orgId, name: named.guardianName, phone, relation: named.relation, createdAt };
  });
  for (const part of chunks(missing)) await tx.insert(guardians).values(part).onConflictDoNothing();
  return load();
}

/**
 * Second step: create the good rows, all or nothing. The plan is made again after the lock, so two taps, or two
 * people with the same sheet, create each student once. Imported students wait for consent like any other new
 * student: nothing here records a consent or a payment.
 */
export async function runImport(ctx: Ctx, input: ImportInput) {
  requireRole(ctx, "owner", "staff");
  checkInput(ctx, input);
  return ctx.db.transaction(async (tx) => {
    await tx.select({ id: orgs.id }).from(orgs).where(eq(orgs.id, ctx.orgId)).for("no key update");
    const { batches, courses: byId, plan } = await buildPlan(tx, ctx, input);
    const result = { created: plan.ready.length, alreadyHere: plan.alreadyHere.length, problems: plan.problems, openingTotal: plan.openingTotal };
    if (plan.ready.length === 0) return { ...result, importId: null };

    const createdAt = new Date(ctx.now);
    const today = istDateKey(ctx.now);
    const importId = newId("imp");
    await tx.insert(imports).values({ id: importId, orgId: ctx.orgId, fileName: input.fileName.trim().slice(0, 120) || "Pasted cells", rowCount: input.rows.length, createdCount: plan.ready.length, skippedCount: input.rows.length - plan.ready.length, createdBy: ctx.userId, createdAt });
    const guardianOf = await guardianIds(tx, ctx, plan.ready, createdAt);
    const courseOf = (batchId: string) => byId.get(batches.find((b: BatchRow) => b.id === batchId)!.courseId)!;
    const added = plan.ready.map((r) => ({ ...r, id: newId("stu"), course: courseOf(r.batchId) }));

    for (const part of chunks(added)) {
      await tx.insert(students).values(
        part.map((r) => ({ id: r.id, orgId: ctx.orgId, guardianId: guardianOf.get(r.phone)!, name: r.name, grade: r.grade, status: "pending_consent" as const, cardToken: newCardCode(), parentToken: newToken(), admissionNo: r.admissionNo, section: r.section, joinedOn: r.joinedOn, importId, createdAt })),
      );
      await tx.insert(enrolments).values(part.map((r) => ({ id: newId("enr"), orgId: ctx.orgId, studentId: r.id, batchId: r.batchId, startDate: r.joinedOn ?? today, createdAt })));
    }
    const base = { orgId: ctx.orgId, createdAt };
    const dues = added.flatMap((r) => [
      // Number 0: a payment settles the old dues before the new instalments.
      ...(r.openingDues > 0 ? [{ ...base, id: newId("ins"), studentId: r.id, courseId: r.course.id, seq: 0, dueDate: today, amountPaise: r.openingDues, kind: "opening" as const, remindersOn: false }] : []),
      ...(input.newFeesFrom ? planInstalments({ total: r.course.feePaise, count: r.course.instalments, firstDue: input.newFeesFrom }) : []).map((p) => ({ ...base, id: newId("ins"), studentId: r.id, courseId: r.course.id, seq: p.seq, dueDate: p.dueDate, amountPaise: p.amount, kind: "fee" as const, remindersOn: true })),
    ]);
    for (const part of chunks(dues)) await tx.insert(instalments).values(part);
    return { ...result, importId };
  });
}

export async function listImports(ctx: Ctx, limit = 10) {
  requireRole(ctx, "owner", "staff");
  const rows = await ctx.db.select().from(imports).where(eq(imports.orgId, ctx.orgId)).orderBy(desc(imports.createdAt)).limit(limit);
  const waiting = rows.length
    ? await ctx.db
        .select({ importId: students.importId, n: count() })
        .from(students)
        .leftJoin(consentRequests, eq(consentRequests.studentId, students.id))
        .where(and(eq(students.orgId, ctx.orgId), inArray(students.importId, rows.map((r) => r.id)), eq(students.status, "pending_consent"), isNull(consentRequests.id)))
        .groupBy(students.importId)
    : [];
  return rows.map((r) => ({ ...r, canUndo: r.status === "done" && ctx.now - r.createdAt.getTime() < UNDO_MS, toAsk: waiting.find((w) => w.importId === r.id)?.n ?? 0 }));
}

/**
 * Take back an import within 24 hours, while nothing has happened with its students. A guardian who was added
 * by the import goes too, unless another student or a recorded consent choice still needs the record.
 */
export async function undoImport(ctx: Ctx, importId: string) {
  requireRole(ctx, "owner", "staff");
  return ctx.db.transaction(async (tx) => {
    const [imp] = await tx.select().from(imports).where(and(eq(imports.id, importId), eq(imports.orgId, ctx.orgId))).for("update");
    if (!imp) notFound("Import");
    if (imp.status === "undone") throw new StoreError(409, "This import is already undone");
    if (ctx.now - imp.createdAt.getTime() >= UNDO_MS) throw new StoreError(409, "An import can be undone for 24 hours. Now remove students one by one.");
    const mine = and(eq(students.orgId, ctx.orgId), eq(students.importId, importId));
    // `recordPayment` locks the student too, so a payment that is being recorded right now is seen below.
    const added = await tx.select({ id: students.id, name: students.name, guardianId: students.guardianId }).from(students).where(mine).for("update");
    const ids = tx.select({ id: students.id }).from(students).where(mine);
    for (const [table, what] of [[payments, "has a payment"], [attendance, "has attendance"], [marks, "has marks"]] as const) {
      const [{ n }] = await tx.select({ n: count() }).from(table).where(and(eq(table.orgId, ctx.orgId), inArray(table.studentId, ids)));
      if (n > 0) throw new StoreError(409, `This import cannot be undone: a student from it already ${what}.`);
    }
    const parents = await tx.select({ id: guardians.id, phone: guardians.phone }).from(guardians).where(and(eq(guardians.orgId, ctx.orgId), inArray(guardians.id, tx.select({ id: students.guardianId }).from(students).where(mine))));
    const phoneOf = new Map(parents.map((g) => [g.id, g.phone]));
    await forgetMessages(tx, ctx.orgId, added.map((s) => ({ studentId: s.id, name: s.name, phone: phoneOf.get(s.guardianId)! })), new Date(ctx.now));
    await tx.delete(students).where(mine);
    for (const part of chunks([...new Set(added.map((s) => s.guardianId))])) {
      await tx.delete(guardians).where(
        and(
          eq(guardians.orgId, ctx.orgId),
          inArray(guardians.id, part),
          gte(guardians.createdAt, imp.createdAt),
          notExists(tx.select({ one: sql`1` }).from(students).where(eq(students.guardianId, guardians.id))),
          notExists(tx.select({ one: sql`1` }).from(consentRecords).where(and(isNotNull(consentRecords.guardianId), eq(consentRecords.guardianId, guardians.id)))),
        ),
      );
    }
    await tx.update(imports).set({ status: "undone" }).where(eq(imports.id, importId));
    return { removed: added.length };
  });
}

/** Unpaid dues from before ClassNest, largest first. */
export async function openingDues(ctx: Ctx) {
  requireRole(ctx, "owner", "staff");
  const rows = await ctx.db
    .select({ i: instalments, name: students.name, grade: students.grade, guardianName: guardians.name, phone: guardians.phone })
    .from(instalments)
    .innerJoin(students, eq(students.id, instalments.studentId))
    .innerJoin(guardians, eq(guardians.id, students.guardianId))
    .where(and(eq(instalments.orgId, ctx.orgId), eq(instalments.kind, "opening"), notErased));
  return rows
    .map((r) => ({ id: r.i.id, studentId: r.i.studentId, name: r.name, grade: r.grade, guardianName: r.guardianName, phone: r.phone, amount: outstanding(toInstalment(r.i)), remindersOn: r.i.remindersOn }))
    .filter((r) => r.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

/** The owner checked the list. From now on opening dues get reminders and late fees like any other instalment. */
export async function startOpeningReminders(ctx: Ctx) {
  requireRole(ctx, "owner");
  const waiting = (await openingDues(ctx)).filter((d) => !d.remindersOn);
  if (waiting.length === 0) throw new StoreError(409, "Reminders are already on for all old dues");
  await ctx.db.update(instalments).set({ remindersOn: true }).where(and(eq(instalments.orgId, ctx.orgId), eq(instalments.kind, "opening"), eq(instalments.remindersOn, false)));
  return { students: waiting.length, total: formatINR(waiting.reduce((sum, d) => sum + d.amount, 0)) };
}
