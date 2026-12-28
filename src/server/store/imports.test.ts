import { beforeEach, describe, expect, it } from "vitest";
import { and, count, eq, inArray } from "drizzle-orm";
import { addDays, onlyMapped, readStudentSheet } from "@/domain";
import * as t from "../db/schema";
import { DEMO } from "../seed";
import { at, BASE, NOW, TODAY, setUpDemoWorld, type World } from "./test-world";
import { defaulterList, deleteStudent, feeOverview, listImports, openingDues, parentPage, prepareImportConsent, previewImport, recordPayment, reminderSweep, runImport, sendAllDefaulterReminders, sendFeeReminder, sendList, startOpeningReminders, submitConsent, undoImport, StoreError, type Ctx, type ImportInput } from ".";

const world = setUpDemoWorld();
let w: World;
let batchId: string;
beforeEach(async () => {
  w = world.current;
  batchId = (await w.batch("10 Science B")).id;
});

/** The request the screen sends for a pasted text, with the guessed columns. */
export function pasted(text: string, defaultBatchId: string | null, more: Partial<ImportInput> = {}): ImportInput {
  const sheet = readStudentSheet(text);
  return { ...onlyMapped(sheet, sheet.columns), fileName: "Pasted cells", batchFor: {}, defaultBatchId, newFeesFrom: null, ...more };
}

const HEAD = "Student Name\tMobile No\tClass\tAdm No\tTotal Fee\tPaid\tAadhaar No";
const importNow = (text: string, more: Partial<ImportInput> = {}) => runImport(w.owner, pasted(text, batchId, more));
const importedBy = (importId: string) => w.db.select().from(t.students).where(eq(t.students.importId, importId)).orderBy(t.students.name);
const rowsIn = async (table: typeof t.students | typeof t.guardians | typeof t.instalments | typeof t.payments | typeof t.consentRecords | typeof t.enrolments) => (await w.db.select({ n: count() }).from(table))[0].n;

/** 150 students; every third one is a sibling of the student before. */
const phoneOf = (i: number) => `98100${String(i % 3 === 2 ? i - 1 : i).padStart(5, "0")}`;
const BIG = [HEAD, ...Array.from({ length: 150 }, (_, i) => `Student ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}\t${phoneOf(i)}\tClass 10\tS-${i}\t12000\t5000\t`)].join("\n");

