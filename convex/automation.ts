import { v } from "convex/values";
import { isValidCivilDate, reminderIdempotencyKey } from "../shared/dates";
import { sanitizeWorkflowMessage } from "../shared/text";
import { currentDay } from "./lib/clock";
import { actionResultValidator } from "./lib/shapes";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internalMutation } from "./_generated/server";
import { eventKindValidator } from "./schema";

const NONCE_RE = /^[a-zA-Z0-9]{16,64}$/;

async function takeNonce(
  ctx: MutationCtx,
  nonce: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!NONCE_RE.test(nonce)) return { ok: false, reason: "invalid_nonce" };
  const existing = await ctx.db
    .query("nonces")
    .withIndex("by_nonce", (q) => q.eq("nonce", nonce))
    .unique();
  if (existing) return { ok: false, reason: "replayed" };
  await ctx.db.insert("nonces", { nonce, seenAt: Date.now() });
  return { ok: true };
}

export const record = internalMutation({
  args: {
    loanId: v.id("loans"),
    kind: eventKindValidator,
    summary: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.insert("automationEvents", {
      loanId: args.loanId,
      kind: args.kind,
      summary: args.summary.slice(0, 300),
      scope: "loan",
      createdAt: Date.now(),
    });
    return null;
  },
});

export const consumeNonce = internalMutation({
  args: { nonce: v.string() },
  returns: actionResultValidator,
  handler: async (ctx, args) => {
    const taken = await takeNonce(ctx, args.nonce);
    if (!taken.ok) return { ok: false as const, reason: taken.reason };
    return { ok: true as const, duplicate: false };
  },
});

export const recordReminder = internalMutation({
  args: {
    nonce: v.string(),
    loanId: v.string(),
    day: v.string(),
    status: v.string(),
    idempotencyKey: v.string(),
  },
  returns: actionResultValidator,
  handler: async (ctx, args) => {
    const taken = await takeNonce(ctx, args.nonce);
    if (!taken.ok) return { ok: false as const, reason: taken.reason };
    if (args.status !== "sent" && args.status !== "failed") {
      return { ok: false as const, reason: "invalid_status" };
    }
    if (!isValidCivilDate(args.day) || args.day !== currentDay()) {
      return { ok: false as const, reason: "day_mismatch" };
    }
    if (args.idempotencyKey !== reminderIdempotencyKey(args.loanId, args.day)) {
      return { ok: false as const, reason: "key_mismatch" };
    }
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    if (!loanId) return { ok: false as const, reason: "unknown_loan" };
    const loan = await ctx.db.get(loanId);
    if (!loan || loan.status !== "approved") {
      return { ok: false as const, reason: "not_approved" };
    }
    if (!(loan.endDate < args.day)) {
      return { ok: false as const, reason: "not_overdue" };
    }

    const existing = await ctx.db
      .query("reminders")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing) return { ok: true as const, duplicate: true };

    const now = Date.now();
    await ctx.db.insert("reminders", {
      loanId,
      day: args.day,
      idempotencyKey: args.idempotencyKey,
      status: args.status,
      createdAt: now,
    });
    await ctx.db.insert("automationEvents", {
      loanId,
      kind: args.status === "sent" ? "reminder_sent" : "reminder_failed",
      summary: args.status === "sent" ? "Reminder sent" : "Reminder failed",
      scope: "loan",
      createdAt: now,
    });
    return { ok: true as const, duplicate: false };
  },
});

export const recordFailure = internalMutation({
  args: {
    nonce: v.string(),
    workflow: v.string(),
    message: v.string(),
    loanId: v.string(),
  },
  returns: actionResultValidator,
  handler: async (ctx, args) => {
    const taken = await takeNonce(ctx, args.nonce);
    if (!taken.ok) return { ok: false as const, reason: taken.reason };
    const workflow = args.workflow.replace(/[\u0000-\u001F]/g, "").trim().slice(0, 80);
    const summary = sanitizeWorkflowMessage(
      workflow ? `${workflow}: ${args.message}` : args.message,
    );
    let loanId: Id<"loans"> | undefined;
    if (args.loanId) {
      const normalized = ctx.db.normalizeId("loans", args.loanId);
      if (normalized) {
        const loan = await ctx.db.get(normalized);
        if (loan) loanId = loan._id;
      }
    }
    await ctx.db.insert("automationEvents", {
      loanId,
      kind: "workflow_error",
      summary: summary || "Workflow failed",
      scope: loanId ? "loan" : "system",
      createdAt: Date.now(),
    });
    return { ok: true as const, duplicate: false };
  },
});
