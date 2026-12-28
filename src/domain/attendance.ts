export type AttendanceStatus = "present" | "absent";
/**
 * How a mark was made. "auto" is an absence that a person confirmed by closing the register
 * (before the register had a close button, a timer wrote it).
 */
export type AttendanceSource = "qr_self" | "qr_card" | "staff" | "auto";

/** One active student on the register of one batch and day. */
export interface RegisterEntry {
  id: string;
  mark: { status: AttendanceStatus; source: AttendanceSource } | null;
}

export interface RegisterSummary {
  /** "empty": no active student, so there is nothing to close. */
  state: "empty" | "open" | "closed";
  /** Students whose absence still needs a person's confirmation. */
  toConfirm: string[];
  /** True when so many would be absent that the class may not have been held. */
  askIfHeld: boolean;
}

/** From this batch size, ask "Was the class held?" when more than half would be absent. */
export const HELD_CHECK_MIN_STUDENTS = 6;

/**
 * State of a register, read from the marks alone (there is no stored "closed" flag). It is closed when
 * every active student has a mark and every absence was confirmed by closing it. An absence tapped by
 * hand keeps the register open until someone confirms the list.
 */
export function registerSummary(entries: RegisterEntry[]): RegisterSummary {
  const toConfirm = entries.filter((e) => !e.mark || (e.mark.status === "absent" && e.mark.source !== "auto")).map((e) => e.id);
  const notPresent = entries.filter((e) => e.mark?.status !== "present").length;
  return {
    state: entries.length === 0 ? "empty" : toConfirm.length > 0 ? "open" : "closed",
    toConfirm,
    askIfHeld: entries.length >= HELD_CHECK_MIN_STUDENTS && notPresent * 2 > entries.length,
  };
}

/** Percentage of present marks, rounded to a whole number. Null when there is nothing to measure. */
export function attendancePercent(marks: { status: AttendanceStatus }[]): number | null {
  if (marks.length === 0) return null;
  const present = marks.filter((m) => m.status === "present").length;
  return Math.round((present * 100) / marks.length);
}

/** Students absent `threshold` or more times in the given marks. */
export function chronicAbsentees(marks: { studentId: string; status: AttendanceStatus }[], threshold = 3): { studentId: string; absences: number }[] {
  const counts = new Map<string, number>();
  for (const m of marks) if (m.status === "absent") counts.set(m.studentId, (counts.get(m.studentId) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([, n]) => n >= threshold)
    .map(([studentId, absences]) => ({ studentId, absences }))
    .sort((a, b) => b.absences - a.absences);
}

/** Absence-only is the default: one alert per absence. "all" adds an arrival alert (paid add-on). */
export type AlertMode = "absence_only" | "all";
export function shouldAlert(mode: AlertMode, status: AttendanceStatus): boolean {
  return status === "absent" || mode === "all";
}
