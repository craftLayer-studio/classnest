import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import * as t from "../db/schema";
import { DEMO } from "../seed";
import { at, BASE, NOW, TODAY, setUpDemoWorld, type World } from "./test-world";
import { closeRegister, ownerDashboard, registerPreview, runJobs, selfCheckIn, sendList, staffMark, todayBoard, type Ctx } from ".";

const world = setUpDemoWorld();
let w: World;
beforeEach(() => {
  w = world.current;
});

const board = async (ctx: Ctx, batchId: string) => (await todayBoard(ctx)).batches.find((b) => b.id === batchId)!;

/** Mark everyone on the register present except the named students. */
async function markPresentExcept(batchId: string, except: string[]) {
  const b = await board(w.staff, batchId);
  for (const s of b.students) if (s.active && !except.includes(s.name)) await staffMark(w.staff, { batchId, studentId: s.id, status: "present" });
}

describe("nobody becomes absent without a person", () => {
  it("writes no mark and no absence message from the cron job or from reading the board", async () => {
    const hourLater = at(17 * 60);
    const jobs = await runJobs(w.db, hourLater, BASE);
    await todayBoard({ ...w.staff, now: hourLater });
    expect(await w.todayMarks()).toHaveLength(0);
    expect(await w.messagesNow("absence_alert")).toHaveLength(0);
    // The cron route keeps its other job.
    expect(jobs[0].reminders.sent).toBeGreaterThan(0);
  });

  it("shows an open register as not closed yet only from 15 minutes after the start", async () => {
    const b = await w.batch("10 Science B");
    expect((await board({ ...w.staff, now: at(15 * 60 + 59) }, b.id)).register).toMatchObject({ state: "open", canClose: false, notClosedYet: false });
    expect((await board({ ...w.staff, now: at(16 * 60 + 14) }, b.id)).register).toMatchObject({ state: "open", canClose: true, notClosedYet: false });
    expect((await board({ ...w.staff, now: at(16 * 60 + 15) }, b.id)).register).toMatchObject({ state: "open", canClose: true, notClosedYet: true });
  });
});

