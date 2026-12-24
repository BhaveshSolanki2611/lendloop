const encoder = new TextEncoder();

export const MAX_TIMESTAMP_SKEW_MS = 5 * 60 * 1000; // 5 minutes replay window

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Constant-time string equality check (safe in both Convex Web Crypto and Node).
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

/**
 * Sign `<timestamp>.<rawBody>` using HMAC-SHA256.
 * Header format: X-LendLoop-Signature: sha256=<hex>
 */
export async function signWebhookPayload(
  secret: string,
  timestampMs: string,
  rawBody: string
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signed = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestampMs}.${rawBody}`)
  );
  return `sha256=${toHex(new Uint8Array(signed))}`;
}

/**
 * Verify X-LendLoop-Signature and X-LendLoop-Timestamp replay window.
 */
export async function verifyWebhookSignature(args: {
  secret: string;
  timestampMs: string | null;
  signature: string | null;
  rawBody: string;
  nowMs?: number;
}): Promise<{ ok: boolean; reason?: string }> {
  const { secret, timestampMs, signature, rawBody, nowMs = Date.now() } = args;
  if (!secret) return { ok: false, reason: "Missing webhook secret." };
  if (!timestampMs || !signature) {
    return { ok: false, reason: "Missing signature or timestamp headers." };
  }
  const ts = Number(timestampMs);
  if (!Number.isFinite(ts) || Math.abs(nowMs - ts) > MAX_TIMESTAMP_SKEW_MS) {
    return { ok: false, reason: "Timestamp expired or invalid." };
  }
  const expected = await signWebhookPayload(secret, timestampMs, rawBody);
  if (!timingSafeEqualStr(expected, signature.trim())) {
    return { ok: false, reason: "Invalid HMAC signature." };
  }
  return { ok: true };
}

export function buildReminderIdempotencyKey(loanId: string, utcDate: string): string {
  return `overdue:${loanId}:${utcDate}`;
}
