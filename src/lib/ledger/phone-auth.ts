import { createServerFn } from "@tanstack/react-start";
import {
  hashesMatch,
  normalizePhone,
  otpAllowed,
  parseOwnerList,
  revealCodeInPreview,
  seatIsOpen,
  sixDigits,
  isLiveSite,
  globalOtpAllowed,
  ipOtpAllowed,
  type Plan,
  type Seat,
} from "./phone.ts";

const SESSION = "cashlyn_session";
const TICKET = "cashlyn_signup";

function pepper(): string {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (secret) return secret;
  if (liveSite()) throw new Error("Sign-in is not finished on this site yet.");
  const slot = globalThis as { __cashlynPepper?: string };
  if (!slot.__cashlynPepper) slot.__cashlynPepper = crypto.randomUUID();
  return slot.__cashlynPepper;
}

function liveSite(): boolean {
  return isLiveSite({
    projectId: process.env.GROK_PROJECT_ID,
    vercel: process.env.VERCEL,
    nodeEnv: process.env.NODE_ENV,
  });
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function codeHash(phone: string, code: string): Promise<string> {
  return sha256(`${pepper()}:${phone}:${code}`);
}

function smsConfigured(): boolean {
  const twilio = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
  const msg91 = Boolean(process.env.MSG91_AUTHKEY && process.env.MSG91_TEMPLATE_ID);
  return twilio || msg91;
}

function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function otpConfigured(): boolean {
  return smsConfigured() || emailConfigured();
}

function stripQuotes(value: string): string {
  return value.trim().replace(/^["']|["']$/g, "");
}

async function sendEmail(to: string, code: string): Promise<void> {
  const key = stripQuotes(process.env.RESEND_API_KEY ?? "");
  if (!key) throw new Error("Email is not connected on this site yet.");
  const from = stripQuotes(process.env.RESEND_FROM ?? "") || "Cashlyn <onboarding@resend.dev>";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Your Cashlyn sign-in code",
      text: `Cashlyn: ${code} is your sign-in code. It expires in 10 minutes. Do not share it.`,
    }),
  });
  if (response.ok) return;
  const body = (await response.json().catch(() => null)) as { message?: string; name?: string } | null;
  const detail = (body?.message ?? "").slice(0, 240);
  console.error("[otp] resend rejected", response.status, body?.name ?? "", detail);
  if (response.status === 401) throw new Error("The email key was rejected. Check RESEND_API_KEY.");
  if (/only send testing emails/i.test(detail) || /verify a domain/i.test(detail)) {
    throw new Error(
      "Resend's test sender only delivers to the inbox that owns the API key. Verify a domain in Resend, then set RESEND_FROM to an address on that domain.",
    );
  }
  throw new Error(detail || "The email did not send. Check the address and try again.");
}

function owners(): string[] {
  return parseOwnerList(process.env.CASHLYN_OWNER_PHONES);
}

async function sendSms(phone: string, code: string): Promise<void> {
  const body = `Cashlyn: ${code} is your sign-in code. It expires in 10 minutes. Do not share it.`;
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
    const form = new URLSearchParams({ To: phone, From: process.env.TWILIO_FROM, Body: body });
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    if (!response.ok) throw new Error("The text did not send. Check the number and try again.");
    return;
  }
  if (process.env.MSG91_AUTHKEY && process.env.MSG91_TEMPLATE_ID) {
    const response = await fetch("https://control.msg91.com/api/v5/otp", {
      method: "POST",
      headers: { authkey: process.env.MSG91_AUTHKEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        template_id: process.env.MSG91_TEMPLATE_ID,
        mobile: phone.replace("+", ""),
        otp: code,
        otp_expiry: 10,
      }),
    });
    const payload = (await response.json().catch(() => null)) as { type?: string } | null;
    if (!response.ok || payload?.type === "error") {
      throw new Error("The text did not send. Check the number and try again.");
    }
  }
}

async function cookies() {
  return import("@tanstack/react-start/server");
}

async function noStore(): Promise<void> {
  try {
    const { setResponseHeader } = await cookies();
    setResponseHeader("cache-control", "no-store");
    setResponseHeader("vary", "cookie");
  } catch {
    // The seat still has to be readable if the header helper is unavailable.
  }
}

