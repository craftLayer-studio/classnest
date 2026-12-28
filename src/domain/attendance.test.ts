import { describe, expect, it } from "vitest";
import { attendancePercent, chronicAbsentees, registerSummary, shouldAlert, type RegisterEntry } from "./attendance";

describe("attendance", () => {
  it("computes attendance percent", () => {
    expect(attendancePercent([])).toBeNull();
    expect(attendancePercent([{ status: "present" }, { status: "present" }, { status: "absent" }])).toBe(67);
  });

  it("flags chronic absentees", () => {
    const marks = ["a", "a", "a", "b"].map((studentId) => ({ studentId, status: "absent" as const }));
    expect(chronicAbsentees(marks)).toEqual([{ studentId: "a", absences: 3 }]);
  });

  it("alerts on absence only by default", () => {
    expect(shouldAlert("absence_only", "absent")).toBe(true);
    expect(shouldAlert("absence_only", "present")).toBe(false);
    expect(shouldAlert("all", "present")).toBe(true);
  });
});

describe("register", () => {
  const present = (id: string): RegisterEntry => ({ id, mark: { status: "present", source: "qr_self" } });
  const tappedAbsent = (id: string): RegisterEntry => ({ id, mark: { status: "absent", source: "staff" } });
  const confirmedAbsent = (id: string): RegisterEntry => ({ id, mark: { status: "absent", source: "auto" } });
  const none = (id: string): RegisterEntry => ({ id, mark: null });

  it("stays open while a student has no mark or a tapped absence nobody confirmed", () => {
    expect(registerSummary([present("a"), none("b")])).toMatchObject({ state: "open", toConfirm: ["b"] });
    expect(registerSummary([present("a"), tappedAbsent("b")])).toMatchObject({ state: "open", toConfirm: ["b"] });
  });

  it("is closed when everyone is present or every absence was confirmed", () => {
    expect(registerSummary([present("a"), present("b")])).toMatchObject({ state: "closed", toConfirm: [] });
    expect(registerSummary([present("a"), confirmedAbsent("b")])).toMatchObject({ state: "closed", toConfirm: [] });
  });

  it("has nothing to close without students", () => {
    expect(registerSummary([])).toMatchObject({ state: "empty", toConfirm: [], askIfHeld: false });
  });

  it("asks if the class was held only when more than half of 6 or more would be absent", () => {
    const batch = (size: number, absent: number) => Array.from({ length: size }, (_, i) => (i < absent ? none(`s${i}`) : present(`s${i}`)));
    expect(registerSummary(batch(6, 3)).askIfHeld).toBe(false);
    expect(registerSummary(batch(6, 4)).askIfHeld).toBe(true);
    expect(registerSummary(batch(7, 4)).askIfHeld).toBe(true);
    expect(registerSummary(batch(5, 5)).askIfHeld).toBe(false);
    expect(registerSummary([confirmedAbsent("a"), confirmedAbsent("b"), confirmedAbsent("c"), none("d"), present("e"), present("f")]).askIfHeld).toBe(true);
  });
});
