import type { Paise } from "./money";
import { normalizeIndianPhone } from "./phone";
import { isShortenedNumber, parseSheet, parseSheetAmount, parseSheetDate, type SheetRow } from "./sheet";
import type { DateKey } from "./time";

/** One import: what a small school needs, and little enough to check by eye. */
export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_BYTES = 2_000_000;

/** Everything ClassNest reads from a student sheet. Any other column is left out before the sheet leaves the browser. */
export const IMPORT_FIELDS = [
  "name", "phone", "grade", "batch", "section", "admissionNo", "father", "mother", "guardian",
  "joined", "joinedDay", "joinedMonth", "joinedYear", "pending", "total", "discount", "paid",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_FIELD_LABEL: Record<ImportField, string> = {
  name: "Student name",
  phone: "Parent's mobile",
  grade: "Class",
  batch: "Batch or course",
  section: "Section",
  admissionNo: "Admission number",
  father: "Father's name",
  mother: "Mother's name",
  guardian: "Parent or guardian name",
  joined: "Joining date",
  joinedDay: "Joining day",
  joinedMonth: "Joining month",
  joinedYear: "Joining year",
  pending: "Pending dues",
  total: "Total fee",
  discount: "Discount",
  paid: "Paid so far",
};

/** Header texts per field, the best one first. Compared without case, spaces and signs. */
const ALIASES: Record<ImportField, string[]> = {
  name: ["studentname", "studentsname", "candidatename", "nameofstudent", "nameofthestudent", "pupilname", "childname", "student", "fullname", "name"],
  phone: ["parentmobile", "parentmobileno", "parentsmobile", "parentphone", "fathermobile", "fathermobileno", "fathersmobile", "guardianmobile", "guardianphone", "whatsappno", "whatsappnumber", "whatsapp", "mobileno", "mobilenumber", "mobile", "phonenumber", "phoneno", "phone", "smsno", "smsnumber", "contactno", "contactnumber", "contact"],
  grade: ["class", "classname", "classid", "standard", "std", "grade"],
  batch: ["batch", "batchname", "course", "coursename"],
  section: ["section", "sec", "division", "div"],
  admissionNo: ["admissionno", "admissionnumber", "admno", "admnno", "regno", "registrationno", "enrolmentno", "enrollmentno", "rollno", "rollnumber"],
  father: ["fathersname", "fathername", "father"],
  mother: ["mothersname", "mothername", "mother"],
  guardian: ["guardianname", "guardiansname", "guardian", "parentname", "parentsname", "parent"],
  joined: ["admissiondate", "dateofadmission", "dateofjoining", "joiningdate", "joiningon", "doa", "doj"],
  joinedDay: ["admissionday", "joiningday"],
  joinedMonth: ["admissionmonth", "joiningmonth"],
  joinedYear: ["admissionyear", "joiningyear"],
  pending: ["pending", "pendingdues", "pendingfee", "pendingfees", "pendingamount", "balance", "balancefee", "balancefees", "balanceamount", "dues", "due", "duefee", "dueamount", "outstanding"],
  total: ["totalfee", "totalfees", "coursefee", "annualfee", "feeamount", "fees", "fee"],
  discount: ["discount", "concession"],
  paid: ["paid", "paidsofar", "paidfee", "paidfees", "feepaid", "feespaid", "paidamount", "amountpaid"],
};

const PRIVATE = /aadh?aa?r|\buid\b|religion|caste|category|minority|disab|handicap|address|e-?mail|birth|\bd\.?o\.?b\b|apaar/i;

/** Columns that are never imported, whatever the person picks. A name or phone "as per Aadhaar" is still a name or phone. */
export function isPrivateColumn(header: string): boolean {
  return PRIVATE.test(header) && !/\bname\b|\bmobile\b|\bphone\b/i.test(header);
}

const headerKey = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Guess the field of each column from its header. Every field is used once; null means "not imported". */
export function guessColumns(headers: string[]): (ImportField | null)[] {
  const keys = headers.map((h) => (isPrivateColumn(h) ? [] : [headerKey(h), headerKey(h.replace(/\(.*?\)/g, ""))]));
  const guess: (ImportField | null)[] = headers.map(() => null);
  for (const field of IMPORT_FIELDS) {
    for (const alias of ALIASES[field]) {
      const at = keys.findIndex((k, i) => guess[i] === null && k.includes(alias));
      if (at < 0) continue;
      guess[at] = field;
      break;
    }
  }
  return guess;
}

export interface StudentSheet {
  headers: string[];
  columns: (ImportField | null)[];
  rows: SheetRow[];
}

const HEADER_SEARCH_ROWS = 10;

/** Read the pasted text: find the header row (a title may stand above it) and guess the columns. */
export function readStudentSheet(text: string): StudentSheet {
  const all = parseSheet(text);
  const known = (r: SheetRow) => guessColumns(r.cells).filter(Boolean).length;
  const best = all.slice(0, HEADER_SEARCH_ROWS).reduce((top, r, i) => (known(r) > top.score ? { at: i, score: known(r) } : top), { at: -1, score: 0 });
  const rows = all.slice(best.at + 1);
  const width = Math.max(0, ...rows.map((r) => r.cells.length), best.at < 0 ? 0 : all[best.at].cells.length);
  const headers = Array.from({ length: width }, (_, i) => (best.at < 0 ? "" : (all[best.at].cells[i] ?? "")) || `Column ${i + 1}`);
  return { headers, columns: guessColumns(headers), rows };
}

export interface ImportColumn {
  header: string;
  field: ImportField;
}

export interface ImportRequest {
  columns: ImportColumn[];
  rows: SheetRow[];
  /** Batch chosen by the person for a class or batch text of the sheet. Keys are made with `matchKey`. */
  batchFor: Record<string, string>;
  /** Batch for rows whose class matches nothing. */
  defaultBatchId: string | null;
}

/** Keep only the columns with a field. This is all that is sent to the server. */
export function onlyMapped(sheet: StudentSheet, columns: (ImportField | null)[]): Pick<ImportRequest, "columns" | "rows"> {
  const used = sheet.headers.flatMap((header, at) => {
    const field = columns[at];
    return field && !isPrivateColumn(header) ? [{ header, field, at }] : [];
  });
  return {
    columns: used.map(({ header, field }) => ({ header, field })),
    rows: sheet.rows.map((r) => ({ row: r.row, cells: used.map((c) => r.cells[c.at] ?? "") })),
  };
}

/** Same text when case and extra spaces are ignored. */
export const matchKey = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

interface SheetStudent {
  name: string;
  phone: string;
  grade: string;
  batch: string;
  section: string | null;
  admissionNo: string | null;
  guardianName: string;
  relation: string;
  joinedOn: DateKey | null;
  openingDues: Paise;
}

const MAX_NAME = 80;
const MAX_CLASS = 40;
const MAX_SECTION = 20;
const MAX_ADMISSION_NO = 30;

type Cells = Partial<Record<ImportField, string>>;

function readPhone(text: string | undefined, reasons: string[]): string {
  if (!text) reasons.push("Parent's mobile number is missing");
  else if (isShortenedNumber(text)) reasons.push("Excel changed this number. Format the column as text and paste again.");
  else {
    const phone = normalizeIndianPhone(text.replace(/\.0$/, ""));
    if (phone) return phone;
    reasons.push("Mobile number must have 10 digits and start with 6, 7, 8 or 9");
  }
  return "";
}

function readJoined(c: Cells, today: DateKey, reasons: string[]): DateKey | null {
  const text = c.joined || [c.joinedDay, c.joinedMonth, c.joinedYear].filter(Boolean).join("-");
  if (!text) return null;
  const date = parseSheetDate(text);
  if (!date) reasons.push("Joining date is not clear. Write it like 5/1/2027, day first");
  else if (date > today) reasons.push("Joining date is in the future");
  return date;
}

/** "Pending" when the sheet has it, else total minus discount and paid. */
function readOpeningDues(c: Cells, reasons: string[]): Paise {
  const amount = (field: "pending" | "total" | "discount" | "paid") => {
    const paise = parseSheetAmount(c[field] ?? "");
    if (paise === null) reasons.push(`${IMPORT_FIELD_LABEL[field]} is not an amount`);
    return paise ?? 0;
  };
  if (c.pending) return amount("pending");
  if (c.total === undefined) return 0;
  const before = reasons.length;
  const [total, discount, paid] = [amount("total"), amount("discount"), amount("paid")];
  if (reasons.length > before) return 0;
  if (paid > 0 && !c.total) reasons.push("Paid is filled but the total fee is empty");
  else if (total - discount - paid < 0) reasons.push("Paid is more than the total fee");
  // An empty balance means that nothing is due, unless the sheet has a paid column too. Then the two amounts decide.
  else if (c.pending !== undefined && !c.paid && total > discount) {
    if (c.paid !== undefined) reasons.push("Paid and pending are both empty. Write 0 in one of them");
    return 0;
  }
  return Math.max(0, total - discount - paid);
}

function checkRow(c: Cells, today: DateKey): { student: SheetStudent; reasons: string[] } {
  const reasons: string[] = [];
  const name = c.name ?? "";
  if (!name) reasons.push("Student name is missing");
  else if (!/\p{L}/u.test(name)) reasons.push("Student name has no letters");
  else if (name.length < 2 || name.length > MAX_NAME) reasons.push(`Student name must be 2 to ${MAX_NAME} letters`);
  const phone = readPhone(c.phone, reasons);
  const parent = [["Father", c.father], ["Mother", c.mother], ["Parent", c.guardian]].find(([, n]) => n);
  if (parent && parent[1]!.length > MAX_NAME) reasons.push(`Parent's name is longer than ${MAX_NAME} letters`);
  for (const [text, max, what] of [[c.grade, MAX_CLASS, "Class"], [c.batch, MAX_NAME, "Batch"], [c.section, MAX_SECTION, "Section"], [c.admissionNo, MAX_ADMISSION_NO, "Admission number"]] as const) {
    if (text && text.length > max) reasons.push(`${what} is longer than ${max} letters`);
  }
  const joinedOn = readJoined(c, today, reasons);
  const openingDues = readOpeningDues(c, reasons);
  const student: SheetStudent = {
    name,
    phone,
    grade: c.grade ?? "",
    batch: c.batch ?? "",
    section: c.section || null,
    admissionNo: c.admissionNo || null,
    guardianName: parent?.[1] ?? `Parent of ${name}`.slice(0, MAX_NAME),
    relation: parent?.[0] ?? "Parent",
    joinedOn,
    openingDues,
  };
  return { student, reasons };
}

export interface ImportBatch {
  id: string;
  name: string;
  courseName: string;
  enrolled: number;
  capacity: number;
}

export type ReadyRow = Omit<SheetStudent, "batch"> & { row: number; batchId: string };

export interface ImportPlan {
  ready: ReadyRow[];
  problems: { row: number; name: string; reasons: string[] }[];
  alreadyHere: { row: number; name: string; note: string }[];
  /** Each class or batch text of the sheet with the batch it goes to. Null: no match, so the default batch is used. */
  classes: { text: string; batchId: string | null; count: number }[];
  fullBatches: { name: string; students: number; capacity: number }[];
  openingTotal: Paise;
}

/** "10", "Class 10", "10th" -> "10". Null when the text says more than a class number. */
const classNumber = (text: string) => /^(?:class|std|standard|grade)?[\s.-]*(\d{1,2})(?:st|nd|rd|th)?$/i.exec(text.trim())?.[1] ?? null;
const startsWithClass = (name: string, number: string) => new RegExp(`^(?:class|std|standard|grade)?[\\s.-]*${number}(?:st|nd|rd|th)?\\b`, "i").test(name.trim());

/**
 * The batch for a text of the sheet: the person's choice, a batch with that name, or the only batch of that
 * course or class number. With two possible batches the person has to choose.
 */
function findBatch(text: string, batches: ImportBatch[], chosen: Record<string, string>): string | null {
  if (!text) return null;
  const key = matchKey(text);
  const picked = Object.hasOwn(chosen, key) ? batches.find((b) => b.id === chosen[key]) : undefined;
  const named = batches.find((b) => matchKey(b.name) === key);
  if (picked ?? named) return (picked ?? named)!.id;
  const number = classNumber(text);
  const possible = batches.filter((b) => matchKey(b.courseName) === key || (number !== null && [b.name, b.courseName].some((n) => startsWithClass(n, number))));
  return possible.length === 1 ? possible[0].id : null;
}

interface Known {
  name: string;
  phone: string;
  admissionNo: string | null;
  row?: number;
}

/** Students of the institute and of the sheet so far, to find rows that are already here. */
function knownStudents(existing: Known[]) {
  const byPerson = new Map<string, Known>();
  const byNumber = new Map<string, Known>();
  const add = (k: Known) => {
    byPerson.set(`${k.phone} ${matchKey(k.name)}`, k);
    if (k.admissionNo) byNumber.set(matchKey(k.admissionNo), k);
  };
  existing.forEach(add);
  return {
    add,
    samePerson: (s: SheetStudent) => byPerson.get(`${s.phone} ${matchKey(s.name)}`),
    sameNumber: (s: SheetStudent) => (s.admissionNo ? byNumber.get(matchKey(s.admissionNo)) : undefined),
  };
}

/**
 * Decide what happens to each row. The preview and the import both use this, so the person gets what the
 * screen showed. A row with the admission number of another child is a problem, not a duplicate: many sheets
 * hold roll numbers, which start again in every class.
 */
export function planStudentImport(p: { request: ImportRequest; batches: ImportBatch[]; existing: Known[]; today: DateKey }): ImportPlan {
  const { request, batches, today } = p;
  const known = knownStudents(p.existing);
  const plan: ImportPlan = { ready: [], problems: [], alreadyHere: [], classes: [], fullBatches: [], openingTotal: 0 };
  const classes = new Map<string, ImportPlan["classes"][number]>();
  for (const { row, cells } of request.rows) {
    const values: Cells = Object.fromEntries(request.columns.map((c, i) => [c.field, cells[i] ?? ""]));
    const { student, reasons } = checkRow(values, today);
    const text = student.batch || student.grade;
    const found = findBatch(student.batch, batches, request.batchFor) ?? findBatch(student.grade, batches, request.batchFor);
    if (text) {
      const seen = classes.get(matchKey(text));
      if (seen) seen.count++;
      else classes.set(matchKey(text), { text, batchId: found, count: 1 });
    }
    const batch = batches.find((b) => b.id === (found ?? request.defaultBatchId));
    if (!batch) reasons.push(text ? `No batch is chosen for "${text}"` : "Class or batch is missing");
    const twin = reasons.length ? undefined : known.samePerson(student);
    const holder = reasons.length || twin ? undefined : known.sameNumber(student);
    const where = (k: Known) => (k.row ? ` (row ${k.row})` : "");
    if (twin) {
      plan.alreadyHere.push({ row, name: student.name, note: twin.row ? `Same as row ${twin.row}` : `Already here as ${twin.name}` });
      continue;
    }
    if (holder) {
      const isSamePhone = holder.phone === student.phone;
      reasons.push(`Admission number ${student.admissionNo} already belongs to ${holder.name}${where(holder)}${isSamePhone ? ", with the same mobile number. Same child: leave this row out. Brother or sister: clear the number" : ""}`);
    }
    if (reasons.length || !batch) {
      plan.problems.push({ row, name: student.name, reasons });
      continue;
    }
    const { batch: batchText, ...rest } = student;
    plan.ready.push({ ...rest, row, batchId: batch.id, grade: rest.grade || batchText || batch.name });
    plan.openingTotal += student.openingDues;
    known.add({ ...student, row });
  }
  plan.classes = [...classes.values()];
  plan.fullBatches = batches.flatMap((b) => {
    const added = plan.ready.filter((r) => r.batchId === b.id).length;
    return added > 0 && b.enrolled + added > b.capacity ? [{ name: b.name, students: b.enrolled + added, capacity: b.capacity }] : [];
  });
  return plan;
}

/** Rows that were not imported, as a sheet to correct and paste again. The reason is the last column. */
export function problemSheet(sheet: Pick<ImportRequest, "columns" | "rows">, problems: ImportPlan["problems"]): string[][] {
  const reasons = new Map(problems.map((p) => [p.row, p.reasons.join(". ")]));
  return [[...sheet.columns.map((c) => c.header), "Reason"], ...sheet.rows.filter((r) => reasons.has(r.row)).map((r) => [...r.cells, reasons.get(r.row)!])];
}