type AccountRow = { id: string; phone: string; name: string; company: string; plan: string };

function seatFrom(row: AccountRow): Seat {
  const plan: Plan = row.plan === "active" ? "active" : "free";
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    company: row.company,
    plan,
    owner: owners().includes(row.phone),
  };
}

function duplicate(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /duplicate|unique/i.test(message);
}

async function readSeat(): Promise<Seat | null> {
  const { getCookie } = await cookies();
  const token = getCookie(SESSION);
  if (!token || token.length < 20) return null;
  const { getSql } = await import("../db.ts");
  const sql = await getSql();
  const rows = await sql<AccountRow>`
    select a.id, a.phone, a.name, a.company, a.plan
    from ledger_sessions s
    join ledger_accounts a on a.id = s.account_id
    where s.token_hash = ${await sha256(token)} and s.expires_at > now()
    limit 1
  `;
  const row = rows[0];
  return row ? seatFrom(row) : null;
}

async function startSession(accountId: string): Promise<void> {
  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const { getSql } = await import("../db.ts");
  const sql = await getSql();
  await sql`
    insert into ledger_sessions (token_hash, account_id, expires_at)
    values (${await sha256(token)}, ${accountId}, now() + interval '30 days')
  `;
  const { setCookie, getRequestProtocol } = await cookies();
  setCookie(SESSION, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: getRequestProtocol() === "https",
    maxAge: 60 * 60 * 24 * 30,
  });
}

async function requireOwner(): Promise<Seat> {
  const seat = await readSeat();
  if (!seat) throw new Error("Sign in first.");
  if (!seat.owner) throw new Error("That desk is not on this number.");
  return seat;
}

export async function requireActiveSeat(): Promise<Seat> {
  await noStore();
  const seat = await readSeat();
  if (!seat) throw new Error("Sign in first.");
  if (!seatIsOpen(seat.plan)) throw new Error("That read is not on this seat.");
  return seat;
}

export const currentAccount = createServerFn({ method: "POST" }).handler(async (): Promise<Seat | null> => {
  await noStore();
  return readSeat();
});

export const requestOtp = createServerFn({ method: "POST" })
  .validator((input: { phone: string; email?: string }) => ({
    phone: String(input.phone ?? ""),
    email: String(input.email ?? "").trim().toLowerCase(),
  }))
  .handler(async ({ data }): Promise<{ ok: true; previewCode?: string; channel?: "email" | "sms" }> => {
    await noStore();
    const phone = normalizePhone(data.phone);
    if (!phone) throw new Error("Use a mobile number. Indian numbers can be 10 digits.");
    const email = data.email;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("That email does not look right.");
    const configured = otpConfigured();
    const deployed = liveSite();
    if (!configured && !revealCodeInPreview({ smsConfigured: configured, deployed })) {
      throw new Error("Sign-in is not connected on this site yet.");
    }
    if (emailConfigured() && !email) throw new Error("Add an email so we can send the code.");
    const { getSql } = await import("../db.ts");
    const { hashIp, requestIp } = await import("./guard.ts");
    const sql = await getSql();
    const ip = await hashIp(await requestIp());
    const flood = await sql<{ n: number }>`
      select count(*)::int as n from ledger_otp where created_at > now() - interval '1 hour'
    `;
    if (!globalOtpAllowed(Number(flood[0]?.n ?? 0))) {
      throw new Error("Codes are paused for a bit. Try again shortly.");
    }
    const fromIp = await sql<{ n: number }>`
      select count(*)::int as n from ledger_otp
      where ip_hash = ${ip} and created_at > now() - interval '1 hour'
    `;
    if (ipOtpAllowed(Number(fromIp[0]?.n ?? 0)) === "ip") {
      throw new Error("Too many codes from this connection. Wait an hour.");
    }
    const recent = await sql<{ n: number; latest: number | string | null }>`
      select count(*)::int as n, extract(epoch from max(created_at)) as latest
      from ledger_otp
      where phone = ${phone} and created_at > now() - interval '1 hour'
    `;
    const count = Number(recent[0]?.n ?? 0);
    const latest = Number(recent[0]?.latest);
    const seconds = Number.isFinite(latest) ? Date.now() / 1000 - latest : null;
    const gate = otpAllowed(count, seconds);
    if (gate === "hour") throw new Error("That number has asked five times this hour. Wait, then try again.");
    if (gate === "wait") throw new Error("A code was just sent. Wait a minute before asking again.");
    const code = sixDigits();
    const id = crypto.randomUUID();
    await sql`
      insert into ledger_otp (id, phone, code_hash, expires_at, ip_hash)
      values (${id}, ${phone}, ${await codeHash(phone, code)}, now() + interval '10 minutes', ${ip})
    `;
    let channel: "email" | "sms" | undefined;
    if (emailConfigured() && email) {
      try {
        await sendEmail(email, code);
        channel = "email";
      } catch (err) {
        await sql`delete from ledger_otp where id = ${id}`;
        throw err;
      }
    } else if (smsConfigured()) {
      try {
        await sendSms(phone, code);
        channel = "sms";
      } catch (err) {
        await sql`delete from ledger_otp where id = ${id}`;
        throw err;
      }
    }
    if (revealCodeInPreview({ smsConfigured: configured, deployed })) return { ok: true, previewCode: code, channel };
    return { ok: true, channel };
  });

