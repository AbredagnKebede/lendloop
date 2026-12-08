/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { addDays, todayInTimeZone } from "../shared/dates";
import { signFields, verifySignedFields } from "../shared/hmac";
import { api, internal } from "./_generated/api";
import schema from "./schema";

process.env.LENDLOOP_TIMEZONE = "UTC";

const modules = import.meta.glob("./**/*.*s");
const today = todayInTimeZone("UTC");
const inbound = "inbound-test-secret";
const outbound = "outbound-test-secret";

function makeTest() {
  return convexTest(schema, modules);
}

async function signedRequest(
  secret: string,
  fields: Record<string, string>,
  timestamp = String(Math.floor(Date.now() / 1000)),
) {
  const signature = await signFields(secret, timestamp, fields);
  return {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-lendloop-timestamp": timestamp,
      "x-lendloop-signature": signature,
    },
    body: JSON.stringify(fields),
  };
}

test("Convex signs outbound notifications and n8n can verify them", async () => {
  const t = makeTest();
  const ada = t.withIdentity({
    subject: "ada",
    name: "Ada",
    email: "ada@example.com",
  });
  const toolId = await ada.mutation(api.tools.create, {
    name: "Hedge trimmer",
    category: "garden",
    condition: "good",
    description: "Sharp enough for a small hedge.",
  });
  const loanId = await t.withIdentity({
    subject: "ben",
    name: "Ben",
    email: "ben@example.com",
  }).mutation(api.loans.requestLoan, {
    toolId,
    startDate: today,
    endDate: addDays(today, 2),
  });

  process.env.N8N_WEBHOOK_URL = "https://n8n.example/webhook/lendloop-request";
  process.env.LENDLOOP_OUTBOUND_SECRET = outbound;
  let captured: { timestamp: string; signature: string; body: Record<string, string> } | null =
    null;
  const original = globalThis.fetch;
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    captured = {
      timestamp: headers.get("x-lendloop-timestamp") ?? "",
      signature: headers.get("x-lendloop-signature") ?? "",
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, string>,
    };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    await t.action(internal.notifications.dispatch, {
      event: "loan.requested",
      loanId,
      toolName: "Hedge trimmer",
      recipientEmail: "ada@example.com",
      counterpartyName: "Ben",
      status: "pending",
      startDate: today,
      endDate: addDays(today, 2),
      summary: "Lender notified of this request.",
      attempt: 1,
    });
  } finally {
    globalThis.fetch = original;
    delete process.env.N8N_WEBHOOK_URL;
    delete process.env.LENDLOOP_OUTBOUND_SECRET;
  }

  expect(captured).not.toBeNull();
  const signed = captured!;
  expect(signed.body.recipientEmail).toBe("ada@example.com");
  expect(signed.body).not.toHaveProperty("description");
  const verified = await verifySignedFields({
    secret: outbound,
    timestamp: signed.timestamp,
    signature: signed.signature,
    fields: signed.body,
  });
  expect(verified).toEqual({ ok: true });
});

test("a failed notification is recorded after the last attempt and skipped when n8n is unset", async () => {
  const t = makeTest();
  const ada = t.withIdentity({
    subject: "ada",
    name: "Ada",
    email: "ada@example.com",
  });
  const toolId = await ada.mutation(api.tools.create, {
    name: "Camp stove",
    category: "camping",
    condition: "fair",
    description: "Two burners. Bring matches.",
  });
  const loanId = await t.withIdentity({
    subject: "ben",
    name: "Ben",
    email: "ben@example.com",
  }).mutation(api.loans.requestLoan, {
    toolId,
    startDate: today,
    endDate: today,
  });

  delete process.env.N8N_WEBHOOK_URL;
  delete process.env.LENDLOOP_OUTBOUND_SECRET;
  await t.action(internal.notifications.dispatch, {
    event: "loan.requested",
    loanId,
    toolName: "Camp stove",
    recipientEmail: "ada@example.com",
    counterpartyName: "Ben",
    status: "pending",
    startDate: today,
    endDate: today,
    summary: "Lender notified of this request.",
    attempt: 1,
  });

  process.env.N8N_WEBHOOK_URL = "https://n8n.example/webhook/lendloop-request";
  process.env.LENDLOOP_OUTBOUND_SECRET = outbound;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("network down");
  };
  try {
    await t.action(internal.notifications.dispatch, {
      event: "loan.requested",
      loanId,
      toolName: "Camp stove",
      recipientEmail: "ada@example.com",
      counterpartyName: "Ben",
      status: "pending",
      startDate: today,
      endDate: today,
      summary: "Lender notified of this request.",
      attempt: 3,
    });
  } finally {
    globalThis.fetch = original;
    delete process.env.N8N_WEBHOOK_URL;
    delete process.env.LENDLOOP_OUTBOUND_SECRET;
  }

  const requests = await t.withIdentity({
    subject: "ben",
    name: "Ben",
    email: "ben@example.com",
  }).query(api.loans.myRequests, {});
  const kinds = requests[0]?.activity.map((event) => event.kind) ?? [];
  expect(kinds).toContain("notification_skipped");
  expect(kinds).toContain("dispatch_failed");
});

