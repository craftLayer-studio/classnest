import { formatINR, type Paise } from "./money";
import { formatPhone } from "./phone";
import { formatClock, formatDate, type DateKey } from "./time";
import type { MessageCategory } from "./consent";

/** Hindi texts are a draft. A Hindi speaker must approve them before release. */
export const LANGUAGES = ["en", "hi"] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_LABEL: Record<Language, string> = { en: "English", hi: "Hindi (हिन्दी)" };

export type TemplateName =
  | "absence_alert"
  | "arrival_alert"
  | "fee_reminder"
  | "fee_receipt"
  | "consent_request"
  | "demo_booked"
  | "report_card"
  | "admission_offer"
  | "staff_otp";

export const TEMPLATE_CATEGORY: Record<TemplateName, MessageCategory> = {
  absence_alert: "utility",
  arrival_alert: "utility",
  fee_reminder: "utility",
  fee_receipt: "utility",
  consent_request: "utility",
  demo_booked: "utility",
  report_card: "utility",
  admission_offer: "marketing",
  staff_otp: "utility",
};

/** What the front desk calls each message. */
export const TEMPLATE_LABEL: Record<TemplateName, string> = {
  absence_alert: "Absence",
  arrival_alert: "Arrival",
  fee_reminder: "Fee reminder",
  fee_receipt: "Receipt",
  consent_request: "Consent link",
  demo_booked: "Demo class",
  report_card: "Report card",
  admission_offer: "Offer",
  staff_otp: "Sign-in code",
};

/** Asks for a call, not a reply: nothing reads replies to these messages. */
export function absenceAlert(p: { student: string; batch: string; startMin: number; institute: string; date: DateKey; phone?: string | null }, lang: Language = "en"): string {
  const phone = p.phone ? formatPhone(p.phone) : null;
  const facts = `${p.batch} (${formatClock(p.startMin)})`;
  if (lang === "hi") return `${p.institute}: ${p.student} की अनुपस्थिति दर्ज हुई है: ${facts}, ${formatDate(p.date)}। अगर यह गलत है तो कृपया हमें ${phone ? `${phone} पर ` : ""}फ़ोन करें।`;
  return `${p.institute}: ${p.student} was marked absent for ${facts} on ${formatDate(p.date)}. Please call us ${phone ? `on ${phone} ` : ""}if this is a mistake.`;
}

export function arrivalAlert(p: { student: string; batch: string; institute: string; time: string }, lang: Language = "en"): string {
  if (lang === "hi") return `${p.institute}: ${p.student} की उपस्थिति दर्ज हुई है: ${p.batch}, ${p.time}।`;
  return `${p.institute}: ${p.student} reached class for ${p.batch} at ${p.time}.`;
}

export interface ChildDues {
  student: string;
  amount: Paise;
  /** Oldest unpaid due date. */
  due: DateKey;
  overdue: boolean;
  link: string;
}

export function feeReminder(p: ChildDues & { institute: string }, lang: Language = "en"): string {
  if (lang === "hi") return `${p.institute}: ${p.student} की फ़ीस ${formatINR(p.amount)} की अंतिम तिथि ${formatDate(p.due)} ${p.overdue ? "थी" : "है"}। UPI से भुगतान करें: ${p.link}\nअगर भुगतान हो चुका है तो इस संदेश को अनदेखा करें।`;
  const when = p.overdue ? `was due on ${formatDate(p.due)}` : `is due on ${formatDate(p.due)}`;
  return `${p.institute}: fee of ${formatINR(p.amount)} for ${p.student} ${when}. Pay by UPI: ${p.link}\nIgnore if already paid.`;
}

/** One reminder for a family with several children. Each child has an own page to pay from. */
export function familyFeeReminder(p: { institute: string; total: Paise; children: ChildDues[] }, lang: Language = "en"): string {
  const hi = lang === "hi";
  const lines = p.children.map((c) => `${c.student}: ${formatINR(c.amount)}, ${hi ? `अंतिम तिथि ${formatDate(c.due)}` : `due ${c.overdue ? "since" : "on"} ${formatDate(c.due)}`}. ${c.link}`);
  return [
    hi ? `${p.institute}: कुल फ़ीस ${formatINR(p.total)} बाकी है।` : `${p.institute}: fees of ${formatINR(p.total)} are due.`,
    ...lines,
    hi ? "अगर भुगतान हो चुका है तो इस संदेश को अनदेखा करें।" : "Ignore if already paid.",
  ].join("\n");
}

export function feeReceipt(p: { student: string; amount: Paise; receiptNo: string; institute: string; link: string }, lang: Language = "en"): string {
  if (lang === "hi") return `${p.institute}: ${p.student} की फ़ीस ${formatINR(p.amount)} प्राप्त हुई। धन्यवाद। रसीद ${p.receiptNo}: ${p.link}`;
  return `${p.institute}: received ${formatINR(p.amount)} for ${p.student}. Thank you. Receipt ${p.receiptNo}: ${p.link}`;
}

export function consentRequest(p: { student: string; institute: string; link: string }, lang: Language = "en"): string {
  if (lang === "hi") return `${p.institute} में ${p.student} का नाम जोड़ा गया है। माता-पिता या अभिभावक के रूप में कृपया देखें कि हम कौन-सी जानकारी रखते हैं, और अपनी सहमति दें: ${p.link}`;
  return `${p.institute} has added ${p.student}. As parent or guardian, please review what we keep and give consent: ${p.link}`;
}

export function demoBooked(p: { student: string; batch: string; date: DateKey; startMin: number; institute: string }, lang: Language = "en"): string {
  if (lang === "hi") return `${p.institute}: ${p.student} के लिए मुफ़्त डेमो क्लास बुक हो गई है: ${p.batch}, ${formatDate(p.date)}, ${formatClock(p.startMin)}।`;
  return `${p.institute}: free demo class booked for ${p.student} in ${p.batch} on ${formatDate(p.date)} at ${formatClock(p.startMin)}. See you there.`;
}

export function reportCardMessage(p: { student: string; test: string; institute: string; link: string }, lang: Language = "en"): string {
  if (lang === "hi") return `${p.institute}: ${p.student} का ${p.test} का परिणाम आ गया है। रिपोर्ट कार्ड: ${p.link}`;
  return `${p.institute}: ${p.test} results for ${p.student} are out. Report card: ${p.link}`;
}

/** The offer text is the owner's own. The last sentence promises no automatic opt-out, because there is none. */
export function admissionOffer(p: { name: string; institute: string; text: string }, lang: Language = "en"): string {
  if (lang === "hi") return `${p.institute}: नमस्ते ${p.name}, ${p.text} ऐसे संदेश नहीं चाहिए तो कृपया हमें बताएँ।`;
  return `${p.institute}: Hi ${p.name}, ${p.text} Please tell us if you do not want offers.`;
}
