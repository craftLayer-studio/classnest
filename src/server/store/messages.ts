import { and, count, desc, eq, gt, inArray, isNull, lte, or, type SQL } from "drizzle-orm";
import { betterInTheMorning, contactBy, messageState, whatsAppLink, type MessageStatus, type TemplateName } from "@/domain";
import { messaging } from "../adapters/messaging";
import { consentRequests, guardians, imports, orgs, outbox, students, users } from "../db/schema";
import { consentMessage, guardianConsentMap } from "./consent";
import { newId, newToken, notFound, requireRole, StoreError, type Ctx, type Q } from "./core";
import { getOrg } from "./org";

type Row = typeof outbox.$inferSelect;

/** Rows shown in one tab. The front desk works through the list, so the rest moves up. */
const LIST_LIMIT = 200;

const inTime = (now: number) => or(isNull(outbox.expiresAt), gt(outbox.expiresAt, new Date(now)));
const waiting = inArray(outbox.status, ["to_send", "opened"]);

export async function toSendCount(ctx: Ctx) {
  const [{ n }] = await ctx.db.select({ n: count() }).from(outbox).where(and(eq(outbox.orgId, ctx.orgId), waiting, inTime(ctx.now)));
  return n;
}

/**
 * How each message may go out right now. Consent is read when the list is shown, not when the message was
 * prepared: a parent can say no in between. A lead has no guardian record until the child is admitted, and the
 * message was prepared because the enquiry form said yes.
 */
async function contacts(q: Q, orgId: string, rows: Row[]) {
  const phones = [...new Set(rows.filter((r) => !r.guardianId).map((r) => r.toPhone))];
  const known = phones.length ? await q.select({ id: guardians.id, phone: guardians.phone }).from(guardians).where(and(eq(guardians.orgId, orgId), inArray(guardians.phone, phones))) : [];
  const guardianOf = (r: Row) => r.guardianId ?? known.find((g) => g.phone === r.toPhone)?.id;
  const consent = await guardianConsentMap(q, orgId, [...new Set(rows.flatMap((r) => guardianOf(r) ?? []))]);
  return (r: Row) => {
    const choice = consent.get(guardianOf(r) ?? "");
    return choice ? contactBy(r.template as TemplateName, choice) : "whatsapp";
  };
}

export interface SendItem {
  id: string;
  template: TemplateName;
  state: MessageStatus;
  /** Null for a lead, who has no record as a guardian yet. */
  guardian: string | null;
  student: string | null;
  phone: string;
  body: string;
  contact: "whatsapp" | "call" | "none";
  /** Null when the message must not be sent, and always in a demo institute. */
  link: string | null;
  /** Opened, but nobody said in time whether it was sent. */
  askLate: boolean;
  canPutBack: boolean;
  handledBy: string | null;
  handledAt: number | null;
  createdAt: number;
}

/** The send list in three parts. Absences come first, then the oldest message. */
export async function sendList(ctx: Ctx) {
  requireRole(ctx, "owner", "staff");
  const org = await getOrg(ctx.db, ctx.orgId);
  const read = (which: SQL | undefined) =>
    ctx.db
      .select({ m: outbox, guardian: guardians.name, student: students.name, handledBy: users.name })
      .from(outbox)
      .leftJoin(guardians, eq(guardians.id, outbox.guardianId))
      .leftJoin(students, eq(students.id, outbox.studentId))
      .leftJoin(users, eq(users.id, outbox.handledBy))
      .where(and(eq(outbox.orgId, ctx.orgId), which));
  const [open, total, done, skipped] = await Promise.all([
    read(and(waiting, inTime(ctx.now))).orderBy(desc(eq(outbox.template, "absence_alert")), outbox.createdAt, outbox.id).limit(LIST_LIMIT),
    toSendCount(ctx),
    read(inArray(outbox.status, ["sent_by_hand", "called", "simulated", "sent", "failed"])).orderBy(desc(outbox.createdAt)).limit(LIST_LIMIT),
    read(or(inArray(outbox.status, ["skipped", "expired"]), and(waiting, lte(outbox.expiresAt, new Date(ctx.now))))).orderBy(desc(outbox.createdAt)).limit(LIST_LIMIT),
  ]);
  const contactOf = await contacts(ctx.db, ctx.orgId, open.map((r) => r.m));
  const item = ({ m, ...names }: (typeof open)[number]): SendItem => {
    const state = messageState({ status: m.status, expiresAt: m.expiresAt?.getTime() ?? null }, ctx.now);
    const isOpen = state === "to_send" || state === "opened";
    const contact = isOpen ? contactOf(m) : "none";
    return {
      ...names,
      id: m.id,
      template: m.template as TemplateName,
      state,
      phone: m.toPhone,
      body: m.body,
      contact,
      link: contact === "whatsapp" && !org.isDemo ? whatsAppLink(m.toPhone, m.body) : null,
      askLate: state === "expired" && m.status === "opened",
      canPutBack: canPutBack(m, ctx.now),
      handledAt: m.handledAt?.getTime() ?? null,
      createdAt: m.createdAt.getTime(),
    };
  };
  return {
    isDemo: org.isDemo,
    waitForMorning: open.some((r) => betterInTheMorning(r.m.template as TemplateName, ctx.now)),
    total,
    toSend: open.map(item),
    done: done.map(item),
    skipped: skipped.map(item),
  };
}