test("inbound HTTP calls verify HMAC, reject replays, and write a reminder once", async () => {
  const t = makeTest();
  const ada = t.withIdentity({
    subject: "ada",
    name: "Ada",
    email: "ada@example.com",
  });
  const toolId = await ada.mutation(api.tools.create, {
    name: "Dutch oven",
    category: "kitchen",
    condition: "good",
    description: "Six quart. Please return it clean.",
  });
  const loanId = await t.run(async (ctx) => {
    const lender = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", "ada"))
      .unique();
    const borrowerId = await ctx.db.insert("users", {
      clerkId: "seed_borrower",
      email: "borrower@example.com",
      name: "Borrower",
      role: "member",
      trustedLender: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    if (!lender) throw new Error("missing lender");
    return await ctx.db.insert("loans", {
      toolId,
      toolName: "Dutch oven",
      toolCategory: "kitchen",
      borrowerId,
      lenderId: lender._id,
      startDate: addDays(today, -4),
      endDate: addDays(today, -1),
      status: "approved",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  process.env.LENDLOOP_INBOUND_SECRET = inbound;
  const fields = {
    nonce: "d".repeat(24),
    loanId,
    day: today,
    status: "sent",
    idempotencyKey: `${loanId}:${today}`,
  };
  try {
    const expiredAt = String(Math.floor(Date.now() / 1000) - 600);
    const expired = await t.fetch(
      "/n8n/reminders",
      await signedRequest(inbound, { ...fields, nonce: "e".repeat(24) }, expiredAt),
    );
    expect(expired.status).toBe(401);
    const expiredBody = (await expired.json()) as { error: string };
    expect(expiredBody.error).toBe("timestamp_out_of_range");

    const bad = await t.fetch("/n8n/reminders", {
      ...(await signedRequest(inbound, fields)),
      headers: {
        "content-type": "application/json",
        "x-lendloop-timestamp": String(Math.floor(Date.now() / 1000)),
        "x-lendloop-signature": "ab".repeat(32),
      },
    });
    expect(bad.status).toBe(401);

    const first = await t.fetch("/n8n/reminders", await signedRequest(inbound, fields));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true, duplicate: false });

    const replay = await t.fetch("/n8n/reminders", await signedRequest(inbound, fields));
    expect(replay.status).toBe(401);
    expect(await replay.json()).toEqual({ ok: false, error: "replayed" });

    const again = await t.fetch(
      "/n8n/reminders",
      await signedRequest(inbound, { ...fields, nonce: "f".repeat(24) }),
    );
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ ok: true, duplicate: true });

    const reminders = await t.run(async (ctx) => ctx.db.query("reminders").collect());
    expect(reminders).toHaveLength(1);
  } finally {
    delete process.env.LENDLOOP_INBOUND_SECRET;
  }
});

test("overdue reads and failure reports fail closed without a strong secret", async () => {
  const t = makeTest();
  delete process.env.LENDLOOP_INBOUND_SECRET;
  const response = await t.fetch("/n8n/overdue-loans", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nonce: "a".repeat(16) }),
  });
  expect(response.status).toBe(503);
});
