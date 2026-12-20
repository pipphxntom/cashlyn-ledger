export type Plan = "free" | "active";

export type Seat = {
  id: string;
  phone: string;
  name: string;
  company: string;
  plan: Plan;
  /** True only when this number is listed as an operator. Not a paid seat by itself. */
  owner: boolean;
};

/** A paid seat sees the whole read. Everyone else stops at the number. */
export function seatIsOpen(plan: Plan): boolean {
  return plan === "active";
}

export function parseOwnerList(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(/[,;\n]+/)) {
    if (!part) continue;
    const phone = normalizePhone(part);
    if (phone && !out.includes(phone)) out.push(phone);
  }
  return out;
}

/** +91 98765 43210 → "+91 •••• 3210". Enough to confirm the seat, not to copy it. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return phone;
  const last = digits.slice(-4);
  if (digits.length > 10) return `+${digits.slice(0, digits.length - 10)} •••• ${last}`;
  return `•••• ${last}`;
}

/**
 * A public deploy must never print the code. The sandbox preview is the only
 * place that may, and only when no text provider is connected.
 */
export function isLiveSite(env: { projectId?: string; vercel?: string; nodeEnv?: string }): boolean {
  return Boolean(env.projectId?.trim()) || env.vercel === "1" || env.nodeEnv === "production";
}

export function revealCodeInPreview(input: { smsConfigured: boolean; deployed: boolean }): boolean {
  return !input.smsConfigured && !input.deployed;
}

export function ipOtpAllowed(countInHour: number): "ok" | "ip" {
  if (countInHour >= 8) return "ip";
  return "ok";
}

/** A hard ceiling so one night of scripts cannot empty a small text balance. */
export function globalOtpAllowed(countInHour: number): boolean {
  return countInHour < 40;
}

export function otpAllowed(recentCount: number, secondsSinceLast: number | null): "ok" | "wait" | "hour" {
  if (recentCount >= 5) return "hour";
  if (secondsSinceLast !== null && secondsSinceLast < 45) return "wait";
  return "ok";
}

export function hashesMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** India-first. A bare 10-digit mobile becomes +91. Anything else must already be E.164. */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim().replace(/[\s()-]/g, "");
  if (!trimmed) return null;
  const plus = trimmed.startsWith("+");
  const digits = plus ? trimmed.slice(1) : trimmed;
  if (!/^\d+$/.test(digits)) return null;
  if (!plus && digits.length === 10) {
    if (!/^[6-9]/.test(digits)) return null;
    return `+91${digits}`;
  }
  if (!plus && digits.length === 11 && digits.startsWith("0")) {
    const rest = digits.slice(1);
    if (!/^[6-9]/.test(rest)) return null;
    return `+91${rest}`;
  }
  if (!plus && digits.length === 12 && digits.startsWith("91")) {
    if (!/^[6-9]/.test(digits.slice(2))) return null;
    return `+${digits}`;
  }
  if (plus && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}

export function sixDigits(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  let n = 0;
  do {
    crypto.getRandomValues(buf);
    n = buf[0] ?? 0;
  } while (n >= limit);
  return String(n % 1_000_000).padStart(6, "0");
}
