import type { ConsentPurpose } from "./consent";
import { TEMPLATE_CATEGORY, type TemplateName } from "./messages";
import { addDays, istDateKey, istInstant, istMinuteOfDay } from "./time";

/**
 * State of a message. The app never sends one itself: a person opens WhatsApp, presses send there and tells us.
 * - to_send: on the list. opened: WhatsApp was opened, nobody has said yet whether it was sent.
 * - sent_by_hand, called, skipped: what a person said.
 * - expired: too old, or not needed any more (paid, present after all).
 * - simulated: demo institutes, and every message from before the send list. Nothing left the app.
 * - sent, failed: for a provider that sends by itself, later.
 */
export const MESSAGE_STATUSES = ["simulated", "sent", "failed", "to_send", "opened", "sent_by_hand", "called", "skipped", "expired"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Link that opens a chat with the text filled in. WhatsApp wants the number without a plus sign. */
export function whatsAppLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

/**
 * How a parent may be contacted now. The consent link itself needs no consent. Without consent for updates the
 * front desk calls. An offer to a parent who does not want offers goes nowhere, not even by phone.
 */
export function contactBy(template: TemplateName, consent: Pick<Record<ConsentPurpose, boolean>, "service_updates" | "marketing">): "whatsapp" | "call" | "none" {
  if (template === "consent_request") return "whatsapp";
  if (TEMPLATE_CATEGORY[template] === "marketing") return consent.marketing ? "whatsapp" : "none";
  return consent.service_updates ? "whatsapp" : "call";
}

const DAY_MS = 86_400_000;
const LIFETIME_DAYS: Partial<Record<TemplateName, number>> = { fee_reminder: 3, fee_receipt: 7, report_card: 7, admission_offer: 7 };

/** Last moment a message is still worth sending. Attendance news is for the same day only. Null: no limit. */
export function messageExpiry(template: TemplateName, now: number): number | null {
  if (template === "absence_alert" || template === "arrival_alert") return istInstant(addDays(istDateKey(now), 1), 0);
  const days = LIFETIME_DAYS[template];
  return days === undefined ? null : now + days * DAY_MS;
}

/** The saved status, or "expired" when nobody dealt with the message in time. */
export function messageState(m: { status: MessageStatus; expiresAt: number | null }, now: number): MessageStatus {
  const waiting = m.status === "to_send" || m.status === "opened";
  return waiting && m.expiresAt !== null && m.expiresAt <= now ? "expired" : m.status;
}

const MORNING_MIN = 8 * 60;
const EVENING_MIN = 20 * 60;

/** Between 8 pm and 8 am a message can wait, except news about today's class. */
export function betterInTheMorning(template: TemplateName, now: number): boolean {
  const minute = istMinuteOfDay(now);
  return template !== "absence_alert" && (minute < MORNING_MIN || minute >= EVENING_MIN);
}