export const verifyOtp = createServerFn({ method: "POST" })
  .validator((input: { phone: string; code: string; email?: string }) => ({
    phone: String(input.phone ?? ""),
    code: String(input.code ?? "").replace(/\D/g, ""),
    email: String(input.email ?? "").trim().toLowerCase(),
  }))
  .handler(async ({ data }): Promise<{ status: "in"; seat: Seat } | { status: "new" }> => {
    await noStore();
    const phone = normalizePhone(data.phone);
    if (!phone) throw new Error("That number does not look right.");
    if (!/^\d{6}$/.test(data.code)) throw new Error("Enter the 6-digit code.");
    const { getSql } = await import("../db.ts");
    const sql = await getSql();
    const rows = await sql<{ id: string; code_hash: string; attempts: number }>`
      select id, code_hash, attempts
      from ledger_otp
      where phone = ${phone} and expires_at > now()
      order by created_at desc
      limit 1
    `;
    const row = rows[0];
    if (!row) throw new Error("That code has expired. Ask for a new one.");
    if (Number(row.attempts) >= 5) throw new Error("Too many tries. Ask for a new code.");
    if (!hashesMatch(row.code_hash, await codeHash(phone, data.code))) {
      await sql`update ledger_otp set attempts = attempts + 1 where id = ${row.id}`;
      throw new Error("That code is wrong.");
    }
    await sql`delete from ledger_otp where phone = ${phone}`;
    const existing = await sql<AccountRow>`
      select id, phone, name, company, plan from ledger_accounts where phone = ${phone} limit 1
    `;
    const account = existing[0];
    if (account) {
      await startSession(account.id);
      return { status: "in", seat: seatFrom(account) };
    }
    const ticket = crypto.randomUUID().replace(/-/g, "");
    await sql`
      insert into ledger_signup_tickets (token_hash, phone, email, expires_at)
      values (${await sha256(ticket)}, ${phone}, ${data.email || null}, now() + interval '15 minutes')
    `;
    const { setCookie, getRequestProtocol } = await cookies();
    setCookie(TICKET, ticket, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: getRequestProtocol() === "https",
      maxAge: 60 * 15,
    });
    return { status: "new" };
  });

