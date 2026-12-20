import { useState } from "react";
import { listSeatRequests, setSeatPlan, type SeatAsk } from "@/lib/ledger/phone-auth";
import { maskPhone, type Plan } from "@/lib/ledger/phone";

function fault(caught: unknown): string {
  return caught instanceof Error && caught.message ? caught.message : "Could not update that seat.";
}

export function OperatorDesk({ onMarked }: { onMarked?: (phone: string, plan: Plan) => void }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [asks, setAsks] = useState<SeatAsk[]>([]);
  const [busy, setBusy] = useState(false);

  async function load() {
    setAsks(await listSeatRequests());
  }

  async function mark(plan: Plan, target = phone) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const result = await setSeatPlan({ data: { phone: target, plan } });
      setNote(`${maskPhone(result.phone)} is ${result.plan === "active" ? "paid" : "free"}. They see it on the next load.`);
      onMarked?.(result.phone, result.plan);
      if (target === phone) setPhone("");
      await load();
    } catch (caught) {
      setError(fault(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <p className="mt-4 text-center">
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            void load().catch(() => setAsks([]));
          }}
          className="text-sm text-stone underline-offset-4 hover:text-cream hover:underline"
        >
          Operator desk
        </button>
      </p>
    );
  }

  return (
    <section className="card mx-auto mt-8 max-w-xl px-5 py-6 text-left sm:px-8">
      <p className="eyebrow">Operator</p>
      <h2 className="mt-3 text-2xl tracking-tight">Who has paid</h2>
      <p className="mt-2 text-sm leading-relaxed text-stone">
        A paid seat is this column, not a button the visitor can press. After the invoice clears, mark their number.
        Signing up never does this by itself.
      </p>
      <label className="mt-5 block text-sm text-stone">
        Mobile number
        <input
          inputMode="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="98765 43210"
          className="mt-2 w-full rounded-2xl border border-line bg-ink px-4 py-3 text-base text-cream outline-none focus:border-gold"
        />
      </label>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          disabled={busy}
          onClick={() => void mark("active")}
          className="rounded-full bg-gold px-5 py-3 text-sm font-medium text-ink hover:bg-gold-2 disabled:opacity-60"
        >
          Mark paid
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void mark("free")}
          className="rounded-full border border-line-strong px-5 py-3 text-sm text-cream disabled:opacity-60"
        >
          Mark free
        </button>
      </div>
      {note ? <p className="mt-4 text-sm text-gold">{note}</p> : null}
      {error ? <p className="mt-4 text-sm text-gold">{error}</p> : null}
      {asks.length > 0 ? (
        <ul className="mt-6 space-y-3 border-t border-line pt-4">
          {asks.map((ask) => (
            <li key={`${ask.phone}-${ask.at}`} className="flex items-center justify-between gap-3 text-sm">
              <span>
                <span className="text-cream">{ask.name || maskPhone(ask.phone)}</span>
                <span className="text-stone"> · {maskPhone(ask.phone)} · {ask.plan === "active" ? "paid" : "asked"}</span>
              </span>
              {ask.plan === "free" ? (
                <button type="button" disabled={busy} onClick={() => void mark("active", ask.phone)} className="text-gold">
                  Mark paid
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-sm text-stone">No one has asked for the seat in the last list.</p>
      )}
    </section>
  );
}
