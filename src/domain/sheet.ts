import type { Paise } from "./money";
import { isDateKey, type DateKey } from "./time";

/** One row of a pasted sheet. `row` counts like the spreadsheet does: the first line is row 1. */
export interface SheetRow {
  row: number;
  cells: string[];
}

/** Strip the byte order mark, control characters, extra spaces and the apostrophe Excel uses for "this is text". */
function cleanCell(value: string): string {
  const spaced = value.replace(/[\ufeff\u200b]/g, "").replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
  return spaced.startsWith("'") ? spaced.slice(1).trim() : spaced;
}

/** Split into raw records. Returns null when a quoted cell never ends. */
function splitRecords(text: string, separator: string, withQuotes: boolean): string[][] | null {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (withQuotes && c === '"' && cell === "") quoted = true;
    else if (c === separator) {
      record.push(cell);
      cell = "";
    } else if (c === "\n") {
      records.push([...record, cell]);
      record = [];
      cell = "";
    } else cell += c;
  }
  if (quoted) return null;
  return [...records, [...record, cell]];
}

/** Read cells copied from Excel or Google Sheets (tabs) or the text of a CSV file (commas or semicolons). */
export function parseSheet(text: string): SheetRow[] {
  const body = text.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  const firstLine = body.split("\n").find((l) => l.trim() !== "") ?? "";
  const separator = firstLine.includes("\t") ? "\t" : firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const records = splitRecords(body, separator, true) ?? splitRecords(body, separator, false) ?? [];
  return records.map((cells, i) => ({ row: i + 1, cells: cells.map(cleanCell) })).filter((r) => r.cells.some((c) => c !== ""));
}

/** Starts a formula in Excel. A plain number or phone number may start with + or -. */
const startsFormula = (value: string) => /^[=@\t]/.test(value) || (/^[+-]/.test(value) && !/^[+-][\d\s.,-]*$/.test(value));

/** CSV text that Excel opens as UTF-8. A cell that would start a formula gets an apostrophe; `parseSheet` drops it again. */
export function toCsv(rows: string[][]): string {
  const cell = (value: string) => {
    const safe = startsFormula(value) ? `'${value}` : value;
    return /[",;\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `\ufeff${rows.map((r) => r.map(cell).join(",")).join("\r\n")}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Read a date the Indian way, day first: 5/1/2027, 05-01-27, 5-Jan-27. Null when it is not a real day. */
export function parseSheetDate(text: string): DateKey | null {
  const value = text.trim().replace(/[ T]\d{1,2}:\d{2}(:\d{2})?.*$/, "");
  const key = (year: string, month: number, day: string) => {
    const date = `${year.length === 2 ? `20${year}` : year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
    return isDateKey(date) ? date : null;
  };
  if (isDateKey(value)) return value;
  const numbers = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/.exec(value);
  if (numbers) return key(numbers[3], Number(numbers[2]), numbers[1]);
  const named = /^(\d{1,2})[-/. ]?([a-z]{3,9})[-/., ]*(\d{4}|\d{2})$/i.exec(value);
  const month = named ? MONTHS.indexOf(named[2].slice(0, 3).toLowerCase()) + 1 : 0;
  return named && month > 0 ? key(named[3], month, named[1]) : null;
}

const MAX_SHEET_RUPEES = 10_000_000;

/** Read rupees like "₹12,000", "Rs. 500/-" or "99.50" as paise. Empty, "-" and "nil" mean zero. Null when unreadable. */
export function parseSheetAmount(text: string): Paise | null {
  const value = text.trim().toLowerCase();
  if (value === "" || value === "-" || value === "nil") return 0;
  const digits = value.replace(/^(₹|rs\.?|inr)\s*/, "").replace(/\s*\/-?$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(digits) || Number(digits) > MAX_SHEET_RUPEES) return null;
  return Math.round(Number(digits) * 100);
}

/** Excel shows a long number in a narrow or unformatted column as 9.87654E+09. The last digits are gone. */
export function isShortenedNumber(text: string): boolean {
  return /^\d+(\.\d+)?e\+?\d+$/i.test(text.trim());
}
