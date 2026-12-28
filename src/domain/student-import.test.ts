import { describe, expect, it } from "vitest";
import { guessColumns, isPrivateColumn, onlyMapped, planStudentImport, readStudentSheet, type ImportBatch, type ImportRequest } from "./student-import";

const TODAY = "2026-11-25";
const BATCHES: ImportBatch[] = [
  { id: "b10a", name: "10 Science A", courseName: "Class 10 Science", enrolled: 28, capacity: 30 },
  { id: "b10b", name: "10 Science B", courseName: "Class 10 Science", enrolled: 0, capacity: 30 },
  { id: "b8", name: "8 Maths", courseName: "Class 8 Maths", enrolled: 0, capacity: 1 },
];

/** Read a sheet with the guessed columns, as the screen does before the person changes anything. */
function request(text: string, options: Partial<ImportRequest> = {}): ImportRequest {
  const sheet = readStudentSheet(text);
  return { ...onlyMapped(sheet, sheet.columns), batchFor: {}, defaultBatchId: "b10b", ...options };
}
const plan = (text: string, options: Partial<ImportRequest> = {}, existing: Parameters<typeof planStudentImport>[0]["existing"] = []) =>
  planStudentImport({ request: request(text, options), batches: BATCHES, existing, today: TODAY });

describe("matching the columns", () => {
  it("knows the headers of common school sheets", () => {
    expect(guessColumns(["S.No", "Candidate Name", "Father's Name", "Mobile No (10 digit)", "Std", "Sec", "Adm No", "DOA", "Total Fee", "Paid", "Balance"])).toEqual([
      null, "name", "father", "phone", "grade", "section", "admissionNo", "joined", "total", "paid", "pending",
    ]);
  });

  it("uses each field once and prefers the admission number to the roll number", () => {
    expect(guessColumns(["Roll No", "Name", "Student Name", "Admission No"])).toEqual([null, null, "name", "admissionNo"]);
  });

  it("does not take a student's own phone or a date of birth for something else", () => {
    expect(guessColumns(["Student Mobile", "Date of Birth", "Day", "Month", "Year"])).toEqual([null, null, null, null, null]);
  });

  it("finds the header row under a title and names columns when there is no header", () => {
    const titled = readStudentSheet("Bright Coaching, students 2026\t\t\nStudent Name\tMobile No\tClass\nAarav\t9826011111\t10");
    expect(titled.headers).toEqual(["Student Name", "Mobile No", "Class"]);
    expect(titled.rows).toEqual([{ row: 3, cells: ["Aarav", "9826011111", "10"] }]);
    const bare = readStudentSheet("Aarav\t9826011111\t10");
    expect(bare.headers).toEqual(["Column 1", "Column 2", "Column 3"]);
    expect(bare.rows).toHaveLength(1);
  });
});

describe("private columns", () => {
  it("are never offered for import", () => {
    for (const h of ["Aadhaar No", "Aadhar", "Religion", "Caste Category", "Minority Status", "Disability", "Address", "Email ID", "DOB", "Date of Birth"]) expect(isPrivateColumn(h), h).toBe(true);
    for (const h of ["Student Name (as per Aadhaar)", "Mobile No", "Class"]) expect(isPrivateColumn(h), h).toBe(false);
  });

  it("are left out before anything is sent to the server", () => {
    const sheet = readStudentSheet("Student Name\tMobile No\tClass\tAadhaar No\tHobby\nAarav\t9826011111\t10\t1234 5678 9012\tChess");
    const sent = onlyMapped(sheet, sheet.columns);
    expect(JSON.stringify(sent)).not.toMatch(/1234 5678|Aadhaar|Chess/);
    expect(sent.columns).toEqual([{ header: "Student Name", field: "name" }, { header: "Mobile No", field: "phone" }, { header: "Class", field: "grade" }]);
    // Also when somebody maps the column by hand.
    expect(JSON.stringify(onlyMapped(sheet, ["name", "phone", "grade", "admissionNo", null]))).not.toMatch(/1234 5678/);
  });
});

