import { describe, expect, it } from "vitest";
import { cashDifference, isUpiReference, normalReference, receiptTax, taxModeOf, taxOnReceipt, takeBack, TAX_MODES } from "./receipts";

describe("tax on a receipt", () => {
  it("follows the choice of the institute, and never shows GST without a GSTIN", () => {
    expect(taxModeOf({ taxMode: null, gstin: null })).toBe("none");
    expect(taxModeOf({ taxMode: null, gstin: "23ABCDE1234F1Z5" })).toBe("regular_18");
    expect(taxModeOf({ taxMode: "exempt_school", gstin: "23ABCDE1234F1Z5" })).toBe("exempt_school");
    expect(taxModeOf({ taxMode: "regular_18", gstin: null })).toBe("none");
    expect(taxModeOf({ taxMode: "composition", gstin: "" })).toBe("none");
  });

  it("has CGST and SGST only in the regular mode", () => {
    expect(taxOnReceipt("regular_18", 118_000)).toEqual({ taxable: 100_000, cgst: 9_000, sgst: 9_000 });
    for (const mode of TAX_MODES.filter((m) => m !== "regular_18")) expect(taxOnReceipt(mode, 118_000)).toEqual({ taxable: null, cgst: 0, sgst: 0 });
  });

  it("reads an old receipt from the tax that was saved with it", () => {
    const old = { taxMode: null, taxablePaise: null, cgstPaise: null, sgstPaise: null };
    expect(receiptTax({ ...old, amountPaise: 118_000, gstPaise: 18_000 })).toEqual({ mode: "regular_18", split: { taxable: 100_000, cgst: 9_000, sgst: 9_000 } });
    expect(receiptTax({ ...old, amountPaise: 118_000, gstPaise: 0 })).toEqual({ mode: "none", split: null });
    expect(receiptTax({ taxMode: "composition", taxablePaise: null, cgstPaise: 0, sgstPaise: 0, amountPaise: 118_000, gstPaise: 0 })).toEqual({ mode: "composition", split: null });
  });
});

describe("UPI references", () => {
  it("are compared without spaces and capitals", () => {
    expect(normalReference(" 4321 8765 0987 ")).toBe("432187650987");
    expect(normalReference("utr-12ab")).toBe("UTR12AB");
    expect(["432187650987", "T2211ABC"].map((r) => isUpiReference(normalReference(r)))).toEqual([true, true]);
    expect(["", "12", "paid today!", "नकद"].map((r) => isUpiReference(normalReference(r)))).toEqual([false, false, false, false]);
  });
});

describe("taking money back from old receipts", () => {
  it("starts with the newest paid instalment", () => {
    const rows = [
      { id: "a", dueDate: "2026-10-01", seq: 1, paid: 300_000 },
      { id: "b", dueDate: "2026-11-01", seq: 2, paid: 100_000 },
      { id: "c", dueDate: "2026-12-01", seq: 3, paid: 0 },
    ];
    expect(takeBack(rows, 250_000)).toEqual([{ instalmentId: "b", amount: 100_000 }, { instalmentId: "a", amount: 150_000 }]);
  });
});

describe("counting the cash", () => {
  it("says how much is missing or too much", () => {
    expect(cashDifference(850_000, 800_000)).toEqual({ amount: -50_000, text: "₹500 is missing" });
    expect(cashDifference(850_000, 860_000)).toEqual({ amount: 10_000, text: "₹100 too much" });
    expect(cashDifference(850_000, 850_000)).toEqual({ amount: 0, text: "The cash matches" });
  });
});
