import { describe, expect, it } from "vitest";
import { absenceAlert, familyFeeReminder, feeReceipt, feeReminder, TEMPLATE_LABEL, type TemplateName } from "./messages";
import { betterInTheMorning, contactBy, messageExpiry, messageState, whatsAppLink } from "./send-list";
import { istDateKey, istInstant } from "./time";

const DAY = "2026-11-25";
const at = (hour: number, minute = 0) => istInstant(DAY, hour * 60 + minute);

describe("the WhatsApp link", () => {
  it("brings a Hindi text with a rupee sign and a line break through unchanged", () => {
    const text = familyFeeReminder(
      {
        institute: "शिखर अकादमी",
        total: 900_000,
        children: [
          { student: "आरव शर्मा", amount: 400_000, due: "2026-11-10", overdue: true, link: "https://x/p/a" },
          { student: "Myra Sharma", amount: 500_000, due: "2026-11-28", overdue: false, link: "https://x/p/b" },
        ],
      },
      "hi",
    );
    expect(text).toContain("₹9,000");
    expect(text).toContain("\n");
    const link = whatsAppLink("+919826011111", text);
    expect(link.startsWith("https://wa.me/919826011111?text=")).toBe(true);
    expect(link).not.toContain("+");
    expect(new URL(link).searchParams.get("text")).toBe(text);
    expect(decodeURIComponent(link.split("?text=")[1])).toBe(text);
  });
});

describe("when a message is too old", () => {
  it("absence at the end of the day, fee reminders after 3 days, receipts after 7 days, consent links never", () => {
    const ends = (template: TemplateName) => messageExpiry(template, at(18));
    expect(ends("absence_alert")).toBe(istInstant("2026-11-26", 0));
    expect(istDateKey(ends("fee_reminder")!)).toBe("2026-11-28");
    expect(istDateKey(ends("fee_receipt")!)).toBe("2026-12-02");
    expect(ends("consent_request")).toBeNull();
  });

  it("counts as expired from that moment, unless somebody has dealt with it", () => {
    const item = { status: "to_send" as const, expiresAt: at(20) };
    expect(messageState(item, at(19, 59))).toBe("to_send");
    expect(messageState(item, at(20))).toBe("expired");
    expect(messageState({ status: "opened", expiresAt: at(20) }, at(21))).toBe("expired");
    expect(messageState({ status: "sent_by_hand", expiresAt: at(20) }, at(21))).toBe("sent_by_hand");
    expect(messageState({ status: "to_send", expiresAt: null }, at(21))).toBe("to_send");
  });
});

describe("how a parent may be contacted", () => {
  it("follows the consent choices of the parent", () => {
    const all = { service_updates: true, marketing: true };
    const none = { service_updates: false, marketing: false };
    expect([contactBy("absence_alert", all), contactBy("admission_offer", all)]).toEqual(["whatsapp", "whatsapp"]);
    expect([contactBy("absence_alert", none), contactBy("admission_offer", none), contactBy("consent_request", none)]).toEqual(["call", "none", "whatsapp"]);
  });
});

describe("sending at night", () => {
  it("suggests the morning between 8 pm and 8 am, but not for an absence", () => {
    expect([at(7, 59), at(8), at(19, 59), at(20)].map((t) => betterInTheMorning("fee_reminder", t))).toEqual([true, false, false, true]);
    expect(betterInTheMorning("absence_alert", at(21))).toBe(false);
  });
});

describe("texts in two languages", () => {
  it("has a Hindi text with the same facts", () => {
    const p = { student: "Aarav", batch: "10 Science B", startMin: 960, institute: "Demo", date: DAY, phone: "+919826011111" };
    expect(absenceAlert(p)).toBe("Demo: Aarav was marked absent for 10 Science B (4:00 pm) on 25 Nov 2026. Please call us on +91 98260 11111 if this is a mistake.");
    for (const fact of ["Demo", "Aarav", "10 Science B", "4:00 pm", "25 Nov 2026", "+91 98260 11111"]) expect(absenceAlert(p, "hi")).toContain(fact);
    const due = { student: "Aarav", amount: 500_000, due: DAY, institute: "Demo", link: "https://x/p/a", overdue: false };
    for (const fact of ["₹5,000", "25 Nov 2026", "https://x/p/a"]) expect(feeReminder(due, "hi")).toContain(fact);
  });

  it("never lets a full stop or danda touch a link, asks for no reply and names every template", () => {
    const texts = (["en", "hi"] as const).flatMap((l) => [
      feeReminder({ student: "A", amount: 100, due: DAY, institute: "D", link: "https://x/p/a", overdue: true }, l),
      feeReceipt({ student: "A", amount: 100, receiptNo: "D/1", institute: "D", link: "https://x/r/a" }, l),
    ]);
    for (const t of texts) {
      expect(t).toMatch(/https:\/\/x\/\w\/a(\s|$)/);
      expect(t).not.toMatch(/reply/i);
    }
    expect(Object.values(TEMPLATE_LABEL).every(Boolean)).toBe(true);
  });
});