describe("checking the rows", () => {
  const HEAD = "Student Name\tMobile No\tClass\tFather's Name\tAdm No\tDate of Joining\tTotal Fee\tPaid\tPending";

  it("reads a good row", () => {
    const p = plan(`${HEAD}\nAarav  Sharma\t+91 98260-11111\tClass 10\tSunil Sharma\tA-12\t5/4/2026\t₹12,000\t5,000\t`);
    expect(p.problems).toEqual([]);
    expect(p.ready).toEqual([
      { row: 2, name: "Aarav Sharma", phone: "+919826011111", grade: "Class 10", batchId: "b10b", section: null, admissionNo: "A-12", guardianName: "Sunil Sharma", relation: "Father", joinedOn: "2026-04-05", openingDues: 700_000 },
    ]);
    expect(p.openingTotal).toBe(700_000);
  });

  it("uses the pending column when it is there, also when it says zero", () => {
    const p = plan(`${HEAD}\nA One\t9826011111\t10\t\t\t\t12000\t5000\t6500\nB Two\t9826011112\t10\t\t\t\t12000\t5000\t0`);
    expect(p.ready.map((r) => r.openingDues)).toEqual([650_000, 0]);
  });

  it("reads an empty balance as nothing due, works it out when the sheet says what was paid, and asks when it cannot know", () => {
    const noPaid = plan("Student Name\tMobile\tClass\tTotal Fee\tBalance\nA One\t9826011111\t10\t12000\t\nB Two\t9826011112\t10\t12000\t3000");
    expect(noPaid.ready.map((r) => r.openingDues)).toEqual([0, 300_000]);
    const both = plan(`${HEAD}\nA One\t9826011111\t10\t\t\t\t12000\t5000\t\nB Two\t9826011112\t10\t\t\t\t12000\t\t`);
    expect(both.ready.map((r) => r.openingDues)).toEqual([700_000]);
    expect(both.problems.map((r) => r.reasons)).toEqual([["Paid and pending are both empty. Write 0 in one of them"]]);
  });

  it("takes the discount off the total fee", () => {
    const p = plan("Student Name\tMobile\tClass\tTotal Fee\tDiscount\tPaid\nA One\t9826011111\t10\t12000\t2000\t5000");
    expect(p.ready[0].openingDues).toBe(500_000);
  });

  it("names the parent after the student when the sheet has no parent name", () => {
    const p = plan("Student Name\tMobile\tClass\nAarav\t9826011111\t10");
    expect(p.ready[0]).toMatchObject({ guardianName: "Parent of Aarav", relation: "Parent", openingDues: 0 });
  });

  it("joins a joining date in three columns", () => {
    const p = plan("Student Name\tMobile\tClass\tAdmission Day\tAdmission Month\tAdmission Year\nAarav\t9826011111\t10\t5\tApr\t2026\nMyra\t9826011112\t10\t7\t4\t26");
    expect(p.ready.map((r) => r.joinedOn)).toEqual(["2026-04-05", "2026-04-07"]);
  });

  it("gives back each bad row with every reason", () => {
    const p = plan(
      [
        HEAD,
        "Aarav\t9.87654E+09\t10",
        "\t98260\t10",
        "Myra\t\t10",
        "Zoya\t9826011113\t10\t\t\t5/1/2027",
        "Kabir\t9826011114\t10\t\t\tsoon",
        "Diya\t9826011115\t10\t\t\t\t1000\t2000",
        "Om\t9826011116\t10\t\t\t\tabc",
        "Ira\t9826011117\t10\t\t\t\t\t500",
        "12345\t9826011118\t10",
      ].join("\n"),
    );
    expect(p.ready).toEqual([]);
    expect(p.problems.map((r) => [r.row, r.reasons])).toEqual([
      [2, ["Excel changed this number. Format the column as text and paste again."]],
      [3, ["Student name is missing", "Mobile number must have 10 digits and start with 6, 7, 8 or 9"]],
      [4, ["Parent's mobile number is missing"]],
      [5, ["Joining date is in the future"]],
      [6, ["Joining date is not clear. Write it like 5/1/2027, day first"]],
      [7, ["Paid is more than the total fee"]],
      [8, ["Total fee is not an amount"]],
      [9, ["Paid is filled but the total fee is empty"]],
      [10, ["Student name has no letters"]],
    ]);
  });
});