describe("importing a student sheet", () => {
  it("creates 150 students from 150 rows, one guardian per phone, and nothing when the sheet comes again", async () => {
    const before = { students: await rowsIn(t.students), guardians: await rowsIn(t.guardians) };
    const first = await importNow(BIG);
    expect(first).toMatchObject({ created: 150, alreadyHere: 0, problems: [], openingTotal: 150 * 700_000 });
    expect(await rowsIn(t.students)).toBe(before.students + 150);
    expect(await rowsIn(t.guardians)).toBe(before.guardians + new Set(Array.from({ length: 150 }, (_, i) => phoneOf(i))).size);

    const second = await importNow(BIG);
    expect(second).toMatchObject({ created: 0, alreadyHere: 150, importId: null });
    expect(await rowsIn(t.students)).toBe(before.students + 150);
    expect(await listImports(w.owner)).toMatchObject([{ rowCount: 150, createdCount: 150, skippedCount: 0, canUndo: true }]);
  });

  it("gives back a row with a shortened phone number and creates the others", async () => {
    const text = `${HEAD}\nMyra Sen\t9.87654E+09\t10\nOm Sen\t9810000001\t10`;
    const res = await importNow(text);
    expect(res.created).toBe(1);
    expect(res.problems).toEqual([{ row: 2, name: "Myra Sen", reasons: ["Excel changed this number. Format the column as text and paste again."] }]);
    expect(await w.student("Myra Sen")).toBeUndefined();
  });

  it("stores no value of an Aadhaar column, and refuses it when somebody sends it anyway", async () => {
    const text = `${HEAD}\nOm Sen\t9810000001\t10\tS-1\t12000\t5000\t2345 6789 0123`;
    const { importId } = await importNow(text);
    const everything = JSON.stringify([await importedBy(importId!), await w.db.select().from(t.imports), await w.db.select().from(t.guardians), await w.db.select().from(t.instalments)]);
    expect(everything).not.toMatch(/2345 6789/);
    const sheet = pasted(text, batchId);
    await expect(runImport(w.owner, { ...sheet, columns: [...sheet.columns, { header: "Aadhaar No", field: "section" }] })).rejects.toThrow(/never imports/);
  });

  it("turns total minus paid into one opening instalment, with no payment and no message", async () => {
    const paymentsBefore = await rowsIn(t.payments);
    const { importId } = await importNow(`${HEAD}\nOm Sen\t9810000001\t10\tS-1\t₹12,000\t5,000`);
    const [om] = await importedBy(importId!);
    const dues = await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, om.id));
    expect(dues).toMatchObject([{ kind: "opening", amountPaise: 700_000, paidPaise: 0, dueDate: TODAY, remindersOn: false }]);
    expect(await rowsIn(t.payments)).toBe(paymentsBefore);

    // Even with consent on file, ten days later: no reminder, no late fee.
    await consentOf(om);
    const later = NOW + 10 * 86_400_000;
    await reminderSweep(w.db, DEMO.orgId, later, BASE);
    expect((await w.messagesNow("fee_reminder")).filter((m) => m.toPhone === "+919810000001")).toHaveLength(0);
    expect((await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, om.id)))[0].lateFeePaise).toBe(0);
  });

  it("records no consent: the students wait for it and nothing can be sent", async () => {
    const consents = await rowsIn(t.consentRecords);
    const { importId } = await importNow(`${HEAD}\nOm Sen\t9810000001\t10\tS-1\t12000\t5000`);
    const [om] = await importedBy(importId!);
    expect(om.status).toBe("pending_consent");
    expect(await rowsIn(t.consentRecords)).toBe(consents);
    await expect(sendFeeReminder(w.staff, om.id)).rejects.toThrow(/has not opted in/);
  });

  it("adds the course fee plan only when a start date is picked", async () => {
    const plain = await importNow("Student Name\tMobile\tClass\nOm Sen\t9810000001\t10");
    const [om] = await importedBy(plain.importId!);
    expect(await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, om.id))).toHaveLength(0);

    const from = addDays(TODAY, 6);
    const planned = await importNow(`${HEAD}\nIra Sen\t9810000002\t10\t\t12000\t5000`, { newFeesFrom: from });
    const [ira] = await importedBy(planned.importId!);
    const dues = await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, ira.id)).orderBy(t.instalments.seq);
    expect(dues.map((d) => [d.kind, d.seq])).toEqual([["opening", 0], ["fee", 1], ["fee", 2], ["fee", 3]]);
    expect(dues[1].dueDate).toBe(from);
    expect(dues.slice(1).reduce((sum, d) => sum + d.amountPaise, 0)).toBe(3_600_000);
    // The old dues are settled first.
    await recordPayment(w.staff, { studentId: ira.id, amountPaise: 700_000, mode: "cash" });
    expect((await w.db.select().from(t.instalments).where(and(eq(t.instalments.studentId, ira.id), eq(t.instalments.kind, "opening"))))[0].paidPaise).toBe(700_000);
    await expect(importNow("Student Name\tMobile\tClass\nUma Sen\t9810000003\t10", { newFeesFrom: addDays(TODAY, -1) })).rejects.toThrow(/today or later/);
  });

  it("keeps the saved name of a guardian who is already here", async () => {
    const aarav = await w.student("Aarav Sharma");
    const [g] = await w.db.select().from(t.guardians).where(eq(t.guardians.id, aarav.guardianId));
    const { importId } = await importNow(`Student Name\tFather's Name\tMobile\tClass\nTara Sharma\tSomebody Else\t${g.phone}\t8`);
    const [tara] = await importedBy(importId!);
    expect(tara.guardianId).toBe(g.id);
    expect((await w.db.select().from(t.guardians).where(eq(t.guardians.id, g.id)))[0].name).toBe("Sunil Sharma");
  });

  it("shows the same result before anything is saved", async () => {
    const before = await rowsIn(t.students);
    const p = await previewImport(w.staff, pasted(`${HEAD}\nOm Sen\t9810000001\t10\tS-1\t12000\t5000\nAarav Sharma\t98270 00105\t10\nMyra\t12\t10`, batchId, { newFeesFrom: TODAY }));
    expect(p).toMatchObject({ total: 3, readyCount: 1, alreadyHereCount: 1, openingTotal: 700_000, openingCount: 1, newFees: 3_600_000, classes: [{ text: "10", batchId: null, count: 3 }] });
    expect(p.ready[0]).toMatchObject({ name: "Om Sen", batch: "10 Science B (evening)" });
    expect(p.problems).toHaveLength(1);
    expect(await rowsIn(t.students)).toBe(before);
  });

  it("refuses too many rows, missing columns and teachers", async () => {
    const many = pasted("Student Name\tMobile\tClass\nOm\t9810000001\t10", batchId);
    await expect(runImport(w.owner, { ...many, rows: Array.from({ length: 1001 }, (_, i) => ({ row: i + 2, cells: ["Om", "9810000001", "10"] })) })).rejects.toThrow(/1000 rows/);
    await expect(runImport(w.owner, pasted("Student Name\tClass\nOm\t10", batchId))).rejects.toThrow(/mobile number/);
    await expect(runImport(w.arjun, many)).rejects.toThrow(/access/);
    await expect(previewImport(w.arjun, many)).rejects.toThrow(/access/);
  });
});

