import { describe, expect, it } from "vitest";
import { isShortenedNumber, parseSheet, parseSheetAmount, parseSheetDate, toCsv } from "./sheet";

const cells = (text: string) => parseSheet(text).map((r) => r.cells);

describe("reading pasted cells and CSV files", () => {
  it("reads a paste from Excel or Google Sheets", () => {
    expect(cells("Name\tMobile\r\nAarav\t98260 11111\r\n")).toEqual([["Name", "Mobile"], ["Aarav", "98260 11111"]]);
  });

  it("reads a CSV file with quotes, commas, line breaks inside a cell and a byte order mark", () => {
    expect(cells('\ufeffName,Fee,Note\n"Sharma, Aarav","₹12,000","says ""hello""\nagain"')).toEqual([["Name", "Fee", "Note"], ["Sharma, Aarav", "₹12,000", 'says "hello" again']]);
    expect(cells("Name;Fee\nAarav;12,000")).toEqual([["Name", "Fee"], ["Aarav", "12,000"]]);
  });

  it("keeps the row numbers of the sheet and leaves out empty rows", () => {
    expect(parseSheet("Name\tMobile\n\t\nAarav\t9826011111")).toEqual([
      { row: 1, cells: ["Name", "Mobile"] },
      { row: 3, cells: ["Aarav", "9826011111"] },
    ]);
  });

  it("does not swallow the rest of the sheet after a single quote mark", () => {
    expect(cells('Name\tMobile\n"Raju\t9826011111\nAarav\t9826022222')).toEqual([["Name", "Mobile"], ['"Raju', "9826011111"], ["Aarav", "9826022222"]]);
  });

  it("cleans extra spaces, control characters and the apostrophe Excel uses for text", () => {
    expect(cells("  Aarav \u00a0  Sharma \t'098260 11111\u0000")).toEqual([["Aarav Sharma", "098260 11111"]]);
  });

  it("writes a CSV that comes back unchanged and starts no formula in Excel", () => {
    const rows = [["Name", "Mobile", "Reason"], ['Aarav "AJ", Sharma', "+91 98260 11111", "No, really"], ["=HYPERLINK(1)", "-", ""], ['+1+HYPERLINK("http://x","y")', "-2+3+cmd|' /C calc'!A0", "-1,500.50"]];
    expect(toCsv(rows)).toContain("'=HYPERLINK(1)");
    expect(toCsv(rows)).toContain(`"'+1+HYPERLINK`);
    expect(toCsv(rows)).toContain("'-2+3+cmd");
    expect(toCsv(rows)).toContain(',+91 98260 11111,');
    expect(cells(toCsv(rows))).toEqual(rows);
  });
});

describe("dates as people type them", () => {
  it("reads the day first", () => {
    for (const text of ["5/1/2027", "05-01-27", "05.01.2027", "5-Jan-27", "5 January 2027", "05-JAN-2027", "2027-01-05", "05/01/2027 00:00"]) expect(parseSheetDate(text), text).toBe("2027-01-05");
  });

  it("refuses what is not a real day", () => {
    for (const text of ["4/25/2026", "31-02-2026", "46000", "June", "5 Foo 2026", ""]) expect(parseSheetDate(text), text).toBeNull();
  });
});

describe("amounts as people type them", () => {
  it("reads rupees with commas, signs and paise", () => {
    const all: [string, number][] = [["12,000", 1_200_000], ["₹ 1,20,000", 12_000_000], ["Rs. 500/-", 50_000], ["INR 99.50", 9_950], ["0", 0], ["", 0], ["-", 0], ["nil", 0]];
    for (const [text, paise] of all) expect(parseSheetAmount(text), text).toBe(paise);
  });

  it("refuses text, negative amounts, three decimals and impossible sums", () => {
    for (const text of ["abc", "-500", "12.345", "5000 Dr", "99999999999"]) expect(parseSheetAmount(text), text).toBeNull();
  });
});

describe("numbers Excel has shortened", () => {
  it("spots them", () => {
    expect(["9.87654E+09", "9.8E9", "9.87654e+09"].every(isShortenedNumber)).toBe(true);
    expect(isShortenedNumber("9826011111")).toBe(false);
  });
});
