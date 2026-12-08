import { httpRouter } from "convex/server";
import {
  FAILURE_FIELDS,
  OVERDUE_FIELDS,
  REMINDER_FIELDS,
  isStrongSecret,
  pickStringFields,
  verifySignedFields,
} from "../shared/hmac";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { currentDay } from "./lib/clock";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function readSigned(request: Request, keys: readonly string[]) {
  const secret = process.env.LENDLOOP_INBOUND_SECRET;
  if (!isStrongSecret(secret)) {
    return { ok: false as const, status: 503, reason: "not_configured" };
  }
  const timestamp = request.headers.get("x-lendloop-timestamp") ?? "";
  const signature = request.headers.get("x-lendloop-signature") ?? "";
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return { ok: false as const, status: 400, reason: "invalid_json" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false as const, status: 400, reason: "invalid_body" };
  }
  const fields = pickStringFields(parsed as Record<string, unknown>, keys);
  if (!fields) return { ok: false as const, status: 400, reason: "invalid_body" };
  const verified = await verifySignedFields({ secret, timestamp, signature, fields });
  if (!verified.ok) return { ok: false as const, status: 401, reason: verified.reason };
  return { ok: true as const, fields };
}

function authStatus(reason: string) {
  return reason === "replayed" || reason === "invalid_nonce" ? 401 : 200;
}

const http = httpRouter();

http.route({
  path: "/n8n/overdue-loans",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const signed = await readSigned(request, OVERDUE_FIELDS);
    if (!signed.ok) return json(signed.status, { ok: false, error: signed.reason });
    const gate = await ctx.runMutation(internal.automation.consumeNonce, {
      nonce: signed.fields.nonce,
    });
    if (!gate.ok) return json(authStatus(gate.reason), { ok: false, error: gate.reason });
    const loans = await ctx.runQuery(internal.loans.overdueForReminder, {
      asOf: currentDay(),
    });
    return json(200, { ok: true, loans });
  }),
});

http.route({
  path: "/n8n/reminders",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const signed = await readSigned(request, REMINDER_FIELDS);
    if (!signed.ok) return json(signed.status, { ok: false, error: signed.reason });
    const result = await ctx.runMutation(internal.automation.recordReminder, {
      nonce: signed.fields.nonce,
      loanId: signed.fields.loanId,
      day: signed.fields.day,
      status: signed.fields.status,
      idempotencyKey: signed.fields.idempotencyKey,
    });
    if (!result.ok) return json(authStatus(result.reason), { ok: false, error: result.reason });
    return json(200, result);
  }),
});

http.route({
  path: "/n8n/failures",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const signed = await readSigned(request, FAILURE_FIELDS);
    if (!signed.ok) return json(signed.status, { ok: false, error: signed.reason });
    const result = await ctx.runMutation(internal.automation.recordFailure, {
      nonce: signed.fields.nonce,
      workflow: signed.fields.workflow,
      message: signed.fields.message,
      loanId: signed.fields.loanId,
    });
    if (!result.ok) return json(authStatus(result.reason), { ok: false, error: result.reason });
    return json(200, result);
  }),
});

export default http;
