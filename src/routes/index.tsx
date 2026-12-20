import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ClientColumn } from "@/components/cashlyn/clients";
import { MapStep } from "@/components/cashlyn/map-step";
import { OperatorDesk } from "@/components/cashlyn/desk";
import { Readout } from "@/components/cashlyn/readout";
import { Report } from "@/components/cashlyn/report";
import { parseCsv } from "@/lib/ledger/csv";
import { rememberFunnel } from "@/lib/ledger/funnel";
import {
  findHeaderIndex,
  headerSignature,
  mapFromLabels,
  publicHeadline,
  refuseWrongFile,
  suggestColumns,
  type BlockedRead,
  type BucketName,
  type LocalRead,
} from "@/lib/ledger/ingest";
import type { LogicalField } from "@/lib/ledger/mapping";
import { paidRead } from "@/lib/ledger/paid-read";
import { SAMPLE_BOOK, acceptUpload, type PublicBook } from "@/lib/ledger/preview-public";
import { chooseTable } from "@/lib/ledger/sheets";
import { currentAccount, requestPlan, signOutSeat } from "@/lib/ledger/phone-auth";
import { seatIsOpen, maskPhone, type Seat } from "@/lib/ledger/phone";

export const Route = createFileRoute("/")({
  component: Home,
});

const TEMPLATE = "cashlyn-map:";

