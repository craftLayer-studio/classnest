import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as t from "../db/schema";
import { DEMO } from "../seed";
import { at, TODAY, setUpDemoWorld, type World } from "./test-world";
import { cardScan, closeRegister, createTest, listStudents, listTests, publishTest, registerPreview, saveMarks, staffMark, studentDetail, testDetail, todayBoard, visibleBatches } from ".";

const world = setUpDemoWorld();
let w: World;
beforeEach(() => {
  w = world.current;
});

/** Arjun teaches 10 Science A and B and 12 Physics. Kavita teaches 8 Maths and Vocal Beginners. */
const names = (rows: { name: string }[]) => rows.map((r) => r.name).sort();

describe("a teacher works only with their own batches", () => {
  it("shows a teacher their own batches, and the owner and front desk all of them", async () => {
    expect(names((await todayBoard(w.kavita)).batches)).toEqual(["8 Maths", "Vocal Beginners"]);
    expect(names(await visibleBatches(w.kavita))).toEqual(["8 Maths", "Vocal Beginners"]);
    expect((await todayBoard(w.arjun)).batches).toHaveLength(3);
    expect((await todayBoard(w.owner)).batches).toHaveLength(5);
    expect((await todayBoard(w.staff)).batches).toHaveLength(5);
    expect(await visibleBatches(w.staff)).toHaveLength(5);
  });

  it("shows no batch without a teacher to teachers", async () => {
    const maths = await w.batch("8 Maths");
    await w.db.update(t.batches).set({ teacherId: null }).where(eq(t.batches.id, maths.id));
    expect(names((await todayBoard(w.kavita)).batches)).toEqual(["Vocal Beginners"]);
    expect((await todayBoard(w.staff)).batches).toHaveLength(5);
    await expect(registerPreview({ ...w.kavita, now: at(18 * 60 + 30) }, maths.id)).rejects.toMatchObject({ status: 403 });
  });

  it("refuses marks, the register and card scans for another teacher's batch", async () => {
    const b = await w.batch("10 Science B");
    const ishita = await w.student("Ishita Patel");
    for (const status of ["present", "absent"] as const) {
      await expect(staffMark(w.kavita, { batchId: b.id, studentId: ishita.id, status })).rejects.toMatchObject({ status: 403 });
    }
    await expect(registerPreview(w.kavita, b.id)).rejects.toMatchObject({ status: 403 });
    await expect(closeRegister(w.kavita, { batchId: b.id, confirmedAbsent: [ishita.id], classHeld: true })).rejects.toMatchObject({ status: 403 });
    await expect(cardScan(w.kavita, ishita.cardToken)).rejects.toMatchObject({ status: 403 });
    await expect(cardScan(w.kavita, ishita.cardToken, b.id)).rejects.toMatchObject({ status: 403 });
    expect(await w.todayMarks()).toHaveLength(0);

    expect((await cardScan(w.arjun, ishita.cardToken)).batch).toBe(b.name);
    await expect(staffMark(w.staff, { batchId: b.id, studentId: ishita.id, status: "present" })).resolves.toBeTruthy();
  });

  it("does not mark a student present in a batch they are not enrolled in", async () => {
    const ishita = await w.student("Ishita Patel");
    const morning = await w.batch("10 Science A");
    await expect(cardScan(w.arjun, ishita.cardToken, morning.id)).rejects.toThrow(/not in this batch/);
    await expect(cardScan(w.staff, ishita.cardToken, morning.id)).rejects.toThrow(/not in this batch/);
  });

  it("limits tests and marks in the same way", async () => {
    const [test] = await w.db.select().from(t.tests).where(eq(t.tests.name, "Weekly Test: Kinematics"));
    const b = await w.batch("12 Physics");
    expect(await listTests(w.kavita)).toHaveLength(0);
    expect((await listTests(w.arjun)).length).toBe((await listTests(w.staff)).length);
    await expect(testDetail(w.kavita, test.id)).rejects.toMatchObject({ status: 403 });
    await expect(saveMarks(w.kavita, test.id, [])).rejects.toMatchObject({ status: 403 });
    await expect(publishTest(w.kavita, test.id)).rejects.toMatchObject({ status: 403 });
    await expect(createTest(w.kavita, { batchId: b.id, name: "Mock", maxMarks: 50, heldOn: TODAY })).rejects.toMatchObject({ status: 403 });
    expect((await testDetail(w.arjun, test.id)).rows.length).toBeGreaterThan(0);
    await expect(createTest(w.arjun, { batchId: b.id, name: "Mock", maxMarks: 50, heldOn: TODAY })).resolves.toBeTruthy();
  });

  it("keeps student records and guardian contacts away from teachers", async () => {
    const aarav = await w.student("Aarav Sharma");
    expect(aarav.orgId).toBe(DEMO.orgId);
    await expect(listStudents(w.arjun)).rejects.toMatchObject({ status: 403 });
    await expect(studentDetail(w.arjun, aarav.id)).rejects.toMatchObject({ status: 403 });
  });
});
