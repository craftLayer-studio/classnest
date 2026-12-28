import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { istInstant } from "@/domain";
import * as t from "../db/schema";
import { DEMO } from "../seed";
import { NOW, setUpDemoWorld, TODAY, type World } from "./test-world";
import {
  closeRegister,
  deleteStudent,
  markMessage,
  openMessage,
  ownerDashboard,
  parentSetConsent,
  publishTest,
  recordPayment,
  registerPreview,
  reminderSweep,
  resendConsent,
  sendAdmissionOffer,
  sendAllDefaulterReminders,
  sendFeeReminder,
  sendList,
  setGuardianLanguage,
  staffMark,
  submitConsent,
  toSendCount,
  updateSettings,
  type Ctx,
} from ".";

const world = setUpDemoWorld();
let w: World;

/** A real institute: the demo never opens WhatsApp. */
beforeEach(async () => {
  w = world.current;
  await w.db.update(t.orgs).set({ isDemo: false }).where(eq(t.orgs.id, DEMO.orgId));
  await w.db.delete(t.outbox);
});

const later = (ctx: Ctx, days: number): Ctx => ({ ...ctx, now: NOW + days * 86_400_000 });
const guardianOf = async (name: string) => (await w.db.select().from(t.guardians).where(eq(t.guardians.id, (await w.student(name)).guardianId)))[0];
const row = async (id: string) => (await w.db.select().from(t.outbox).where(eq(t.outbox.id, id)))[0];

/** Moves a child to the family of another one. */
async function makeSiblings(child: string, sibling: string) {
  await w.db.update(t.students).set({ guardianId: (await w.student(child)).guardianId }).where(eq(t.students.name, sibling));
}

async function setDues(name: string, dues: [due: string, rupees: number][]) {
  const s = await w.student(name);
  const [old] = await w.db.select().from(t.instalments).where(eq(t.instalments.studentId, s.id));
  await w.db.delete(t.instalments).where(eq(t.instalments.studentId, s.id));
  await w.db.insert(t.instalments).values(dues.map(([dueDate, rupees], i) => ({ id: `ins_${name}_${i}`, orgId: DEMO.orgId, studentId: s.id, courseId: old.courseId, seq: i + 1, dueDate, amountPaise: rupees * 100 })));
}

async function closeWithAbsent(...names: string[]) {
  const b = await w.batch("10 Science B");
  const board = await w.db.select({ id: t.students.id, name: t.students.name }).from(t.enrolments).innerJoin(t.students, eq(t.students.id, t.enrolments.studentId)).where(and(eq(t.enrolments.batchId, b.id), eq(t.students.status, "active")));
  for (const s of board) if (!names.includes(s.name)) await staffMark(w.staff, { batchId: b.id, studentId: s.id, status: "present" });
  const { absent } = await registerPreview(w.staff, b.id);
  await closeRegister(w.staff, { batchId: b.id, confirmedAbsent: absent.map((a) => a.id), classHeld: true });
  return b;
}

const absences = async (ctx: Ctx = w.staff) => (await sendList(ctx)).toSend.filter((m) => m.template === "absence_alert");

