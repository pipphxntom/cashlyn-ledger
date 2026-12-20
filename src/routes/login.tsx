import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ClientColumn } from "@/components/cashlyn/clients";
import { currentAccount, finishSignup, requestOtp, verifyOtp } from "@/lib/ledger/phone-auth";

export const Route = createFileRoute("/login")({
  component: Login,
});

function fault(caught: unknown, fallback: string): string {
  return caught instanceof Error && caught.message ? caught.message : fallback;
}

function Login() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<"phone" | "code" | "name">("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const lock = useRef(false);

  useEffect(() => {
    let live = true;
    currentAccount()
      .then(async (seat) => {
        if (!live) return;
        if (seat) await navigate({ to: "/" });
        else setReady(true);
      })
      .catch(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [navigate]);

  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setInterval(() => setWait((left) => Math.max(0, left - 1)), 1000);
    return () => window.clearInterval(id);
  }, [wait]);

  async function send() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const seat = await currentAccount();
      if (seat) {
        await navigate({ to: "/" });
        return;
      }
      const result = await requestOtp({ data: { phone, email } });
      setPreviewCode(result.previewCode ?? "");
      setWait(45);
      setStep("code");
    } catch (caught) {
      setError(fault(caught, "Could not send the code."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function check(next = code) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await verifyOtp({ data: { phone, code: next, email } });
      if (result.status === "in") {
        await navigate({ to: "/" });
        return;
      }
      setStep("name");
    } catch (caught) {
      setError(fault(caught, "That code did not work."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function create() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await finishSignup({ data: { name, company } });
      await navigate({ to: "/" });
    } catch (caught) {
      setError(fault(caught, "Could not open the seat."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink text-stone">
        <p>Opening your seat…</p>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen bg-ink text-cream">
      <div className="grain pointer-events-none absolute inset-0" />
      <div className="relative mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-16">
        <div className="mb-10 flex items-center gap-2.5">
          <img src="/cashlyn-mark.png" alt="" width={40} height={40} className="h-10 w-10" />
          <span className="text-base font-medium tracking-tight">Cashlyn</span>
        </div>
        <p className="eyebrow">Your seat</p>
        <h1 className="mt-3 text-4xl tracking-tight">
          {step === "name" ? "What should we call you" : step === "code" ? "Enter the code" : "Sign in"}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-stone">
          {step === "phone"
            ? "New or returning, it is the same door. We email a 6-digit code. A paid seat is remembered on this number."
            : step === "code"
              ? "It expires in 10 minutes. Six digits, then you are in."
              : "This number is new. The seat starts free. Paying is what opens the full read."}
        </p>

        {step === "phone" ? (
          <form
            className="mt-8 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void send();
            }}
          >
            <label className="block">
              <span className="text-sm text-stone">Mobile number</span>
              <input
                inputMode="tel"
                autoComplete="tel"
                autoFocus
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="98765 43210"
                className="mt-2 w-full rounded-2xl border border-line bg-ink px-4 py-3 text-lg text-cream outline-none focus:border-gold"
              />
            </label>
            <label className="block">
              <span className="text-sm text-stone">Email</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@company.com"
                className="mt-2 w-full rounded-2xl border border-line bg-ink px-4 py-3 text-lg text-cream outline-none focus:border-gold"
              />
            </label>
            <p className="text-sm text-stone">An Indian mobile can be 10 digits. We add +91. The code goes to the email.</p>
            {error ? <p className="mt-4 text-sm text-gold">{error}</p> : null}
            <button
              type="submit"
              disabled={busy}
              className="mt-6 w-full rounded-full bg-gold px-5 py-3.5 text-base font-medium text-ink hover:bg-gold-2 disabled:opacity-60"
            >
              {busy ? "Sending…" : "Email me the code"}
            </button>
          </form>
        ) : null}

        {step === "code" ? (
          <form
            className="mt-8"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void check();
            }}
          >
            <label className="block">
              <span className="text-sm text-stone">6-digit code</span>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={code}
                onChange={(event) => {
                  const next = event.target.value.replace(/\D/g, "").slice(0, 6);
                  setCode(next);
                  if (next.length === 6 && !busy) void check(next);
                }}
                placeholder="••••••"
                className="mt-2 w-full rounded-2xl border border-line bg-ink px-4 py-3 font-mono text-2xl tracking-[0.3em] text-cream outline-none focus:border-gold"
              />
            </label>
            {previewCode ? (
              <p className="mt-3 text-sm leading-relaxed text-gold">
                No text line is connected in this preview, so the code is {previewCode}. On the live site it is only
                sent by SMS and never shown here.
              </p>
            ) : (
              <p className="mt-3 text-sm text-stone">Sent to {email || phone}.</p>
            )}
            {error ? <p className="mt-4 text-sm text-gold">{error}</p> : null}
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="mt-6 w-full rounded-full bg-gold px-5 py-3.5 text-base font-medium text-ink hover:bg-gold-2 disabled:opacity-60"
            >
              {busy ? "Checking…" : "Continue"}
            </button>
            <button
              type="button"
              disabled={busy || wait > 0}
              onClick={() => void send()}
              className="mt-4 text-sm text-stone disabled:opacity-60"
            >
              {wait > 0 ? `Email it again in ${wait}s` : "Email it again"}
            </button>
          </form>
        ) : null}

        {step === "name" ? (
          <form
            className="mt-8"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void create();
            }}
          >
            <div className="space-y-4">
              <label className="block">
                <span className="text-sm text-stone">Your name</span>
                <input
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  className="mt-2 w-full rounded-2xl border border-line bg-ink px-4 py-3 text-cream outline-none focus:border-gold"
                />
              </label>
              <label className="block">
                <span className="text-sm text-stone">Company, if you want it on the seat</span>
                <input
                  value={company}
                  onChange={(event) => setCompany(event.target.value)}
                  placeholder="Optional"
                  className="mt-2 w-full rounded-2xl border border-line bg-ink px-4 py-3 text-cream outline-none focus:border-gold"
                />
              </label>
            </div>
            {error ? <p className="mt-4 text-sm text-gold">{error}</p> : null}
            <button
              type="submit"
              disabled={busy}
              className="mt-6 w-full rounded-full bg-gold px-5 py-3.5 text-base font-medium text-ink hover:bg-gold-2 disabled:opacity-60"
            >
              {busy ? "Opening…" : "Open my seat"}
            </button>
          </form>
        ) : null}

        {step !== "phone" ? (
          <button
            type="button"
            onClick={() => {
              setStep("phone");
              setCode("");
              setPreviewCode("");
              setError("");
              setWait(0);
            }}
            className="mt-4 text-sm text-stone"
          >
            Use a different number
          </button>
        ) : null}
      </div>
      <div className="relative mx-auto max-w-5xl px-5 pt-2 pb-24 sm:px-8">
        <ClientColumn />
      </div>
    </main>
  );
}
