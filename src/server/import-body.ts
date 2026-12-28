import { IMPORT_FIELDS, type ImportColumn, type SheetRow } from "@/domain";
import { BadRequest, int, oneOf, optStr, str } from "./http";
import type { ImportInput } from "./store";

/** Room for 1,000 rows of the matched columns. Everything else stays in the browser. */
export const MAX_IMPORT_BODY = 3_000_000;
const MAX_CLASSES = 500;

type Body = Record<string, unknown>;

function objects(body: Body, key: string): Body[] {
  const v = body[key];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "object" && x !== null && !Array.isArray(x))) throw new BadRequest(`${key} must be a list`);
  return v as Body[];
}

function cells(row: Body): string[] {
  const v = row.cells;
  if (!Array.isArray(v) || v.length > IMPORT_FIELDS.length || !v.every((c) => typeof c === "string" && c.length <= 1000)) throw new BadRequest("A row of the sheet could not be read");
  return v as string[];
}

function chosenBatches(body: Body): Record<string, string> {
  const v = body.batchFor ?? {};
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new BadRequest("batchFor must be an object");
  const entries = Object.entries(v);
  if (entries.length > MAX_CLASSES || !entries.every(([, id]) => typeof id === "string" && id.length <= 100)) throw new BadRequest("batchFor is not valid");
  return Object.fromEntries(entries) as Record<string, string>;
}

/** Read the student sheet from a request. The rules for the values are in `planStudentImport`. */
export function importInput(body: Body): ImportInput {
  return {
    fileName: optStr(body, "fileName", 200) ?? "",
    columns: objects(body, "columns").map((c): ImportColumn => ({ header: str(c, "header", 1000), field: oneOf(c, "field", IMPORT_FIELDS) })),
    rows: objects(body, "rows").map((r): SheetRow => ({ row: int(r, "row"), cells: cells(r) })),
    batchFor: chosenBatches(body),
    defaultBatchId: optStr(body, "defaultBatchId", 100) ?? null,
    newFeesFrom: optStr(body, "newFeesFrom", 10) ?? null,
  };
}
