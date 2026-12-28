import { and, eq, gt, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { messageExpiry, TEMPLATE_CATEGORY, type TemplateName } from "@/domain";
import { outbox } from "../db/schema";
import { newId, type Q } from "../store/core";

export interface OutgoingMessage {
  orgId: string;
  template: TemplateName;
  to: string;
  body: string;
  /** One event prepares one message: a second one with the same key is dropped. */
  key: string;
  studentId?: string | null;
  guardianId?: string | null;
  /** Only when the usual lifetime of the template does not fit. */
  expiresAt?: number;
}

/** Which messages to take off the list. At least one field besides `orgId`. */
export interface MessageFilter {
  orgId: string;
  template?: TemplateName;
  studentId?: string;
  guardianId?: string;
  key?: string;
  exceptKey?: string;
}

/**
 * Messaging is an adapter. The one below puts messages on the send list, where a person sends them by hand.
 * A real WhatsApp BSP adapter would call the provider instead.
 */
export interface MessagingAdapter {
  readonly name: string;
  /** Returns the keys that were new. */
  prepare(q: Q, messages: OutgoingMessage[], at: Date): Promise<string[]>;
  /** The reason for these messages is gone (paid, present after all). Returns how many nobody had opened yet. */
  withdraw(q: Q, which: MessageFilter, at: Date): Promise<number>;
}

const ROWS_PER_INSERT = 200;

export const sendByHand: MessagingAdapter = {
  name: "send-by-hand",
  async prepare(q, messages, at) {
    const added: string[] = [];
    for (let i = 0; i < messages.length; i += ROWS_PER_INSERT) {
      const rows = messages.slice(i, i + ROWS_PER_INSERT).map((m) => {
        const expires = m.expiresAt ?? messageExpiry(m.template, at.getTime());
        return {
          id: newId("msg"),
          orgId: m.orgId,
          channel: "whatsapp" as const,
          category: TEMPLATE_CATEGORY[m.template],
          template: m.template,
          toPhone: m.to,
          body: m.body,
          costPaise: 0,
          status: "to_send" as const,
          studentId: m.studentId ?? null,
          guardianId: m.guardianId ?? null,
          dedupeKey: m.key,
          expiresAt: expires === null ? null : new Date(expires),
          createdAt: at,
        };
      });
      // A message that was taken off the list, or that nobody opened in time, comes back with the new text.
      // One that a person opened, sent or skipped stays as it is.
      const saved = await q
        .insert(outbox)
        .values(rows)
        .onConflictDoUpdate({
          target: [outbox.orgId, outbox.dedupeKey],
          set: { toPhone: sql`excluded.to_phone`, body: sql`excluded.body`, status: "to_send", expiresAt: sql`excluded.expires_at`, handledBy: null, handledAt: null, createdAt: at },
          setWhere: or(eq(outbox.status, "expired"), and(eq(outbox.status, "to_send"), lte(outbox.expiresAt, at))),
        })
        .returning({ key: outbox.dedupeKey });
      added.push(...saved.map((r) => r.key!));
    }
    return added;
  },
  async withdraw(q, which, at) {
    const live = and(
      eq(outbox.orgId, which.orgId),
      which.template === undefined ? undefined : eq(outbox.template, which.template),
      which.studentId === undefined ? undefined : eq(outbox.studentId, which.studentId),
      which.guardianId === undefined ? undefined : eq(outbox.guardianId, which.guardianId),
      which.key === undefined ? undefined : eq(outbox.dedupeKey, which.key),
      which.exceptKey === undefined ? undefined : ne(outbox.dedupeKey, which.exceptKey),
      or(isNull(outbox.expiresAt), gt(outbox.expiresAt, at)),
    );
    const taken = await q.update(outbox).set({ status: "expired" }).where(and(live, eq(outbox.status, "to_send"))).returning({ id: outbox.id });
    // Somebody opened this one in WhatsApp. It loses its link, and the person can still say that it was sent.
    // One that a person already marked keeps its mark, and cannot go back on the list with the old text.
    await q.update(outbox).set({ expiresAt: at }).where(and(live, inArray(outbox.status, ["opened", "sent_by_hand", "called", "skipped", "simulated"])));
    return taken.length;
  },
};

let adapter: MessagingAdapter = sendByHand;
export const messaging = () => adapter;
/** For tests or a future real provider. */
export function setMessagingAdapter(next: MessagingAdapter) {
  adapter = next;
}

/**
 * Erasure: the texts name the child, so they go. The row stays as a record that a message existed. Reminders
 * for a whole family and messages from before the send list have no student id; they are found by number and name.
 */
export async function forgetMessages(q: Q, orgId: string, who: { studentId: string; phone: string; name: string }[], at: Date) {
  for (let i = 0; i < who.length; i += ROWS_PER_INSERT) {
    const each = who.slice(i, i + ROWS_PER_INSERT).map((w) => or(eq(outbox.studentId, w.studentId), and(eq(outbox.toPhone, w.phone), sql`position(${w.name} in ${outbox.body}) > 0`)));
    const about = and(eq(outbox.orgId, orgId), or(...each));
    await q.update(outbox).set({ status: "expired" }).where(and(about, eq(outbox.status, "to_send")));
    await q.update(outbox).set({ body: "Erased", expiresAt: at }).where(about);
  }
}
