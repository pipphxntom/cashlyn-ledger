import { createServerFn } from "@tanstack/react-start";
import type { ColumnMap, LogicalField } from "./mapping.ts";
import type { BlockedRead, LocalRead } from "./ingest.ts";

const FIELDS: LogicalField[] = [
  "external_id",
  "customer_external_id",
  "customer_name",
  "amount",
  "currency",
  "invoice_date",
  "due_date",
  "status",
  "po_number",
  "gstin",
  "branch",
  "dispute",
  "contact",
  "last_action",
  "credit_days",
];

const MAX_ROWS = 8_000;
const MAX_COLS = 40;
const MAX_CELL = 180;

export const paidRead = createServerFn({ method: "POST" })
  .validator((input: {
    table: string[][];
    headerIndex: number;
    map: Partial<Record<LogicalField, number>>;
    clientName: string;
    asOf: string;
    standardTermsDays: number;
    topAccounts: string[];
    revenueInr: number | null;
    periodDays: number;
  }) => {
    if (!input || !Array.isArray(input.table) || input.table.length < 2 || input.table.length > MAX_ROWS) {
      throw new Error("That aging is too large for one read, or it is empty.");
    }
    const table: string[][] = [];
    for (const row of input.table) {
      if (!Array.isArray(row) || row.length > MAX_COLS) throw new Error("That file could not be read.");
      const line: string[] = [];
      for (const cell of row) {
        const text = String(cell ?? "");
        if (text.length > MAX_CELL) throw new Error("That file could not be read.");
        line.push(text);
      }
      table.push(line);
    }
    const headerIndex = Number(input.headerIndex);
    if (!Number.isInteger(headerIndex) || headerIndex < 0 || headerIndex >= table.length - 1) {
      throw new Error("That file could not be read.");
    }
    const asOf = String(input.asOf ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error("The as-of date needs to be a real date.");
    const days = Number(input.standardTermsDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error("Pick a credit period between 1 and 365 days.");
    const map: ColumnMap = {};
    const rawMap = input.map ?? {};
    for (const field of FIELDS) {
      if (rawMap[field] === undefined) continue;
      const index = Number(rawMap[field]);
      if (!Number.isInteger(index) || index < 0 || index >= MAX_COLS) throw new Error("The column map is not valid.");
      map[field] = index;
    }
    const tops = Array.isArray(input.topAccounts) ? input.topAccounts.map((item) => String(item).slice(0, 80)).slice(0, 50) : [];
    const revenue = Number(input.revenueInr);
    const period = Number(input.periodDays);
    return {
      table,
      headerIndex,
      map,
      clientName: String(input.clientName ?? "").trim().slice(0, 120) || "Your company",
      asOf,
      standardTermsDays: days,
      topAccounts: tops,
      revenueInr: Number.isFinite(revenue) && revenue > 0 ? revenue : null,
      periodDays: Number.isFinite(period) && period > 0 ? Math.min(period, 3660) : 365,
    };
  })
  .handler(async ({ data }): Promise<LocalRead | BlockedRead> => {
    const { requireActiveSeat } = await import("./phone-auth.ts");
    await requireActiveSeat();
    const { assembleRead } = await import("./assemble.ts");
    return assembleRead(data);
  });