/** The guardian agrees to everything needed for reminders. */
async function consentOf(s: { id: string; guardianId: string }) {
  await w.db.insert(t.consentRequests).values({ id: `crq_${s.id}`, orgId: DEMO.orgId, guardianId: s.guardianId, studentId: s.id, token: `tok-${s.id}` });
  await submitConsent(w.db, `tok-${s.id}`, { child_data: true, service_updates: true, marketing: false }, NOW);
}

describe("reminders for opening dues", () => {
  const TEXT = `${HEAD}\nOm Sen\t9810000001\t10\tS-1\t12000\t5000`;
  const inTenDays = (ctx: Ctx) => ({ ...ctx, now: NOW + 10 * 86_400_000 });
  const toOm = async () => (await w.messagesNow("fee_reminder")).filter((m) => m.toPhone === "+919810000001");

  it("shows the dues at once, but sends nothing until the owner starts reminders", async () => {
    const { importId } = await importNow(TEXT);
    const [om] = await importedBy(importId!);
    await consentOf(om);
    expect(await openingDues(w.staff)).toMatchObject([{ name: "Om Sen", amount: 700_000, remindersOn: false }]);
    expect((await feeOverview(w.staff)).upcoming.map((u) => u.studentId)).toContain(om.id);

    expect((await defaulterList(inTenDays(w.staff))).find((d) => d.studentId === om.id)).toMatchObject({ overdue: 700_000, remindersOff: true });
    await expect(sendFeeReminder(inTenDays(w.staff), om.id)).rejects.toThrow(/Reminders for old dues are off/);
    await sendAllDefaulterReminders(inTenDays(w.staff));
    expect(await toOm()).toHaveLength(0);

    await expect(startOpeningReminders(w.staff)).rejects.toThrow(/access/);
    expect(await startOpeningReminders(w.owner)).toEqual({ students: 1, total: "₹7,000" });
    await expect(startOpeningReminders(w.owner)).rejects.toThrow(/already on/);
    await reminderSweep(w.db, DEMO.orgId, inTenDays(w.owner).now, BASE);
    expect(await toOm()).toHaveLength(1);
  });

  it("are shown to the parent as earlier dues", async () => {
    const { importId } = await importNow(TEXT);
    const [om] = await importedBy(importId!);
    expect((await parentPage(w.db, om.parentToken, NOW))!.fees).toMatchObject({ dueNow: 700_000, instalments: [{ kind: "opening" }] });
  });
});

describe("consent links for an import", () => {
  const TEXT = `${HEAD}\nOm Sen\t9810000001\t10\nIra Sen\t9810000001\t10`;
  const links = async () => (await sendList(w.staff)).toSend.filter((m) => m.phone === "+919810000001");

  it("puts one link per student on the send list, and none on a second tap", async () => {
    const { importId } = await importNow(TEXT);
    expect((await listImports(w.staff))[0].toAsk).toBe(2);
    expect(await prepareImportConsent(w.staff, importId!)).toEqual({ prepared: 2 });
    expect(await prepareImportConsent(w.staff, importId!)).toEqual({ prepared: 0 });
    expect((await listImports(w.staff))[0].toAsk).toBe(0);
    const items = await links();
    expect(items.map((m) => m.student).sort()).toEqual(["Ira Sen", "Om Sen"]);
    const token = items.find((m) => m.student === "Om Sen")!.body.match(/consent\/([\w-]+)/)![1];
    expect(await submitConsent(w.db, token, { child_data: true, service_updates: true, marketing: false }, NOW)).toEqual({ activated: true });
    expect((await links()).map((m) => m.student)).toEqual(["Ira Sen"]);
  });

  it("leave the list, and the names leave the texts, when the import is undone", async () => {
    const { importId } = await importNow(TEXT);
    await prepareImportConsent(w.staff, importId!);
    await undoImport(w.owner, importId!);
    expect(await links()).toHaveLength(0);
    const rows = await w.db.select().from(t.outbox).where(eq(t.outbox.toPhone, "+919810000001"));
    expect(rows.map((m) => [m.status, m.body])).toEqual([["expired", "Erased"], ["expired", "Erased"]]);
  });
});