/** Marks a person set, and the message is still worth sending. Messages from before the send list have no person. */
function canPutBack(m: Row, now: number) {
  const marked = m.status === "sent_by_hand" || m.status === "called" || m.status === "skipped" || m.status === "simulated";
  return marked && m.handledAt !== null && (m.expiresAt === null || m.expiresAt.getTime() > now);
}

/** Two people work on the same list, so every change locks the row and reads the state again. */
async function lockMessage(tx: Q, ctx: Ctx, id: string) {
  const [m] = await tx.select().from(outbox).where(and(eq(outbox.id, id), eq(outbox.orgId, ctx.orgId))).for("update");
  if (!m) notFound("Message");
  const state = messageState({ status: m.status, expiresAt: m.expiresAt?.getTime() ?? null }, ctx.now);
  return { m, state };
}

const setStatus = (tx: Q, ctx: Ctx, id: string, status: MessageStatus) =>
  tx.update(outbox).set({ status, handledBy: ctx.userId, handledAt: new Date(ctx.now) }).where(and(eq(outbox.id, id), eq(outbox.orgId, ctx.orgId)));

/** A person opened WhatsApp with this text. That is not "sent": the app asks, and only the person knows. */
export async function openMessage(ctx: Ctx, id: string) {
  requireRole(ctx, "owner", "staff");
  const org = await getOrg(ctx.db, ctx.orgId);
  if (org.isDemo) throw new StoreError(409, "WhatsApp is not opened in the demo: the numbers are made up");
  return ctx.db.transaction(async (tx) => {
    const { m, state } = await lockMessage(tx, ctx, id);
    if (state === "expired") throw new StoreError(409, "This message is too old or no longer needed. Do not send it.");
    if (state !== "to_send" && state !== "opened") throw new StoreError(409, "Somebody has already dealt with this message. Do not send it again.");
    if ((await contacts(tx, ctx.orgId, [m]))(m) !== "whatsapp") throw new StoreError(409, "This parent has not agreed to WhatsApp messages. Do not send it.");
    await setStatus(tx, ctx, id, "opened");
    return { state: "opened" as const };
  });
}

export const MESSAGE_MARKS = ["sent", "called", "skipped", "later", "back"] as const;
export type MessageMark = (typeof MESSAGE_MARKS)[number];

/** What a person says about a message. In a demo institute "sent" is saved as simulated, because nothing was sent. */
export async function markMessage(ctx: Ctx, id: string, mark: MessageMark) {
  requireRole(ctx, "owner", "staff");
  const org = await getOrg(ctx.db, ctx.orgId);
  return ctx.db.transaction(async (tx) => {
    const { m, state } = await lockMessage(tx, ctx, id);
    if (mark === "back") {
      if (!canPutBack(m, ctx.now)) throw new StoreError(409, "This message cannot go back on the list");
      await setStatus(tx, ctx, id, "to_send");
      return { state: "to_send" as const };
    }
    // WhatsApp was open when the time ran out: the person can still say what happened.
    const answerable = state === "to_send" || state === "opened" || (m.status === "opened" && mark !== "later");
    if (!answerable) throw new StoreError(409, state === "expired" ? "This message is too old or no longer needed" : "Somebody has already dealt with this message");
    const next = { sent: org.isDemo ? "simulated" : "sent_by_hand", called: "called", skipped: "skipped", later: "to_send" } as const;
    await setStatus(tx, ctx, id, next[mark]);
    return { state: next[mark] };
  });
}

/** After an import: one consent link per new student, all at once. A second tap finds nobody left to ask. */
export async function prepareImportConsent(ctx: Ctx, importId: string) {
  requireRole(ctx, "owner", "staff");
  return ctx.db.transaction(async (tx) => {
    const [imp] = await tx.select().from(imports).where(and(eq(imports.id, importId), eq(imports.orgId, ctx.orgId))).for("update");
    if (!imp) notFound("Import");
    const rows = await tx
      .select({ studentId: students.id, student: students.name, guardianId: guardians.id, phone: guardians.phone, language: guardians.language, org: orgs.name, orgLanguage: orgs.language })
      .from(students)
      .innerJoin(guardians, eq(guardians.id, students.guardianId))
      .innerJoin(orgs, eq(orgs.id, students.orgId))
      .leftJoin(consentRequests, eq(consentRequests.studentId, students.id))
      .where(and(eq(students.orgId, ctx.orgId), eq(students.importId, importId), eq(students.status, "pending_consent"), isNull(consentRequests.id)))
      .orderBy(students.name);
    const at = new Date(ctx.now);
    const asked = rows.map((r) => ({ ...r, requestId: newId("crq"), token: newToken() }));
    for (let i = 0; i < asked.length; i += LIST_LIMIT) {
      await tx.insert(consentRequests).values(asked.slice(i, i + LIST_LIMIT).map((r) => ({ id: r.requestId, orgId: ctx.orgId, guardianId: r.guardianId, studentId: r.studentId, token: r.token, createdAt: at })));
    }
    const added = await messaging().prepare(tx, asked.map((r) => consentMessage(ctx, r)), at);
    return { prepared: added.length };
  });
}