describe("choosing the batch", () => {
  const SHEET = "Student Name\tMobile\tBatch\nAarav\t9826011111\t10 science  a\nMyra\t9826011112\tClass 8 Maths\nOm\t9826011113\tClass 10 Science\nZara\t9826011114\tVocal";

  it("matches a batch by name, then a course with one batch, then the default", () => {
    const p = plan(SHEET);
    expect(p.ready.map((r) => r.batchId)).toEqual(["b10a", "b8", "b10b", "b10b"]);
    expect(p.classes).toEqual([
      { text: "10 science a", batchId: "b10a", count: 1 },
      { text: "Class 8 Maths", batchId: "b8", count: 1 },
      { text: "Class 10 Science", batchId: null, count: 1 },
      { text: "Vocal", batchId: null, count: 1 },
    ]);
  });

  it("finds the only batch of a class number, and asks when there are two", () => {
    const p = plan("Student Name\tMobile\tClass\nA One\t9826011111\tClass 8\nB Two\t9826011112\t8th\nC Three\t9826011113\t10\nD Four\t9826011114\t1");
    expect(p.classes.map((c) => c.batchId)).toEqual(["b8", "b8", null, null]);
  });

  it("follows the person's choice and gives back rows without a batch", () => {
    const p = plan(SHEET, { defaultBatchId: null, batchFor: { vocal: "b10a" } });
    expect(p.ready.map((r) => r.name)).toEqual(["Aarav", "Myra", "Zara"]);
    expect(p.problems.map((r) => r.reasons)).toEqual([['No batch is chosen for "Class 10 Science"']]);
  });

  it("needs a class or batch in the row, or one batch for all", () => {
    const text = "Student Name\tMobile\nAarav\t9826011111";
    expect(plan(text, { defaultBatchId: null }).problems[0].reasons).toEqual(["Class or batch is missing"]);
    expect(plan(text).ready[0]).toMatchObject({ batchId: "b10b", grade: "10 Science B" });
  });

  it("warns about a full batch but does not stop", () => {
    const p = plan("Student Name\tMobile\tBatch\nA One\t9826011111\t8 Maths\nB Two\t9826011112\t8 Maths");
    expect(p.ready).toHaveLength(2);
    expect(p.fullBatches).toEqual([{ name: "8 Maths", students: 2, capacity: 1 }]);
  });
});

describe("students who are already here", () => {
  const existing = [{ name: "Aarav Sharma", phone: "+919826011111", admissionNo: "A-1" }];

  it("skips the same phone and name, whatever the case and spaces", () => {
    const p = plan("Student Name\tMobile\tClass\tAdm No\nAARAV   sharma\t09826011111\t10\ta-1", {}, existing);
    expect(p.ready).toEqual([]);
    expect(p.alreadyHere.map((r) => r.row)).toEqual([2]);
  });

  it("gives back a child with the same phone and number but another name: it may be a brother or sister", () => {
    const p = plan("Student Name\tMobile\tClass\tRoll No\nAarav\t9826011112\t10\t5\nAnaya\t9826011112\t8\t5");
    expect(p.ready.map((r) => r.name)).toEqual(["Aarav"]);
    expect(p.alreadyHere).toEqual([]);
    expect(p.problems.map((r) => r.reasons)).toEqual([["Admission number 5 already belongs to Aarav (row 2), with the same mobile number. Same child: leave this row out. Brother or sister: clear the number"]]);
  });

  it("treats the same phone with another name as a sibling", () => {
    expect(plan("Student Name\tMobile\tClass\nMyra Sharma\t9826011111\t8", {}, existing).ready).toHaveLength(1);
  });

  it("finds a row that is in the sheet twice", () => {
    const p = plan("Student Name\tMobile\tClass\nMyra\t9826011112\t8\nMyra\t9826011112\t8");
    expect(p.ready).toHaveLength(1);
    expect(p.alreadyHere).toEqual([{ row: 3, name: "Myra", note: "Same as row 2" }]);
  });

  it("does not drop another child who shares a number, for example a roll number of another class", () => {
    const p = plan("Student Name\tMobile\tClass\tRoll No\nMyra\t9826011112\t8\tA-1\nOm\t9826011113\t8\t7\nZara\t9826011114\t9\t7", {}, existing);
    expect(p.ready.map((r) => r.name)).toEqual(["Om"]);
    expect(p.problems.map((r) => r.reasons)).toEqual([["Admission number A-1 already belongs to Aarav Sharma"], ["Admission number 7 already belongs to Om (row 3)"]]);
  });
});