describe("undoing an import", () => {
  const TEXT = `${HEAD}\nOm Sen\t9810000001\t10\tS-1\t12000\t5000\nIra Sen\t9810000001\t8\tS-2\t\t\nTara Sharma\t98270 00105\t8\tS-3\t\t`;

  it("removes the students, their dues and the new guardians, and lets the sheet come again", async () => {
    const before = { students: await rowsIn(t.students), guardians: await rowsIn(t.guardians), instalments: await rowsIn(t.instalments), enrolments: await rowsIn(t.enrolments) };
    const { importId } = await importNow(TEXT);
    expect(await undoImport(w.owner, importId!)).toEqual({ removed: 3 });
    expect({ students: await rowsIn(t.students), guardians: await rowsIn(t.guardians), instalments: await rowsIn(t.instalments), enrolments: await rowsIn(t.enrolments) }).toEqual(before);
    expect(await listImports(w.owner)).toMatchObject([{ status: "undone", canUndo: false }]);
    await expect(undoImport(w.owner, importId!)).rejects.toThrow(/already undone/);
    expect((await importNow(TEXT)).created).toBe(3);
  });

  it("is refused after a payment, after attendance and after 24 hours", async () => {
    const { importId } = await importNow(TEXT);
    const [, om] = await importedBy(importId!);
    const late = { ...w.owner, now: NOW + 24 * 60 * 60_000 };
    await expect(undoImport(late, importId!)).rejects.toThrow(/24 hours/);
    await w.db.insert(t.attendance).values({ id: "att_x", orgId: DEMO.orgId, studentId: om.id, batchId, date: TODAY, status: "present", source: "staff" });
    await expect(undoImport(w.owner, importId!)).rejects.toThrow(/has attendance/);
    await w.db.delete(t.attendance).where(eq(t.attendance.id, "att_x"));
    await recordPayment(w.staff, { studentId: om.id, amountPaise: 100, mode: "cash" });
    await expect(undoImport(w.owner, importId!)).rejects.toThrow(/has a payment/);
    expect(await importedBy(importId!)).toHaveLength(3);
    // Also when the student was erased since: the receipt is still there.
    await deleteStudent(w.owner, om.id);
    await expect(undoImport(w.owner, importId!)).rejects.toThrow(/has a payment/);
  });

  it("keeps a guardian who has answered a consent link", async () => {
    const { importId } = await importNow(TEXT);
    const om = await w.student("Om Sen");
    await consentOf(om);
    await undoImport(w.owner, importId!);
    expect(await w.db.select().from(t.guardians).where(eq(t.guardians.id, om.guardianId))).toHaveLength(1);
    expect(await w.db.select().from(t.guardians).where(inArray(t.guardians.phone, ["+919810000001"]))).toHaveLength(1);
  });
});

describe("another institute", () => {
  it("cannot see, undo or use anything of this one", async () => {
    await w.db.insert(t.orgs).values({ id: "org_other", name: "Other", city: "Pune", upiVpa: "o@bank", upiPayee: "O", receiptPrefix: "O", entranceToken: "x1", posterToken: "x2" });
    const other: Ctx = { ...w.owner, orgId: "org_other", now: at(17 * 60) };
    const { importId } = await importNow(`${HEAD}\nOm Sen\t9810000001\t10\tS-1\t12000\t5000`);
    expect(await listImports(other)).toEqual([]);
    expect(await openingDues(other)).toEqual([]);
    await expect(undoImport(other, importId!)).rejects.toThrow(/not found/);
    await expect(startOpeningReminders(other)).rejects.toBeInstanceOf(StoreError);
    expect((await openingDues(w.owner))[0].remindersOn).toBe(false);
    // The batch of the first institute is no batch for the second one.
    const sheet = pasted("Student Name\tMobile\tClass\nOm Sen\t9810000001\t10 Science B (evening)", batchId);
    expect(await runImport(other, sheet)).toMatchObject({ created: 0, importId: null, problems: [{ reasons: ['No batch is chosen for "10 Science B (evening)"'] }] });
  });
});