describe("one fee reminder for a family", () => {
  it("adds up two children and three due months, once a day however often the job runs", async () => {
    await makeSiblings("Aarav Sharma", "Ishita Patel");
    await setDues("Aarav Sharma", [["2026-10-25", 4000], ["2026-11-22", 4000], ["2027-01-10", 4000]]);
    await setDues("Ishita Patel", [["2026-11-28", 2500]]);
    const { phone } = await guardianOf("Aarav Sharma");
    const mine = async () => (await sendList(w.staff)).toSend.filter((m) => m.phone === phone);

    await updateSettings(w.owner, { lateFeePaise: 0 });
    await reminderSweep(w.db, DEMO.orgId, NOW, "http://test.local");
    const [item, ...more] = await mine();
    expect(more).toHaveLength(0);
    expect(item.body).toContain("fees of ₹10,500 are due");
    expect(item.body).toContain("Aarav Sharma: ₹8,000, due since 25 Oct 2026");
    expect(item.body).toContain("Ishita Patel: ₹2,500, due on 28 Nov 2026");
    expect(item.link).toContain("https://wa.me/91");

    const again = await reminderSweep(w.db, DEMO.orgId, NOW, "http://test.local");
    await sendAllDefaulterReminders(w.staff);
    expect(await sendFeeReminder(w.staff, (await w.student("Ishita Patel")).id)).toEqual({ prepared: false });
    expect(again).toEqual({ sent: 0, calls: 0, lateFees: 0 });
    expect(await mine()).toHaveLength(1);
  });

  it("takes the place of an older one, and leaves the list when the family pays", async () => {
    const s = await w.student("Vihaan Gupta");
    await sendFeeReminder(w.staff, s.id);
    await sendFeeReminder(later(w.staff, 1), s.id);
    const reminders = async () => (await sendList(later(w.staff, 1))).toSend.filter((m) => m.template === "fee_reminder");
    expect(await reminders()).toHaveLength(1);
    await recordPayment(later(w.staff, 1), { studentId: s.id, amountPaise: 100_000, mode: "cash" });
    expect(await reminders()).toHaveLength(0);
    const [receipt] = (await sendList(later(w.staff, 1))).toSend;
    expect(receipt).toMatchObject({ template: "fee_receipt", student: "Vihaan Gupta" });
    // The rest is still due, so a person can ask for it the same day.
    expect(await sendFeeReminder(later(w.staff, 1), s.id)).toEqual({ prepared: true });
  });

  it("keeps asking for the brother or sister when one child is paid", async () => {
    await makeSiblings("Aarav Sharma", "Ishita Patel");
    await setDues("Aarav Sharma", [["2026-11-22", 4000]]);
    await setDues("Ishita Patel", [["2026-11-22", 2500]]);
    const { id } = await w.student("Aarav Sharma");
    await sendFeeReminder(w.staff, id);
    await recordPayment(w.staff, { studentId: id, amountPaise: 400_000, mode: "cash" });
    const reminders = (await sendList(w.staff)).toSend.filter((m) => m.template === "fee_reminder");
    expect(reminders).toHaveLength(1);
    expect(reminders[0].body).toContain("Ishita Patel");
    expect(reminders[0].body).toContain("₹2,500");
    expect(reminders[0].body).not.toContain("Aarav Sharma");
  });

  it("cannot go back on the list after the fee is paid", async () => {
    const s = await w.student("Vihaan Gupta");
    await sendFeeReminder(w.staff, s.id);
    const [item] = (await sendList(w.staff)).toSend;
    await markMessage(w.staff, item.id, "skipped");
    await recordPayment(w.staff, { studentId: s.id, amountPaise: 100_000, mode: "cash" });
    await expect(markMessage(w.staff, item.id, "back")).rejects.toThrow(/cannot go back/);
    expect((await row(item.id)).status).toBe("skipped");
  });
});

describe("messages on the dashboard", () => {
  it("does not count messages from before the send list as sent, except in the demo", async () => {
    await w.db.insert(t.outbox).values({ id: "msg_old", orgId: DEMO.orgId, channel: "whatsapp", category: "utility", template: "fee_reminder", toPhone: "+919826011111", body: "Old", costPaise: 0, status: "simulated", createdAt: new Date(NOW - 86_400_000) });
    expect((await ownerDashboard(w.owner)).messages).toMatchObject({ total: 0, remindersSent: 0 });
    await w.db.update(t.orgs).set({ isDemo: true }).where(eq(t.orgs.id, DEMO.orgId));
    expect((await ownerDashboard(w.owner)).messages).toMatchObject({ total: 1, remindersSent: 1 });
  });
});

