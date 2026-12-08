import { daysOverdue, isOverdue } from "../../shared/dates";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { currentDay } from "./clock";

export async function toLoanViews(
  ctx: QueryCtx,
  loans: Doc<"loans">[],
  viewerId: Id<"users">,
  today = currentDay(),
) {
  const userIds = new Set<Id<"users">>();
  for (const loan of loans) {
    userIds.add(loan.borrowerId);
    userIds.add(loan.lenderId);
  }
  const users = new Map<Id<"users">, Doc<"users">>();
  for (const id of userIds) {
    const user = await ctx.db.get(id);
    if (user) users.set(id, user);
  }

  const views = [];
  for (const loan of loans) {
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .collect();
    const activity = events
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 8)
      .map((event) => ({
        id: event._id,
        kind: event.kind,
        summary: event.summary,
        createdAt: event.createdAt,
      }));
    views.push({
      id: loan._id,
      toolId: loan.toolId,
      toolName: loan.toolName,
      category: loan.toolCategory,
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: loan.status,
      borrowerName: users.get(loan.borrowerId)?.name ?? "Neighbor",
      lenderName: users.get(loan.lenderId)?.name ?? "Neighbor",
      isLender: loan.lenderId === viewerId,
      isBorrower: loan.borrowerId === viewerId,
      overdue: loan.status === "approved" && isOverdue(loan.endDate, today),
      daysOverdue:
        loan.status === "approved" ? daysOverdue(loan.endDate, today) : 0,
      activity,
    });
  }
  return views;
}