export const finishSignup = createServerFn({ method: "POST" })
  .validator((input: { name: string; company?: string }) => ({
    name: String(input.name ?? "").trim().slice(0, 80),
    company: String(input.company ?? "").trim().slice(0, 80),
  }))
  .handler(async ({ data }): Promise<Seat> => {
    await noStore();
    if (data.name.length < 2) throw new Error("Tell us what to call you.");
    const { getCookie, setCookie, getRequestProtocol } = await cookies();
    const ticket = getCookie(TICKET);
    if (!ticket) throw new Error("The code step expired. Start again.");
    const { getSql } = await import("../db.ts");
    const sql = await getSql();
    const tickets = await sql<{ phone: string; email: string | null }>`
      select phone, email from ledger_signup_tickets
      where token_hash = ${await sha256(ticket)} and expires_at > now()
      limit 1
    `;
    const phone = tickets[0]?.phone;
    const email = tickets[0]?.email ?? null;
    if (!phone) throw new Error("The code step expired. Start again.");
    const id = crypto.randomUUID();
    try {
      await sql`
        insert into ledger_accounts (id, phone, name, company, plan, plan_since, email)
        values (${id}, ${phone}, ${data.name}, ${data.company}, 'free', now(), ${email})
      `;
    } catch (err) {
      if (!duplicate(err)) throw err;
      const existing = await sql<AccountRow>`
        select id, phone, name, company, plan from ledger_accounts where phone = ${phone} limit 1
      `;
      const account = existing[0];
      if (!account) throw err;
      await sql`delete from ledger_signup_tickets where token_hash = ${await sha256(ticket)}`;
      setCookie(TICKET, "", {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: getRequestProtocol() === "https",
        maxAge: 0,
      });
      await startSession(account.id);
      return seatFrom(account);
    }
    await sql`delete from ledger_signup_tickets where token_hash = ${await sha256(ticket)}`;
    setCookie(TICKET, "", {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: getRequestProtocol() === "https",
      maxAge: 0,
    });
    await startSession(id);
    return { id, phone, name: data.name, company: data.company, plan: "free", owner: owners().includes(phone) };
  });

export const signOutSeat = createServerFn({ method: "POST" }).handler(async () => {
  await noStore();
  const { getCookie, setCookie, getRequestProtocol } = await cookies();
  const token = getCookie(SESSION);
  if (token) {
    const { getSql } = await import("../db.ts");
    const sql = await getSql();
    await sql`delete from ledger_sessions where token_hash = ${await sha256(token)}`;
  }
  setCookie(SESSION, "", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: getRequestProtocol() === "https",
    maxAge: 0,
  });
  return { ok: true as const };
});

export const requestPlan = createServerFn({ method: "POST" }).handler(async () => {
  await noStore();
  const seat = await readSeat();
  if (!seat) throw new Error("Sign in first.");
  if (seat.plan === "active") return { ok: true as const, already: true };
  const { getSql } = await import("../db.ts");
  const sql = await getSql();
  await sql`
    insert into ledger_plan_requests (id, account_id)
    select ${crypto.randomUUID()}, ${seat.id}
    where not exists (
      select 1 from ledger_plan_requests
      where account_id = ${seat.id} and created_at > now() - interval '1 day'
    )
  `;
  return { ok: true as const, already: false };
});

export type SeatAsk = {
  phone: string;
  name: string;
  company: string;
  plan: Plan;
  at: string;
};

export const listSeatRequests = createServerFn({ method: "POST" }).handler(async (): Promise<SeatAsk[]> => {
  await noStore();
  await requireOwner();
  const { getSql } = await import("../db.ts");
  const sql = await getSql();
  const rows = await sql<{ phone: string; name: string; company: string; plan: string; at: string }>`
    select a.phone, a.name, a.company, a.plan, r.created_at::text as at
    from ledger_plan_requests r
    join ledger_accounts a on a.id = r.account_id
    order by r.created_at desc
    limit 12
  `;
  return rows.map((row) => ({
    phone: row.phone,
    name: row.name,
    company: row.company,
    plan: row.plan === "active" ? "active" : "free",
    at: String(row.at),
  }));
});

export const setSeatPlan = createServerFn({ method: "POST" })
  .validator((input: { phone: string; plan: string }) => {
    const phone = normalizePhone(String(input?.phone ?? ""));
    const plan = input?.plan === "active" || input?.plan === "free" ? input.plan : null;
    if (!phone || !plan) throw new Error("Need a mobile number and a plan.");
    return { phone, plan };
  })
  .handler(async ({ data }): Promise<{ phone: string; plan: Plan }> => {
    await noStore();
    await requireOwner();
    const { getSql } = await import("../db.ts");
    const sql = await getSql();
    const rows = await sql<{ phone: string; plan: string }>`
      update ledger_accounts
      set plan = ${data.plan}, plan_since = now()
      where phone = ${data.phone}
      returning phone, plan
    `;
    const row = rows[0];
    if (!row) throw new Error("No seat on that number yet. They have to sign up first.");
    return { phone: row.phone, plan: row.plan === "active" ? "active" : "free" };
  });