describe("sending by hand", () => {
  it("stays unsent when WhatsApp was opened, until the person confirms", async () => {
    await sendFeeReminder(w.staff, (await w.student("Arjun Rathore")).id);
    const [item] = (await sendList(w.staff)).toSend;
    expect(await toSendCount(w.staff)).toBe(1);

    await openMessage(w.staff, item.id);
    const after = await sendList(w.staff);
    expect(after.toSend).toMatchObject([{ id: item.id, state: "opened", handledBy: DEMO.staff.name }]);
    expect(after.done).toHaveLength(0);

    await markMessage(w.staff, item.id, "later");
    expect((await sendList(w.staff)).toSend[0].state).toBe("to_send");

    await openMessage(w.staff, item.id);
    await markMessage(w.staff, item.id, "sent");
    const done = await sendList(w.staff);
    expect(done.toSend).toHaveLength(0);
    expect(done.done).toMatchObject([{ id: item.id, state: "sent_by_hand", handledBy: DEMO.staff.name, handledAt: NOW, canPutBack: true }]);
    // A second person must not send it again.
    await expect(openMessage(w.owner, item.id)).rejects.toThrow(/already dealt with/);
    await expect(markMessage(w.owner, item.id, "skipped")).rejects.toThrow(/already dealt with/);

    await markMessage(w.owner, item.id, "back");
    expect((await sendList(w.staff)).toSend).toMatchObject([{ state: "to_send", handledBy: DEMO.owner.name }]);
  });

  it("expires yesterday's absence: no link, no way to open it", async () => {
    await closeWithAbsent("Ishita Patel");
    const [item] = await absences();
    expect(item.link).toContain("wa.me");
    const tomorrow = later(w.staff, 1);
    expect(await absences(tomorrow)).toHaveLength(0);
    expect(await toSendCount(tomorrow)).toBe(0);
    const old = (await sendList(tomorrow)).skipped.find((m) => m.id === item.id);
    expect(old).toMatchObject({ state: "expired", link: null, askLate: false, canPutBack: false });
    await expect(openMessage(tomorrow, item.id)).rejects.toThrow(/too old/);
    await expect(markMessage(tomorrow, item.id, "sent")).rejects.toThrow(/too old/);
  });

  it("still takes the answer for a message that was opened before it expired", async () => {
    await closeWithAbsent("Ishita Patel");
    const [item] = await absences();
    await openMessage(w.staff, item.id);
    const tomorrow = later(w.staff, 1);
    expect((await sendList(tomorrow)).skipped.find((m) => m.id === item.id)).toMatchObject({ askLate: true, link: null });
    expect(await markMessage(tomorrow, item.id, "sent")).toEqual({ state: "sent_by_hand" });
  });

  it("never opens WhatsApp in the demo and saves a confirmed message as simulated", async () => {
    await w.db.update(t.orgs).set({ isDemo: true }).where(eq(t.orgs.id, DEMO.orgId));
    await sendFeeReminder(w.staff, (await w.student("Arjun Rathore")).id);
    const [item] = (await sendList(w.staff)).toSend;
    expect(item.link).toBeNull();
    await expect(openMessage(w.staff, item.id)).rejects.toThrow(/made up/);
    expect(await markMessage(w.staff, item.id, "sent")).toEqual({ state: "simulated" });
    expect((await sendList(w.staff)).done).toMatchObject([{ state: "simulated", handledBy: DEMO.staff.name }]);
  });
});

describe("a corrected absence", () => {
  it("takes an unsent message off the list and brings it back when the student is absent after all", async () => {
    const b = await closeWithAbsent("Ishita Patel");
    const s = await w.student("Ishita Patel");
    await staffMark(w.staff, { batchId: b.id, studentId: s.id, status: "present" });
    expect(await absences()).toHaveLength(0);
    await staffMark(w.staff, { batchId: b.id, studentId: s.id, status: "absent" });
    expect(await absences()).toHaveLength(0);
    const res = await closeRegister(w.staff, { batchId: b.id, confirmedAbsent: [s.id], classHeld: false });
    expect(res.messagesPrepared).toBe(1);
    expect(await absences()).toHaveLength(1);
  });

  it("prepares no second message when the first one was sent", async () => {
    const b = await closeWithAbsent("Ishita Patel");
    const s = await w.student("Ishita Patel");
    const [item] = await absences();
    await openMessage(w.staff, item.id);
    await markMessage(w.staff, item.id, "sent");
    await staffMark(w.staff, { batchId: b.id, studentId: s.id, status: "present" });
    await staffMark(w.staff, { batchId: b.id, studentId: s.id, status: "absent" });
    expect((await closeRegister(w.staff, { batchId: b.id, confirmedAbsent: [s.id], classHeld: false })).messagesPrepared).toBe(0);
    expect(await absences()).toHaveLength(0);
  });
});

describe("consent", () => {
  it("is read when the list is shown: a parent who says no gets a call, and no offers at all", async () => {
    const s = await w.student("Aarav Sharma");
    await setDues("Aarav Sharma", [["2026-11-20", 4000]]);
    await sendFeeReminder(w.staff, s.id);
    await sendAdmissionOffer(w.owner, "Early admission discount this week.");
    const { phone } = await guardianOf("Aarav Sharma");
    const mine = async () => (await sendList(w.staff)).toSend.filter((m) => m.phone === phone).map((m) => [m.template, m.contact, m.link !== null]);
    expect(await mine()).toEqual(expect.arrayContaining([["fee_reminder", "whatsapp", true], ["admission_offer", "whatsapp", true]]));

    await parentSetConsent(w.db, s.parentToken, "service_updates", false, NOW + 1);
    await parentSetConsent(w.db, s.parentToken, "marketing", false, NOW + 2);
    expect(await mine()).toEqual(expect.arrayContaining([["fee_reminder", "call", false], ["admission_offer", "none", false]]));
    const [item] = (await sendList(w.staff)).toSend.filter((m) => m.phone === phone && m.template === "fee_reminder");
    await expect(openMessage(w.staff, item.id)).rejects.toThrow(/has not agreed/);
    expect(await markMessage(w.staff, item.id, "called")).toEqual({ state: "called" });
  });

  it("keeps one consent link per child on the list, and none after the parent has answered", async () => {
    const s = await w.student("Laksh Chouhan");
    await resendConsent(w.staff, s.id);
    await resendConsent(w.staff, s.id);
    const links = async () => (await sendList(w.staff)).toSend.filter((m) => m.template === "consent_request");
    const [item, ...more] = await links();
    expect(more).toHaveLength(0);
    expect(item).toMatchObject({ contact: "whatsapp", student: "Laksh Chouhan" });
    await submitConsent(w.db, item.body.match(/consent\/([\w-]+)/)![1], { child_data: true, service_updates: true, marketing: false }, NOW);
    expect(await links()).toHaveLength(0);
  });
});

