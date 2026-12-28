import { gstSplit } from "./fees";
import { formatINR, type Paise } from "./money";

export const TAX_MODES = ["none", "regular_18", "composition", "exempt_school", "exempt_arts_individual"] as const;
export type TaxMode = (typeof TAX_MODES)[number];

export const TAX_MODE_LABEL: Record<TaxMode, string> = {
  none: "Not registered for GST",
  regular_18: "Registered, 18% GST is part of the fee",
  composition: "Composition scheme",
  exempt_school: "School, fees are exempt",
  exempt_arts_individual: "Individual arts or sports teacher, exempt",
};

/** Line printed on the receipt. A chartered accountant must approve every line before release. */
export const TAX_LINE: Record<TaxMode, string | null> = {
  none: null,
  regular_18: null,
  composition: "Composition taxable person, not eligible to collect tax on supplies",
  exempt_school: "Exempt from GST: education by a school",
  exempt_arts_individual: "Exempt from GST: training in arts, culture or sports by an individual",
};

export const needsGstin = (mode: TaxMode) => mode === "regular_18" || mode === "composition";

/** The mode for a new receipt. An institute that never chose one is judged by its GSTIN. */
export function taxModeOf(org: { taxMode: TaxMode | null; gstin: string | null }): TaxMode {
  const mode = org.taxMode ?? (org.gstin ? "regular_18" : "none");
  return needsGstin(mode) && !org.gstin ? "none" : mode;
}

/** What a new receipt stores about tax. The fee includes the tax. */
export function taxOnReceipt(mode: TaxMode, amount: Paise): { taxable: Paise | null; cgst: Paise; sgst: Paise } {
  if (mode !== "regular_18") return { taxable: null, cgst: 0, sgst: 0 };
  const { taxable, cgst, sgst } = gstSplit(amount);
  return { taxable, cgst, sgst };
}

export interface SavedTax {
  amountPaise: Paise;
  gstPaise: Paise;
  taxMode: TaxMode | null;
  taxablePaise: Paise | null;
  cgstPaise: Paise | null;
  sgstPaise: Paise | null;
}

/** Tax of a saved receipt, from the receipt alone. Receipts from before the tax modes saved only the GST amount. */
export function receiptTax(p: SavedTax): { mode: TaxMode; split: { taxable: Paise; cgst: Paise; sgst: Paise } | null } {
  const mode = p.taxMode ?? (p.gstPaise > 0 ? "regular_18" : "none");
  if (mode !== "regular_18") return { mode, split: null };
  const cgst = p.cgstPaise ?? Math.floor(p.gstPaise / 2);
  return { mode, split: { taxable: p.taxablePaise ?? p.amountPaise - p.gstPaise, cgst, sgst: p.sgstPaise ?? p.gstPaise - cgst } };
}

/** People type a UPI reference with spaces, dashes or small letters. */
export const normalReference = (text: string) => text.replace(/[\s-]/g, "").toUpperCase();

/** A UTR has 12 digits, but payment apps also show longer ids with letters. */
export const isUpiReference = (normal: string) => /^[A-Z0-9]{6,35}$/.test(normal);

/** Days a payment can be dated back. */
export const PAYMENT_BACK_DAYS = 7;
export const MIN_REASON = 5;

/** Receipts from before allocations were saved: the money comes back from the newest paid instalment first. */
export function takeBack(rows: { id: string; dueDate: string; seq: number; paid: Paise }[], amount: Paise): { instalmentId: string; amount: Paise }[] {
  const out: { instalmentId: string; amount: Paise }[] = [];
  let left = amount;
  for (const r of [...rows].sort((a, b) => b.dueDate.localeCompare(a.dueDate) || b.seq - a.seq)) {
    const take = Math.min(left, r.paid);
    if (take > 0) out.push({ instalmentId: r.id, amount: take });
    left -= take;
  }
  return out;
}

export function cashDifference(expected: Paise, counted: Paise): { amount: Paise; text: string } {
  const amount = counted - expected;
  if (amount === 0) return { amount, text: "The cash matches" };
  return { amount, text: amount < 0 ? `${formatINR(-amount)} is missing` : `${formatINR(amount)} too much` };
}
