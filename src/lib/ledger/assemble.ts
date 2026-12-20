import type { ColumnMap, ErpType } from "./mapping.ts";
import { diagnoseTable } from "./read-book.ts";
import { isOpen, isOverdue } from "./rules.ts";
import { toPublicBook } from "./gate.ts";
import {
  blindSpots,
  bucketOf,
  cleanTable,
  dsoDays,
  partyKey,
  readSheet,
  reconcile,
  type BlockedRead,
  type BucketName,
  type BucketTotal,
  type DrillRow,
  type LocalRead,
  type PartyTotal,
} from "./ingest.ts";

const BUCKET_LABEL: Record<BucketName, string> = {
  current: "Not yet due",
  d30: "1–30 days",
  d60: "31–60 days",
  d90: "61–90 days",
  d90plus: "91+ days",
};

export function assembleRead(input: {
  table: string[][];
  headerIndex: number;
  map: ColumnMap;
  clientName: string;
  asOf: string;
  standardTermsDays: number;
  topAccounts: string[];
  revenueInr?: number | null;
  periodDays?: number;
}): LocalRead | BlockedRead {
  const parsed = readSheet(input.table, input.headerIndex, input.map);
  const multi = new Set(parsed.details.map((row) => row.currency)).size > 1;
  const check = reconcile(parsed.details, parsed.grandTotalMinor, parsed.currency, multi);
  if (check.status === "blocked" || check.invoiceCount === 0) {
    return {
      ok: false,
      reconcile:
        check.invoiceCount === 0 && check.status !== "blocked"
          ? { ...check, status: "blocked", message: "No open invoice with a readable date survived the read." }
          : check,
      warnings: parsed.warnings,
    };
  }
  const table = cleanTable(parsed.details, input.map);
  const result = diagnoseTable({
    erpType: "excel" satisfies ErpType,
    clientName: input.clientName,
    config: {
      standardTermsDays: input.standardTermsDays,
      topAccountExternalIds: input.topAccounts,
      asOf: input.asOf,
      multiEntity: true,
    },
    table,
    runId: "local",
  });
  const byId = new Map(result.classifications.map((row) => [row.externalId, row]));
  const rows: DrillRow[] = result.invoices.filter(isOpen).map((invoice) => {
    const found = byId.get(invoice.externalId);
    return {
      id: invoice.externalId,
      party: invoice.customerName,
      partyKey: partyKey(invoice.customerName),
      minor: invoice.sourceMinor,
      currency: invoice.currency,
      due: invoice.dueDate,
      bucket: bucketOf(invoice.dueDate, input.asOf),
      overdue: isOverdue(invoice, input.asOf),
      cause: found?.subcause ?? (isOverdue(invoice, input.asOf) ? "unclassified" : "not due"),
      evidence: found?.evidence ?? "none",
    };
  });
  const buckets: BucketTotal[] = (Object.keys(BUCKET_LABEL) as BucketName[]).map((bucket) => {
    const inBucket = rows.filter((row) => row.bucket === bucket);
    return {
      bucket,
      label: BUCKET_LABEL[bucket],
      count: inBucket.length,
      minor: inBucket.reduce((sum, row) => sum + row.minor, 0),
    };
  });
  const partyMap = new Map<string, PartyTotal>();
  for (const row of rows.filter((item) => item.overdue)) {
    const current = partyMap.get(row.partyKey) ?? { key: row.partyKey, name: row.party, count: 0, minor: 0 };
    current.count += 1;
    current.minor += row.minor;
    partyMap.set(row.partyKey, current);
  }
  const parties = [...partyMap.values()].sort((a, b) => b.minor - a.minor || a.name.localeCompare(b.name)).slice(0, 8);
  const openMinor = result.invoices.filter(isOpen).reduce((sum, invoice) => sum + invoice.amountInrPaise, 0);
  const revenueMinor = input.revenueInr && input.revenueInr > 0 ? Math.round(input.revenueInr * 100) : 0;
  return {
    ok: true,
    book: toPublicBook(result.payload),
    reconcile: check,
    rows,
    buckets,
    parties,
    dso: dsoDays(openMinor, revenueMinor, input.periodDays ?? 365),
    blindSpots: blindSpots(input.map),
    warnings: parsed.warnings,
  };
}