describe("texts", () => {
  it("use the language of the parent, else of the institute, and the number of the centre", async () => {
    await updateSettings(w.owner, { language: "hi", phone: "98260 55555" });
    await closeWithAbsent("Ishita Patel", "Ananya Singh");
    const text = async (name: string) => (await absences()).find((m) => m.student === name)!.body;
    expect(await text("Ishita Patel")).toMatch(/अनुपस्थिति.*\+91 98260 55555/);

    await setGuardianLanguage(w.staff, (await w.student("Arjun Rathore")).id, "en");
    await sendFeeReminder(w.staff, (await w.student("Arjun Rathore")).id);
    expect((await sendList(w.staff)).toSend.find((m) => m.template === "fee_reminder")!.body).toMatch(/Pay by UPI/);
    await expect(updateSettings(w.owner, { phone: "12345" })).rejects.toThrow(/10-digit/);
  });

  it("are gone when the child is erased, also from a message for the whole family", async () => {
    await makeSiblings("Vihaan Gupta", "Arjun Rathore");
    const s = await w.student("Arjun Rathore");
    await sendFeeReminder(w.staff, s.id);
    const [item] = (await sendList(w.staff)).toSend;
    expect(item.body).toContain("Arjun Rathore");
    await deleteStudent(w.owner, s.id);
    expect(await row(item.id)).toMatchObject({ body: "Erased", status: "expired" });
  });
});

describe("limits", () => {
  it("prepares a report card message once per test and student", async () => {
    const [test] = (await w.db.select().from(t.tests)).filter((x) => x.publishedAt === null);
    const first = await publishTest(w.owner, test.id);
    expect(first.sent).toBeGreaterThan(0);
    expect((await publishTest(w.owner, test.id)).sent).toBe(0);
  });

  it("shows and changes only messages of the own institute, and not for teachers", async () => {
    await sendFeeReminder(w.staff, (await w.student("Arjun Rathore")).id);
    const [item] = (await sendList(w.staff)).toSend;
    await w.db.insert(t.orgs).values({ id: "org_other", name: "Other", city: "Pune", upiVpa: "a@b", upiPayee: "Other", receiptPrefix: "OTH", entranceToken: "e2", posterToken: "p2" });
    const [user] = await w.db.insert(t.users).values({ id: "usr_other", orgId: "org_other", role: "owner", name: "Other", phone: "+919800000009" }).returning();
    const other: Ctx = { ...w.owner, orgId: "org_other", userId: user.id };
    expect(await sendList(other)).toMatchObject({ total: 0, toSend: [], done: [], skipped: [] });
    await expect(openMessage(other, item.id)).rejects.toThrow(/not found/);
    await expect(markMessage(other, item.id, "sent")).rejects.toThrow(/not found/);
    await expect(setGuardianLanguage(other, (await w.student("Arjun Rathore")).id, "hi")).rejects.toThrow(/not found/);
    await expect(sendList(w.arjun)).rejects.toThrow(/do not have access/);
    await expect(markMessage(w.arjun, item.id, "sent")).rejects.toThrow(/do not have access/);
  });

  it("puts absences first and says when to wait for the morning", async () => {
    await sendFeeReminder(w.staff, (await w.student("Arjun Rathore")).id);
    await closeWithAbsent("Ishita Patel");
    const list = await sendList(w.staff);
    expect(list.toSend[0].template).toBe("absence_alert");
    expect(list.waitForMorning).toBe(false);
    expect((await sendList({ ...w.staff, now: istInstant(TODAY, 21 * 60) })).waitForMorning).toBe(true);
  });
});
