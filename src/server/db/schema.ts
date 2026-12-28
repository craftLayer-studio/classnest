import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { LANGUAGES } from "../../domain/messages";
import { TAX_MODES } from "../../domain/receipts";
import { MESSAGE_STATUSES } from "../../domain/send-list";

/**
 * Every business table carries org_id and every query filters by it (multi-tenant).
 * Money columns are integer paise. Timestamps are UTC timestamptz; calendar dates are IST "YYYY-MM-DD" text.
 */
const id = () => text("id").primaryKey();
const orgId = () => text("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" });
const createdAt = () => timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow();

export const orgs = pgTable("orgs", {
  id: id(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  isDemo: boolean("is_demo").notNull().default(false),
  gstin: text("gstin"),
  /** Null: never chosen. Then the GSTIN decides (`taxModeOf`). */
  taxMode: text("tax_mode", { enum: TAX_MODES }),
  /** Printed on receipts. */
  address: text("address"),
  upiVpa: text("upi_vpa").notNull(),
  upiPayee: text("upi_payee").notNull(),
  receiptPrefix: text("receipt_prefix").notNull(),
  receiptSeq: integer("receipt_seq").notNull().default(0),
  entranceToken: text("entrance_token").notNull().unique(),
  posterToken: text("poster_token").notNull().unique(),
  alertMode: text("alert_mode", { enum: ["absence_only", "all"] }).notNull().default("absence_only"),
  graceDays: integer("grace_days").notNull().default(5),
  lateFeePaise: integer("late_fee_paise").notNull().default(0),
  /** Number parents call, printed in messages. */
  phone: text("phone"),
  /** Language of prepared messages, unless a guardian has an own choice. */
  language: text("language", { enum: LANGUAGES }).notNull().default("en"),
  createdAt: createdAt(),
});

export const users = pgTable(
  "users",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    role: text("role", { enum: ["owner", "staff", "teacher"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_phone_uq").on(t.phone)],
);

export const otpCodes = pgTable("otp_codes", {
  id: id(),
  phone: text("phone").notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  usedAt: timestamp("used_at", { withTimezone: true, mode: "date" }),
  createdAt: createdAt(),
});

export const courses = pgTable("courses", {
  id: id(),
  orgId: orgId(),
  name: text("name").notNull(),
  feePaise: integer("fee_paise").notNull(),
  instalments: integer("instalments").notNull().default(1),
  months: integer("months").notNull().default(12),
  createdAt: createdAt(),
});

export const batches = pgTable(
  "batches",
  {
    id: id(),
    orgId: orgId(),
    courseId: text("course_id").notNull().references(() => courses.id),
    name: text("name").notNull(),
    teacherId: text("teacher_id").references(() => users.id),
    room: text("room").notNull().default(""),
    days: text("days").notNull(), // "1,3,5"
    startMin: integer("start_min").notNull(),
    endMin: integer("end_min").notNull(),
    capacity: integer("capacity").notNull().default(30),
    createdAt: createdAt(),
  },
  (t) => [index("batches_org_idx").on(t.orgId)],
);

/** Parent or guardian: the WhatsApp contact and consenting party for a minor. Keyed by phone per org. */
export const guardians = pgTable(
  "guardians",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    relation: text("relation").notNull().default("Parent"),
    /** Null: the language of the institute. */
    language: text("language", { enum: LANGUAGES }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("guardians_org_phone_uq").on(t.orgId, t.phone)],
);

/** One student sheet that was imported. The sheet itself is never stored. */
export const imports = pgTable(
  "imports",
  {
    id: id(),
    orgId: orgId(),
    fileName: text("file_name").notNull(),
    rowCount: integer("row_count").notNull(),
    createdCount: integer("created_count").notNull(),
    skippedCount: integer("skipped_count").notNull(),
    status: text("status", { enum: ["done", "undone"] }).notNull().default("done"),
    createdBy: text("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("imports_org_idx").on(t.orgId, t.createdAt)],
);

/** Minimal student record. No date of birth, photo, address or student phone: students are treated as minors. */
export const students = pgTable(
  "students",
  {
    id: id(),
    orgId: orgId(),
    guardianId: text("guardian_id").notNull().references(() => guardians.id),
    name: text("name").notNull(),
    grade: text("grade").notNull(),
    isMinor: boolean("is_minor").notNull().default(true),
    status: text("status", { enum: ["pending_consent", "active", "left"] }).notNull().default("pending_consent"),
    /** Code printed on the ID card QR; used by kiosk scans and self check-in. */
    cardToken: text("card_token").notNull().unique(),
    /** Link sent to the guardian for the report card and fee page. */
    parentToken: text("parent_token").notNull().unique(),
    admissionNo: text("admission_no"),
    section: text("section"),
    joinedOn: text("joined_on"),
    importId: text("import_id").references(() => imports.id),
    createdAt: createdAt(),
  },
  (t) => [index("students_org_idx").on(t.orgId), index("students_import_idx").on(t.importId), uniqueIndex("students_admission_no_uq").on(t.orgId, t.admissionNo)],
);

export const enrolments = pgTable(
  "enrolments",
  {
    id: id(),
    orgId: orgId(),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    batchId: text("batch_id").notNull().references(() => batches.id),
    startDate: text("start_date").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("enrolments_student_batch_uq").on(t.studentId, t.batchId)],
);

/** Append-only consent ledger. Current state per purpose is the latest row. */
export const consentRecords = pgTable(
  "consent_records",
  {
    id: id(),
    orgId: orgId(),
    guardianId: text("guardian_id").references(() => guardians.id),
    enquiryId: text("enquiry_id"),
    studentId: text("student_id"),
    purpose: text("purpose", { enum: ["child_data", "service_updates", "marketing"] }).notNull(),
    granted: boolean("granted").notNull(),
    noticeVersion: text("notice_version").notNull(),
    channel: text("channel", { enum: ["guardian_link", "poster_form", "staff_desk"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("consent_guardian_idx").on(t.orgId, t.guardianId)],
);

/** One-time consent links sent to a guardian's WhatsApp (possession of the phone is the verification). */
export const consentRequests = pgTable("consent_requests", {
  id: id(),
  orgId: orgId(),
  guardianId: text("guardian_id").notNull().references(() => guardians.id),
  studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  createdAt: createdAt(),
});

export const attendance = pgTable(
  "attendance",
  {
    id: id(),
    orgId: orgId(),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    batchId: text("batch_id").notNull().references(() => batches.id),
    date: text("date").notNull(),
    status: text("status", { enum: ["present", "absent"] }).notNull(),
    source: text("source", { enum: ["qr_self", "qr_card", "staff", "auto"] }).notNull(),
    alertSent: boolean("alert_sent").notNull().default(false),
    markedAt: timestamp("marked_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("attendance_uq").on(t.orgId, t.studentId, t.batchId, t.date), index("attendance_org_date_idx").on(t.orgId, t.date)],
);

export const instalments = pgTable(
  "instalments",
  {
    id: id(),
    orgId: orgId(),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    courseId: text("course_id").notNull().references(() => courses.id),
    seq: integer("seq").notNull(),
    dueDate: text("due_date").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    paidPaise: integer("paid_paise").notNull().default(0),
    lateFeePaise: integer("late_fee_paise").notNull().default(0),
    remindersSent: text("reminders_sent").notNull().default(""), // "D-3,D0"
    /** "opening": dues from before ClassNest, one per imported student. */
    kind: text("kind", { enum: ["fee", "opening"] }).notNull().default("fee"),
    /** Off for opening dues until the owner starts them. Reminders and late fees both wait for this. */
    remindersOn: boolean("reminders_on").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("instalments_org_student_idx").on(t.orgId, t.studentId)],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    orgId: orgId(),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    amountPaise: integer("amount_paise").notNull(),
    gstPaise: integer("gst_paise").notNull(),
    mode: text("mode", { enum: ["upi", "cash", "card"] }).notNull(),
    reference: text("reference"),
    receiptNo: text("receipt_no").notNull(),
    receiptToken: text("receipt_token").notNull().unique(),
    recordedBy: text("recorded_by").references(() => users.id),
    /** A receipt is never edited or deleted. A mistake makes it void, and its number stays used. */
    status: text("status", { enum: ["valid", "void"] }).notNull().default("valid"),
    /** Day the money came in. Null on receipts from before this column: the day they were recorded. */
    paidOn: text("paid_on"),
    voidedBy: text("voided_by").references(() => users.id),
    voidedAt: timestamp("voided_at", { withTimezone: true, mode: "date" }),
    voidReason: text("void_reason"),
    /** Own copy of everything the receipt prints, so later changes of the settings do not reach it. Null on older receipts. */
    taxMode: text("tax_mode", { enum: TAX_MODES }),
    taxablePaise: integer("taxable_paise"),
    cgstPaise: integer("cgst_paise"),
    sgstPaise: integer("sgst_paise"),
    billedTo: text("billed_to"),
    issuerName: text("issuer_name"),
    issuerAddress: text("issuer_address"),
    issuerGstin: text("issuer_gstin"),
    /** Made by the form. A second request with the same key returns the first receipt. */
    requestKey: text("request_key"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("payments_receipt_uq").on(t.orgId, t.receiptNo),
    uniqueIndex("payments_request_uq").on(t.orgId, t.requestKey),
    index("payments_org_created_idx").on(t.orgId, t.createdAt),
  ],
);

/** Which instalments a payment settled, so a void puts the money back where it was. */
export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: id(),
    orgId: orgId(),
    paymentId: text("payment_id").notNull().references(() => payments.id, { onDelete: "cascade" }),
    instalmentId: text("instalment_id").notNull().references(() => instalments.id, { onDelete: "cascade" }),
    amountPaise: integer("amount_paise").notNull(),
  },
  (t) => [index("payment_allocations_payment_idx").on(t.paymentId)],
);

/** Money given back for a void receipt. One per receipt. */
export const refunds = pgTable(
  "refunds",
  {
    id: id(),
    orgId: orgId(),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    paymentId: text("payment_id").notNull().references(() => payments.id, { onDelete: "cascade" }),
    amountPaise: integer("amount_paise").notNull(),
    mode: text("mode", { enum: ["upi", "cash", "card"] }).notNull(),
    reference: text("reference"),
    reason: text("reason").notNull(),
    approvedBy: text("approved_by").references(() => users.id),
    paidOn: text("paid_on").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("refunds_payment_uq").on(t.paymentId), index("refunds_org_paid_idx").on(t.orgId, t.paidOn)],
);

/** "I have paid" from the parent page. It changes no dues: only an accepted claim makes a receipt. */
export const paymentClaims = pgTable(
  "payment_claims",
  {
    id: id(),
    orgId: orgId(),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    amountPaise: integer("amount_paise").notNull(),
    reference: text("reference").notNull(),
    status: text("status", { enum: ["pending", "accepted", "rejected"] }).notNull().default("pending"),
    /** Why it was rejected. The parent sees it. */
    reason: text("reason"),
    paymentId: text("payment_id").references(() => payments.id, { onDelete: "set null" }),
    handledBy: text("handled_by").references(() => users.id),
    handledAt: timestamp("handled_at", { withTimezone: true, mode: "date" }),
    createdAt: createdAt(),
  },
  (t) => [index("payment_claims_org_status_idx").on(t.orgId, t.status), index("payment_claims_student_idx").on(t.studentId)],
);

/** One cash count. It covers every day after the one before, and those days take no more payments. */
export const dayCloses = pgTable(
  "day_closes",
  {
    id: id(),
    orgId: orgId(),
    fromDate: text("from_date").notNull(),
    date: text("date").notNull(),
    expectedCashPaise: integer("expected_cash_paise").notNull(),
    countedCashPaise: integer("counted_cash_paise").notNull(),
    upiPaise: integer("upi_paise").notNull(),
    cardPaise: integer("card_paise").notNull(),
    note: text("note"),
    closedBy: text("closed_by").references(() => users.id),
    closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (t) => [uniqueIndex("day_closes_org_date_uq").on(t.orgId, t.date)],
);

export const tests = pgTable("tests", {
  id: id(),
  orgId: orgId(),
  batchId: text("batch_id").notNull().references(() => batches.id),
  name: text("name").notNull(),
  maxMarks: integer("max_marks").notNull(),
  heldOn: text("held_on").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }),
  createdAt: createdAt(),
});

export const marks = pgTable(
  "marks",
  {
    id: id(),
    orgId: orgId(),
    testId: text("test_id").notNull().references(() => tests.id, { onDelete: "cascade" }),
    studentId: text("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    /** Stored in half-marks x2 so it stays an integer (37.5 -> 75). */
    scoreX2: integer("score_x2").notNull(),
  },
  (t) => [uniqueIndex("marks_test_student_uq").on(t.testId, t.studentId)],
);

export const enquiries = pgTable(
  "enquiries",
  {
    id: id(),
    orgId: orgId(),
    guardianName: text("guardian_name").notNull(),
    phone: text("phone").notNull(),
    studentName: text("student_name").notNull(),
    grade: text("grade").notNull(),
    courseId: text("course_id").references(() => courses.id),
    stage: text("stage", { enum: ["new", "demo_booked", "demo_attended", "fee_discussed", "admitted", "lost"] }).notNull().default("new"),
    demoBatchId: text("demo_batch_id").references(() => batches.id),
    demoDate: text("demo_date"),
    source: text("source", { enum: ["poster_qr", "walk_in", "call"] }).notNull(),
    note: text("note").notNull().default(""),
    studentId: text("student_id"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [index("enquiries_org_idx").on(t.orgId)],
);

/**
 * WhatsApp messages: the send list. The app only prepares them, a person sends them by hand. `dedupe_key` makes
 * sure one event prepares one message. Rows from before the send list have no key and the status "simulated".
 */
export const outbox = pgTable(
  "outbox",
  {
    id: id(),
    orgId: orgId(),
    channel: text("channel", { enum: ["whatsapp", "sms"] }).notNull(),
    category: text("category", { enum: ["utility", "marketing"] }).notNull(),
    template: text("template").notNull(),
    toPhone: text("to_phone").notNull(),
    body: text("body").notNull(),
    costPaise: integer("cost_paise").notNull(),
    status: text("status", { enum: MESSAGE_STATUSES }).notNull(),
    studentId: text("student_id").references(() => students.id, { onDelete: "set null" }),
    guardianId: text("guardian_id").references(() => guardians.id, { onDelete: "set null" }),
    dedupeKey: text("dedupe_key"),
    /** After this moment the message is too old to send. Null: no limit. */
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }),
    /** Who opened, marked or put back the message last. */
    handledBy: text("handled_by").references(() => users.id, { onDelete: "set null" }),
    handledAt: timestamp("handled_at", { withTimezone: true, mode: "date" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("outbox_org_idx").on(t.orgId, t.createdAt),
    index("outbox_org_status_idx").on(t.orgId, t.status),
    uniqueIndex("outbox_dedupe_uq").on(t.orgId, t.dedupeKey),
  ],
);

