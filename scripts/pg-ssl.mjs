// @ts-check
/**
 * Supabase URLs ship `sslmode=require`. Current node-postgres treats that as
 * verify-full, and the parsed connection string overwrites any `ssl` option
 * passed to `Pool`. Their pooler chain is not in Node's trust store, so the
 * handshake dies with SELF_SIGNED_CERT_IN_CHAIN. `sslmode=no-verify` still
 * encrypts; it does not check that chain.
 * @param {string} connectionString
 */
export function withSupabaseSsl(connectionString) {
  if (!/supabase\.(co|com)/i.test(connectionString)) return connectionString;
  if (/[?&]sslmode=/i.test(connectionString)) {
    return connectionString.replace(/sslmode=[^&]*/i, "sslmode=no-verify");
  }
  const joiner = connectionString.includes("?") ? "&" : "?";
  return `${connectionString}${joiner}sslmode=no-verify`;
}
