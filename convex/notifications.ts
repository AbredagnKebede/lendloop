import { v } from "convex/values";
import { isStrongSecret, signFields } from "../shared/hmac";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

const dispatchArgs = {
  event: v.string(),
  loanId: v.id("loans"),
  toolName: v.string(),
  recipientEmail: v.string(),
  counterpartyName: v.string(),
  status: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  summary: v.string(),
  attempt: v.number(),
};

export const dispatch = internalAction({
  args: dispatchArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.LENDLOOP_OUTBOUND_SECRET;
    if (!url || !isStrongSecret(secret)) {
      await ctx.runMutation(internal.automation.record, {
        loanId: args.loanId,
        kind: "notification_skipped",
        summary: "Notification skipped because n8n is not configured.",
      });
      return null;
    }

    const fields: Record<string, string> = {
      event: args.event,
      loanId: args.loanId,
      toolName: args.toolName,
      recipientEmail: args.recipientEmail,
      counterpartyName: args.counterpartyName,
      status: args.status,
      startDate: args.startDate,
      endDate: args.endDate,
    };
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await signFields(secret, timestamp, fields);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-lendloop-timestamp": timestamp,
          "x-lendloop-signature": signature,
        },
        body: JSON.stringify(fields),
      });
      if (response.status >= 500 || response.status === 429) {
        throw new Error(`temporary ${response.status}`);
      }
      if (!response.ok) {
        await ctx.runMutation(internal.automation.record, {
          loanId: args.loanId,
          kind: "dispatch_failed",
          summary: `Notification rejected (${response.status}).`,
        });
        return null;
      }
      await ctx.runMutation(internal.automation.record, {
        loanId: args.loanId,
        kind: "notification_sent",
        summary: args.summary,
      });
      return null;
    } catch {
      if (args.attempt >= 3) {
        await ctx.runMutation(internal.automation.record, {
          loanId: args.loanId,
          kind: "dispatch_failed",
          summary: "Notification failed after 3 attempts.",
        });
        return null;
      }
      await ctx.scheduler.runAfter(args.attempt * 5_000, internal.notifications.dispatch, {
        ...args,
        attempt: args.attempt + 1,
      });
      return null;
    }
  },
});
