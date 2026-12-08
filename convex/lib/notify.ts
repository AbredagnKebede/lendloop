import { firstName } from "../../shared/text";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type Notice = {
  event: string;
  loanId: Id<"loans">;
  toolName: string;
  recipientEmail: string;
  counterpartyName: string;
  status: string;
  startDate: string;
  endDate: string;
  summary: string;
};

export async function scheduleNotice(ctx: MutationCtx, notice: Notice) {
  if (!notice.recipientEmail) {
    await ctx.db.insert("automationEvents", {
      loanId: notice.loanId,
      kind: "notification_skipped",
      summary: "Notification skipped because this neighbor has no email on file.",
      scope: "loan",
      createdAt: Date.now(),
    });
    return;
  }
  await ctx.scheduler.runAfter(0, internal.notifications.dispatch, {
    ...notice,
    attempt: 1,
  });
}

export async function notifyParty(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  recipient: Doc<"users"> | null,
  counterparty: Doc<"users"> | null,
  event: string,
  summary: string,
) {
  await scheduleNotice(ctx, {
    event,
    loanId: loan._id,
    toolName: loan.toolName,
    recipientEmail: recipient?.email ?? "",
    counterpartyName: firstName(counterparty?.name ?? "Neighbor"),
    status: statusFor(event),
    startDate: loan.startDate,
    endDate: loan.endDate,
    summary,
  });
}

function statusFor(event: string): string {
  switch (event) {
    case "loan.requested":
      return "pending";
    case "loan.approved":
      return "approved";
    case "loan.declined":
      return "declined";
    case "loan.cancelled":
      return "cancelled";
    case "loan.returned":
      return "returned";
    default:
      return "pending";
  }
}