function lockedBook(input: {
  clientName: string;
  asOf: string;
  terms: number;
  trappedCr: number;
  pctOfAr: number;
}): PublicBook {
  const zero = { amount_inr_cr: 0, pct: 0 };
  return {
    clientName: input.clientName,
    asOf: input.asOf,
    erpType: "excel",
    standardTermsDays: input.terms,
    trappedCr: input.trappedCr,
    pctOfAr: input.pctOfAr,
    daysOfWc: 0,
    byCause: { process: zero, power: zero, terms: zero, distress: zero, unknown: zero },
    byEntity: [],
    topSubcauses: [],
    cashMap: { d30: 0, d60: 0, d90: 0 },
    quickWins: [],
    notes: [],
  };
}

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [hot, setHot] = useState(false);
  const [error, setError] = useState("");
  const [table, setTable] = useState<string[][] | null>(null);
  const [headerIndex, setHeaderIndex] = useState(0);
  const [labels, setLabels] = useState<Partial<Record<LogicalField, string>>>({});
  const [remembered, setRemembered] = useState(false);
  const [name, setName] = useState("");
  const [terms, setTerms] = useState(45);
  const [customTerms, setCustomTerms] = useState(false);
  const [asOf, setAsOf] = useState(todayIso);
  const [revenue, setRevenue] = useState("");
  const [periodDays, setPeriodDays] = useState("365");
  const [tops, setTops] = useState("");
  const [read, setRead] = useState<LocalRead | null>(null);
  const [blocked, setBlocked] = useState<BlockedRead | null>(null);
  const [filter, setFilter] = useState<{ bucket?: BucketName; party?: string } | null>(null);
  const [previous, setPrevious] = useState<string[]>([]);
  const [sample, setSample] = useState(true);
  const [seat, setSeat] = useState<Seat | null | "loading">("loading");

  useEffect(() => {
    currentAccount()
      .then((row) => setSeat(row))
      .catch(() => setSeat(null));
  }, []);

  const headers = table?.[headerIndex] ?? [];

  function openTable(next: string[][], label: string) {
    const headerAt = findHeaderIndex(next);
    const header = next[headerAt] ?? [];
    const wrong = refuseWrongFile(header);
    if (wrong) {
      setError(wrong);
      setTable(null);
      return;
    }
    const suggested = Object.fromEntries(suggestColumns(header).map((field) => [field.field, field.column]));
    let saved: Partial<Record<LogicalField, string>> | null = null;
    try {
      const raw = localStorage.getItem(TEMPLATE + headerSignature(header));
      saved = raw ? (JSON.parse(raw) as Partial<Record<LogicalField, string>>) : null;
    } catch {
      saved = null;
    }
    setTable(next);
    setHeaderIndex(headerAt);
    setLabels(saved ?? suggested);
    setRemembered(Boolean(saved));
    setFileName(label);
    setRead(null);
    setBlocked(null);
    setFilter(null);
    setSample(false);
    setError("");
    if (!name) setName(label.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  }

  async function takeFile(file: File | null) {
    if (!file) return;
    const accepted = acceptUpload(file.name, file.size);
    if (!accepted.ok) {
      setError(accepted.message);
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Keep the file under 8 MB.");
      return;
    }
    rememberFunnel("upload_started");
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".xls") && !lower.endsWith(".xlsx")) {
        setError("Save that workbook as .xlsx. The old .xls format is not read.");
        return;
      }
      let next: string[][];
      if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
        next = parseCsv(await file.text());
      } else {
        const { parseXlsxSheets } = await import("@/lib/ledger/xlsx");
        const bytes = new Uint8Array(await file.arrayBuffer());
        next = chooseTable(await parseXlsxSheets(bytes));
      }
      openTable(next, file.name);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not read that file.";
      setError(/password|encrypt/i.test(message) ? "This workbook is protected. Remove the password and try again." : message);
    }
  }

  async function loadSample() {
    const response = await fetch("/sample-bills-receivable.csv");
    openTable(parseCsv(await response.text()), "Sample bills receivable");
    setName("Sample Traders");
  }

  async function confirm() {
    if (!table || seat === "loading" || seat === null) return;
    rememberFunnel("mapping_confirmed");
    try {
      localStorage.setItem(TEMPLATE + headerSignature(headers), JSON.stringify(labels));
    } catch {
      // The map still applies for this read.
    }
    const revenueInr = Number(revenue.replace(/,/g, ""));
    const map = mapFromLabels(headers, labels);
    let head: ReturnType<typeof publicHeadline>;
    try {
      head = publicHeadline({ table, headerIndex, map, asOf });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read that file.");
      return;
    }
    if (!head.ok) {
      rememberFunnel("reconciliation_blocked");
      setBlocked(head);
      setRead(null);
      return;
    }
    if (head.reconcile.status === "matched") rememberFunnel("reconciliation_passed");
    rememberFunnel("headline_viewed");
    const planOpen = seatIsOpen(seat.plan);
    if (!planOpen) {
      setPrevious([]);
      setRead({
        ok: true,
        book: lockedBook({
          clientName: name || fileName || "Your company",
          asOf,
          terms,
          trappedCr: head.trappedCr,
          pctOfAr: head.pctOfAr,
        }),
        reconcile: head.reconcile,
        rows: [],
        buckets: [],
        parties: [],
        dso: null,
        blindSpots: [],
        warnings: head.warnings,
      });
      setBlocked(null);
      setFilter(null);
      window.setTimeout(() => document.getElementById("sheet")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
      return;
    }
    try {
      const full = await paidRead({
        data: {
          table,
          headerIndex,
          map,
          clientName: name || fileName || "Your company",
          asOf,
          standardTermsDays: terms,
          topAccounts: tops.split(/[\n,]/).map((part) => part.trim()).filter(Boolean),
          revenueInr: Number.isFinite(revenueInr) && revenueInr > 0 ? revenueInr : null,
          periodDays: Number(periodDays) || 365,
        },
      });
      if (!full.ok) {
        rememberFunnel("reconciliation_blocked");
        setBlocked(full);
        setRead(null);
        return;
      }
      setPrevious(read ? [...new Set(read.rows.filter((row) => row.overdue).map((row) => row.partyKey))] : previous);
      setRead(full);
      setBlocked(null);
      setFilter(null);
      window.setTimeout(() => document.getElementById("sheet")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open the paid read.");
    }
  }

  function forget() {
    setTable(null);
    setRead(null);
    setBlocked(null);
    setFilter(null);
    setLabels({});
    setFileName("");
    setSample(true);
  }

  const chronic =
    read === null
      ? []
      : read.parties.filter((party) => previous.includes(party.key) && previous.length > 0).map((party) => party.name);
  const paid = seat !== "loading" && seat !== null && seatIsOpen(seat.plan);

  if (seat === "loading") {
    return (
      <main className="grid min-h-screen place-items-center bg-ink text-stone">
        <p>Opening your seat…</p>
      </main>
    );
  }
  if (!seat) return <Navigate to="/login" />;

  return (
    <div className="relative min-h-screen bg-ink text-cream">
      <div className="grain pointer-events-none absolute inset-0" />
      <header className="no-print relative mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:h-20 sm:px-8">
        <a href="#top" className="flex items-center gap-2.5">
          <img src="/cashlyn-mark.png" alt="" width={40} height={40} className="h-10 w-10" />
          <span className="text-base font-medium tracking-tight">Cashlyn</span>
        </a>
        <div className="flex items-center gap-3">
          <a href="#read" className="rounded-full bg-cream px-4 py-2.5 text-sm font-medium text-ink hover:bg-white">
            Read a book
          </a>
          <button
            type="button"
            onClick={() => {
              void signOutSeat().then(() => {
                window.location.href = "/login";
              });
            }}
            className="text-sm text-stone"
          >
            Sign out
          </button>
        </div>
      </header>

      <main id="top" className="relative mx-auto max-w-5xl px-5 pb-24 sm:px-8">
        <section className="no-print mx-auto max-w-3xl pt-10 text-center sm:pt-16">
          <p className="eyebrow">Order-to-cash for the mid-market</p>
          <h1 className="display mx-auto mt-5 text-cream">
            See the cash <em className="font-serif font-normal italic">trapped</em> in the aging
          </h1>
          <p className="mt-2 text-sm text-stone">
            {seat.name} · {maskPhone(seat.phone)} · {paid ? "Paid seat. The full read is open." : "Free seat. The number is open. The rest is not."}
          </p>
          {seat.owner ? (
            <OperatorDesk
              onMarked={(phone, plan) => {
                if (phone === seat.phone) setSeat({ ...seat, plan });
              }}
            />
          ) : null}
        </section>

        <section id="read" className="no-print card mx-auto mt-12 max-w-xl px-5 py-6 sm:px-8 sm:py-8">
          <p className="text-lg text-cream">Start with the file.</p>
          <p className="mt-1 text-sm leading-relaxed text-stone">
            Zoho, Tally, Busy, SAP, or the aging workbook. Parsed here. Not uploaded.
          </p>
          <div
            className={`relative mt-5 rounded-2xl border border-dashed px-4 py-6 text-center ${hot ? "border-gold" : "border-line-strong"}`}
            onDragOver={(event) => {
              event.preventDefault();
              setHot(true);
            }}
            onDragLeave={() => setHot(false)}
            onDrop={(event) => {
              event.preventDefault();
              setHot(false);
              void takeFile(event.dataTransfer.files?.[0] ?? null);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.txt,.xlsx,.xls,text/csv"
              className="absolute h-px w-px opacity-0"
              onChange={(event) => {
                void takeFile(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-full bg-cream px-5 py-3 text-sm font-medium text-ink hover:bg-white"
            >
              {fileName ? "Choose a different file" : "Choose the export"}
            </button>
            <p className="mt-3 text-cream">{fileName || "or drop it here"}</p>
          </div>
          <button type="button" onClick={() => void loadSample()} className="mt-4 text-sm text-stone underline-offset-4 hover:text-cream hover:underline">
            No file yet — try a sample bills-receivable export
          </button>
          <p className="mt-4 text-sm text-stone">
            <Link to="/privacy" className="underline-offset-4 hover:text-cream hover:underline">
              Your data never leaves this machine.
            </Link>
          </p>
          {error ? <p className="mt-4 text-sm text-gold">{error}</p> : null}
        </section>

        {table && !read && !blocked ? (
          <div className="no-print">
            <MapStep
              headers={headers.filter(Boolean)}
              labels={labels}
              remembered={remembered}
              asOf={asOf}
              terms={terms}
              customTerms={customTerms}
              revenue={revenue}
              periodDays={periodDays}
              onLabel={(field, column) => setLabels((current) => ({ ...current, [field]: column }))}
              onAsOf={setAsOf}
              onTerms={(days, custom) => {
                setCustomTerms(custom);
                setTerms(days);
              }}
              onRevenue={setRevenue}
              onPeriod={setPeriodDays}
              onConfirm={confirm}
            />
            <label className="mx-auto mt-4 block max-w-xl text-sm text-stone">
              Names that pay when they feel like it, one per line. Optional.
              <textarea
                value={tops}
                onChange={(event) => setTops(event.target.value)}
                rows={2}
                className="mt-2 w-full rounded-2xl border border-line bg-ink px-4 py-3 text-cream outline-none focus:border-gold"
              />
            </label>
          </div>
        ) : null}

        {blocked ? (
          <section className="no-print mx-auto mt-10 max-w-xl">
            <p className="text-lg leading-snug text-gold">{blocked.reconcile.message}</p>
            <ul className="mt-4 space-y-1 text-sm text-stone">
              {blocked.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
            <button type="button" onClick={forget} className="mt-4 text-sm text-stone">
              Forget this read
            </button>
          </section>
        ) : null}

        <div id="sheet">
          {read && paid ? (
            <Readout
              read={read}
              filter={filter}
              chronic={chronic}
              onFilter={setFilter}
              onPrint={() => {
                rememberFunnel("report_downloaded");
                window.print();
              }}
              onForget={forget}
            />
          ) : null}
          <section className="mt-16 sm:mt-20">
            {read ? (
              <Report
                book={read.book}
                kicker={paid ? (read.reconcile.status === "matched" ? "Tied to the file" : "Not tied to a grand total") : "Your book, locked"}
                open={paid}
                onBook={() => {
                  rememberFunnel("call_booked");
                  void requestPlan();
                }}
              />
            ) : !table && !blocked ? (
              <Report book={SAMPLE_BOOK} kicker="A sample book" open={paid} onBook={() => rememberFunnel("call_booked")} />
            ) : null}
          </section>
        </div>

        <div className="mt-20 sm:mt-24">
          <ClientColumn />
        </div>

        <section className="no-print mx-auto mt-20 grid max-w-3xl gap-10 sm:grid-cols-3">
          {(
            [
              ["01", "From the file", "Buckets, concentration, the total. Click a number and the rows are under it."],
              ["02", "Needs a column", "A missing PO, a bad contact, a dispute. Only if you mapped that column."],
              ["03", "Not in an aging", "Who was chased, and why they stalled. That is the paid diagnostic."],
            ] as const
          ).map(([n, title, body]) => (
            <div key={n}>
              <p className="font-mono text-sm text-gold">{n}</p>
              <h3 className="mt-3 text-xl tracking-tight">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone">{body}</p>
            </div>
          ))}
        </section>

        <footer className="no-print mx-auto mt-20 max-w-3xl border-t border-line pt-6 text-sm text-stone">
          Cashlyn. {sample ? "The sample below is not your book." : "This read is on this machine only."}
        </footer>
      </main>
    </div>
  );
}
