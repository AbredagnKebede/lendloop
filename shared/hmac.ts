import { LIMITS } from "./text";

const encoder = new TextEncoder();

export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

export const LOAN_EVENT_FIELDS = [
  "event",
  "loanId",
  "toolName",
  "recipientEmail",
  "counterpartyName",
  "status",
  "startDate",
  "endDate",
] as const;

export const OVERDUE_FIELDS = ["nonce"] as const;

export const REMINDER_FIELDS = [
  "nonce",
  "loanId",
  "day",
  "status",
  "idempotencyKey",
] as const;

export const FAILURE_FIELDS = ["nonce", "workflow", "message", "loanId"] as const;

export type SignatureFailure =
  | "invalid_timestamp"
  | "timestamp_out_of_range"
  | "bad_signature";

export function canonicalize(fields: Record<string, string>): string {
  return Object.keys(fields)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(fields[key] ?? "")}`)
    .join("&");
}

function hexFromBuffer(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function signFields(
  secret: string,
  timestamp: string,
  fields: Record<string, string>,
): Promise<string> {
  const message = `${timestamp}.${canonicalize(fields)}`;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return hexFromBuffer(signature);
}

export function safeEqualHex(expected: string, received: string): boolean {
  const left = expected.trim().toLowerCase();
  const right = received.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(left) || !/^[0-9a-f]{64}$/.test(right)) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

export function isStrongSecret(secret: string | undefined | null): secret is string {
  return typeof secret === "string" && secret.length >= LIMITS.secretMin;
}

export async function verifySignedFields(options: {
  secret: string;
  timestamp: string;
  signature: string;
  fields: Record<string, string>;
  nowMs?: number;
  toleranceSeconds?: number;
}): Promise<{ ok: true } | { ok: false; reason: SignatureFailure }> {
  if (!/^\d{10}$/.test(options.timestamp)) {
    return { ok: false, reason: "invalid_timestamp" };
  }
  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const tolerance = options.toleranceSeconds ?? SIGNATURE_TOLERANCE_SECONDS;
  if (Math.abs(nowSec - Number(options.timestamp)) > tolerance) {
    return { ok: false, reason: "timestamp_out_of_range" };
  }
  const expected = await signFields(options.secret, options.timestamp, options.fields);
  if (!safeEqualHex(expected, options.signature)) {
    return { ok: false, reason: "bad_signature" };
  }
  return { ok: true };
}

export function pickStringFields(
  source: Record<string, unknown>,
  keys: readonly string[],
): Record<string, string> | null {
  const fields: Record<string, string> = {};
  for (const key of keys) {
    const value = source[key];
    if (typeof value !== "string") return null;
    fields[key] = value;
  }
  return fields;
}
