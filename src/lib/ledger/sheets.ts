import { LedgerError } from "./errors.ts";
import { mapColumns, type ErpType } from "./mapping.ts";

const PROFILES: ErpType[] = ["excel", "zoho", "tally"];

/** True when a row looks like a header this product can map. No diagnosis. */
export function rowMaps(row: string[]): ErpType | null {
  for (const erp of PROFILES) {
    try {
      mapColumns(row, erp);
      return erp;
    } catch (error) {
      if (error instanceof LedgerError && error.code === "MAPPING_INCOMPLETE") continue;
      throw error;
    }
  }
  return null;
}

/** Pick the sheet that looks like an aging. The rules never run here. */
export function chooseTable(sheets: string[][][]): string[][] {
  for (const sheet of sheets) {
    const limit = Math.min(sheet.length, 25);
    for (let i = 0; i < limit; i += 1) {
      if (rowMaps(sheet[i] ?? [])) return sheet;
    }
  }
  const fallback = sheets.find((sheet) => sheet.length > 1);
  if (!fallback) throw new LedgerError("BAD_XLSX", "Workbook has no sheets");
  return fallback;
}
