async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function requestIp(): Promise<string> {
  const { getRequest } = await import("@tanstack/react-start/server");
  const request = getRequest();
  const real = request?.headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const parts = (request?.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return (parts.at(-1) ?? "unknown").slice(0, 64);
}

export async function hashIp(ip: string): Promise<string> {
  const secret = process.env.BETTER_AUTH_SECRET?.trim() || "preview";
  return sha256(`${secret}:${ip}`);
}