describe("closing a register", () => {
  it("names the students first and writes nothing until the person confirms", async () => {
    const b = await w.batch("10 Science B");
    await markPresentExcept(b.id, ["Ishita Patel", "Myra Khan"]);
    const before = await w.todayMarks();
    const preview = await registerPreview(w.staff, b.id);
    // Myra Khan's guardian did not opt in to updates.
    expect(preview.absent.map((s) => [s.name, s.canMessage])).toEqual([["Ishita Patel", true], ["Myra Khan", false]]);
    expect(preview.askIfHeld).toBe(false);
    expect(await w.todayMarks()).toHaveLength(before.length);

    const res = await closeRegister(w.staff, { batchId: b.id, confirmedAbsent: preview.absent.map((s) => s.id), classHeld: false });
    expect(res).toEqual({ markedAbsent: 2, messagesPrepared: 1, withoutConsent: 1 });
    const absent = (await w.todayMarks()).filter((m) => m.status === "absent");
    expect(absent.map((m) => m.studentId).sort()).toEqual(preview.absent.map((s) => s.id).sort());
    const messages = (await sendList(w.staff)).toSend.filter((m) => m.template === "absence_alert");
    // Both parents are on the send list. The one who did not opt in gets a call, not a message.
    expect(messages.map((m) => [m.student, m.contact]).sort()).toEqual([["Ishita Patel", "whatsapp"], ["Myra Khan", "call"]]);
    const toIshita = messages.find((m) => m.contact === "whatsapp")!;
    expect(toIshita.body).toContain("Ishita Patel was marked absent");
    expect(toIshita.body).not.toMatch(/reply/i);
    expect((await board(w.staff, b.id)).register).toMatchObject({ state: "closed", canClose: false, notClosedYet: false });
  });

  it("touches one batch only", async () => {
    const morning = await w.batch("10 Science A");
    const preview = await registerPreview(w.staff, morning.id);
    await closeRegister(w.staff, { batchId: morning.id, confirmedAbsent: preview.absent.map((s) => s.id), classHeld: true });
    expect(new Set((await w.todayMarks()).map((m) => m.batchId))).toEqual(new Set([morning.id]));
  });

  it("asks if the class was held before most of a batch of 6 or more is marked absent", async () => {
    const b = await w.batch("12 Physics");
    const evening = { ...w.staff, now: at(18 * 60) };
    const preview = await registerPreview(evening, b.id);
    expect(preview.total).toBe(6);
    expect(preview.askIfHeld).toBe(true);
    const confirmedAbsent = preview.absent.map((s) => s.id);
    await expect(closeRegister(evening, { batchId: b.id, confirmedAbsent, classHeld: false })).rejects.toThrow(/Was the class held/);
    expect(await w.todayMarks()).toHaveLength(0);
    expect((await closeRegister(evening, { batchId: b.id, confirmedAbsent, classHeld: true })).markedAbsent).toBe(confirmedAbsent.length);
  });

  it("refuses when someone would become absent whose name was not shown", async () => {
    const b = await w.batch("10 Science B");
    await markPresentExcept(b.id, ["Ishita Patel", "Myra Khan"]);
    const ishita = await w.student("Ishita Patel");
    await expect(closeRegister(w.staff, { batchId: b.id, confirmedAbsent: [ishita.id], classHeld: true })).rejects.toThrow(/Check the names again/);
    expect((await w.todayMarks()).filter((m) => m.status === "absent")).toHaveLength(0);
  });

  it("keeps a student present who checked in after the names were shown", async () => {
    const b = await w.batch("10 Science B");
    await markPresentExcept(b.id, ["Ishita Patel", "Myra Khan"]);
    const preview = await registerPreview(w.staff, b.id);
    const ishita = await w.student("Ishita Patel");
    await selfCheckIn(w.db, DEMO.entranceToken, ishita.cardToken, NOW);
    const res = await closeRegister(w.staff, { batchId: b.id, confirmedAbsent: preview.absent.map((s) => s.id), classHeld: false });
    expect(res).toEqual({ markedAbsent: 1, messagesPrepared: 0, withoutConsent: 1 });
    const [mark] = (await w.todayMarks()).filter((m) => m.studentId === ishita.id);
    expect(mark.status).toBe("present");
  });

  it("prepares the message for a tapped absence only when the register is closed, and only once", async () => {
    const b = await w.batch("10 Science B");
    const ishita = await w.student("Ishita Patel");
    await markPresentExcept(b.id, ["Ishita Patel"]);
    await staffMark(w.staff, { batchId: b.id, studentId: ishita.id, status: "absent" });
    expect(await w.messagesNow("absence_alert")).toHaveLength(0);
    expect((await board(w.staff, b.id)).register.state).toBe("open");

    await closeRegister(w.staff, { batchId: b.id, confirmedAbsent: [ishita.id], classHeld: false });
    expect(await w.messagesNow("absence_alert")).toHaveLength(1);
    await expect(closeRegister(w.staff, { batchId: b.id, confirmedAbsent: [ishita.id], classHeld: false })).rejects.toThrow(/already closed/);

    // Arrives late, then turns out to be absent after all: one message for the day is enough.
    await staffMark(w.staff, { batchId: b.id, studentId: ishita.id, status: "present" });
    await staffMark(w.staff, { batchId: b.id, studentId: ishita.id, status: "absent" });
    await closeRegister(w.staff, { batchId: b.id, confirmedAbsent: [ishita.id], classHeld: false });
    expect(await w.messagesNow("absence_alert")).toHaveLength(1);
  });

  it("refuses before the class starts, on a day without class and for another institute", async () => {
    const later = await w.batch("12 Physics");
    await expect(registerPreview(w.staff, later.id)).rejects.toThrow(/has not started/);
    await expect(closeRegister(w.staff, { batchId: later.id, confirmedAbsent: [], classHeld: true })).rejects.toThrow(/has not started/);
    const b = await w.batch("10 Science B");
    await expect(registerPreview({ ...w.staff, now: NOW + 4 * 86_400_000 }, b.id)).rejects.toThrow(/does not meet today/); // Sunday
    await w.db.insert(t.orgs).values({ id: "org_other", name: "Other", city: "Pune", upiVpa: "o@bank", upiPayee: "O", receiptPrefix: "O", entranceToken: "x1", posterToken: "x2" });
    await expect(closeRegister({ ...w.owner, orgId: "org_other" }, { batchId: b.id, confirmedAbsent: [], classHeld: true })).rejects.toThrow(/not found/);
  });

  it("does not mark a student whose guardian has not given consent yet", async () => {
    const b = await w.batch("10 Science B");
    const laksh = await w.student("Laksh Chouhan");
    expect((await registerPreview(w.staff, b.id)).absent.map((s) => s.name)).not.toContain("Laksh Chouhan");
    await expect(staffMark(w.staff, { batchId: b.id, studentId: laksh.id, status: "absent" })).rejects.toThrow(/consent pending/);
    expect(await w.db.select().from(t.attendance).where(and(eq(t.attendance.studentId, laksh.id), eq(t.attendance.date, TODAY)))).toHaveLength(0);
  });
});

describe("owner dashboard", () => {
  it("measures today only on closed registers, so open ones do not look like full attendance", async () => {
    const b = await w.batch("10 Science B");
    await markPresentExcept(b.id, ["Ishita Patel"]);
    const open = await ownerDashboard(w.owner);
    expect(open.attendance).toMatchObject({ today: null, registersClosed: 0 });
    expect(open.attendance.registersTotal).toBeGreaterThan(1);
    const ishita = await w.student("Ishita Patel");
    await closeRegister(w.owner, { batchId: b.id, confirmedAbsent: [ishita.id], classHeld: false });
    const closed = await ownerDashboard(w.owner);
    expect(closed.attendance.registersClosed).toBe(1);
    expect(closed.attendance.today).toBeGreaterThan(50);
    expect(closed.attendance.today).toBeLessThan(100);
  });
});
