import { describe, expect, test } from "vitest";
import {
  canonicalize,
  pickStringFields,
  safeEqualHex,
  signFields,
  verifySignedFields,
} from "./hmac";

const secret = "test-secret-value";
const fields = { b: "two words", a: "1&2" };

describe("HMAC signatures", () => {
  test("canonical form sorts keys and encodes values", () => {
    expect(canonicalize(fields)).toBe(
      `${encodeURIComponent("a")}=${encodeURIComponent("1&2")}&${encodeURIComponent("b")}=${encodeURIComponent("two words")}`,
    );
    expect(canonicalize({ b: "2", a: "1" })).toBe("a=1&b=2");
  });

  test("signs and verifies a payload inside the time window", async () => {
    const nowMs = 1_700_000_000_000;
    const timestamp = "1700000000";
    const signature = await signFields(secret, timestamp, fields);
    const result = await verifySignedFields({
      secret,
      timestamp,
      signature,
      fields: { a: fields.a, b: fields.b },
      nowMs,
    });
    expect(result).toEqual({ ok: true });
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
  });

  test("rejects a tampered field, a wrong secret, and a bad signature", async () => {
    const timestamp = "1700000000";
    const signature = await signFields(secret, timestamp, fields);
    const tampered = await verifySignedFields({
      secret,
      timestamp,
      signature,
      fields: { ...fields, a: "1&3" },
      nowMs: 1_700_000_000_000,
    });
    const wrongSecret = await verifySignedFields({
      secret: "another-secret-value",
      timestamp,
      signature,
      fields,
      nowMs: 1_700_000_000_000,
    });
    expect(tampered).toEqual({ ok: false, reason: "bad_signature" });
    expect(wrongSecret).toEqual({ ok: false, reason: "bad_signature" });
    expect(safeEqualHex(signature, `${signature.slice(0, 8)}not-hex`)).toBe(false);
  });

  test("rejects expired and future timestamps so a captured request cannot be replayed", async () => {
    const timestamp = "1700000000";
    const signature = await signFields(secret, timestamp, fields);
    const expired = await verifySignedFields({
      secret,
      timestamp,
      signature,
      fields,
      nowMs: 1_700_000_000_000 + 6 * 60 * 1000,
    });
    const future = await verifySignedFields({
      secret,
      timestamp,
      signature,
      fields,
      nowMs: 1_700_000_000_000 - 6 * 60 * 1000,
    });
    const malformed = await verifySignedFields({
      secret,
      timestamp: "1700000000000",
      signature,
      fields,
      nowMs: 1_700_000_000_000,
    });
    expect(expired).toEqual({ ok: false, reason: "timestamp_out_of_range" });
    expect(future).toEqual({ ok: false, reason: "timestamp_out_of_range" });
    expect(malformed).toEqual({ ok: false, reason: "invalid_timestamp" });
  });

  test("accepts only a complete set of string fields", () => {
    expect(pickStringFields({ nonce: "abc", extra: 1 }, ["nonce"])).toEqual({
      nonce: "abc",
    });
    expect(pickStringFields({ nonce: 1 }, ["nonce"])).toBeNull();
    expect(pickStringFields({ nonce: "abc" }, ["nonce", "day"])).toBeNull();
  });
});
