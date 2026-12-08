import { v } from "convex/values";
import {
  RANGE_MESSAGES,
  rangesOverlap,
  reminderIdempotencyKey,
  validateLoanRange,
} from "../shared/dates";
import { firstName, LIMITS } from "../shared/text";
import { ensureUser, fail, requireProfile } from "./lib/auth";
import { currentDay } from "./lib/clock";
import { toLoanViews } from "./lib/loanView";
import { notifyParty } from "./lib/notify";
import { loanViewValidator } from "./lib/shapes";
import { internalQuery, mutation, query } from "./_generated/server";

export const requestLoan = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  returns: v.id("loans"),
  handler: async (ctx, args) => {
    const { user } = await ensureUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || !tool.active) fail("NOT_FOUND", "That tool is no longer listed.");
    if (tool.ownerId === user._id) fail("FORBIDDEN", "You can't borrow your own tool.");
    const issue = validateLoanRange(args.startDate, args.endDate, currentDay());
    if (issue) fail(issue, RANGE_MESSAGES[issue]);

    const onTool = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
      .collect();
    const alreadyAsked = onTool.some(
      (loan) =>
        loan.borrowerId === user._id &&
        (loan.status === "pending" || loan.status === "approved") &&
        rangesOverlap(loan.startDate, loan.endDate, args.startDate, args.endDate),
    );
    if (alreadyAsked) {
      fail("CONFLICT", "You already have a request covering those dates.");
    }
    const mine = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    if (mine.filter((loan) => loan.status === "pending").length >= LIMITS.maxPendingRequests) {
      fail("LIMIT", "You have too many open requests. Cancel one before asking again.");
    }

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      toolName: tool.name,
      toolCategory: tool.category,
      borrowerId: user._id,
      lenderId: tool.ownerId,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });
    const loan = await ctx.db.get(loanId);
    const lender = await ctx.db.get(tool.ownerId);
    if (loan) {
      await notifyParty(
        ctx,
        loan,
        lender,
        user,
        "loan.requested",
        "Lender notified of this request.",
      );
    }
    return loanId;
  },
});

export const decide = mutation({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user } = await ensureUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) fail("NOT_FOUND", "That request no longer exists.");
    if (loan.lenderId !== user._id) {
      fail("FORBIDDEN", "Only the lender can approve or decline this request.");
    }
    if (loan.status !== "pending") fail("CONFLICT", "This request is no longer pending.");

    const now = Date.now();
    if (args.decision === "declined") {
      await ctx.db.patch(loan._id, { status: "declined", updatedAt: now });
      const updated = await ctx.db.get(loan._id);
      const borrower = await ctx.db.get(loan.borrowerId);
      if (updated) {
        await notifyParty(
          ctx,
          updated,
          borrower,
          user,
          "loan.declined",
          "Borrower notified that the request was declined.",
        );
      }
      return null;
    }

    const sameTool = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", loan.toolId))
      .collect();
    const overlap = sameTool.some(
      (other) =>
        other._id !== loan._id &&
        other.status === "approved" &&
        rangesOverlap(other.startDate, other.endDate, loan.startDate, loan.endDate),
    );
    if (overlap) {
      fail("OVERLAP", "Those dates overlap a loan that's already approved.");
    }

    await ctx.db.patch(loan._id, { status: "approved", updatedAt: now });
    const approved = await ctx.db.get(loan._id);
    const borrower = await ctx.db.get(loan.borrowerId);
    if (approved) {
      await notifyParty(
        ctx,
        approved,
        borrower,
        user,
        "loan.approved",
        "Borrower notified that the request was approved.",
      );
    }
    for (const other of sameTool) {
      if (other._id === loan._id || other.status !== "pending") continue;
      if (!rangesOverlap(other.startDate, other.endDate, loan.startDate, loan.endDate)) continue;
      await ctx.db.patch(other._id, { status: "declined", updatedAt: now });
      const declined = await ctx.db.get(other._id);
      const otherBorrower = await ctx.db.get(other.borrowerId);
      if (declined) {
        await notifyParty(
          ctx,
          declined,
          otherBorrower,
          user,
          "loan.declined",
          "Borrower notified that another request was approved for those dates.",
        );
      }
    }
    return null;
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user } = await ensureUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) fail("NOT_FOUND", "That request no longer exists.");
    if (loan.borrowerId !== user._id) {
      fail("FORBIDDEN", "You can only cancel your own requests.");
    }
    if (loan.status !== "pending") fail("CONFLICT", "Only a pending request can be cancelled.");
    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "cancelled", updatedAt: now });
    const updated = await ctx.db.get(loan._id);
    const lender = await ctx.db.get(loan.lenderId);
    if (updated) {
      await notifyParty(
        ctx,
        updated,
        lender,
        user,
        "loan.cancelled",
        "Lender notified that the request was cancelled.",
      );
    }
    return null;
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user } = await ensureUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) fail("NOT_FOUND", "That loan no longer exists.");
    if (loan.lenderId !== user._id) {
      fail("FORBIDDEN", "Only the lender can mark this tool returned.");
    }
    if (loan.status !== "approved") {
      fail("CONFLICT", "Only an approved loan can be marked returned.");
    }
    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "returned", updatedAt: now });
    const updated = await ctx.db.get(loan._id);
    const borrower = await ctx.db.get(loan.borrowerId);
    if (updated) {
      await notifyParty(
        ctx,
        updated,
        borrower,
        user,
        "loan.returned",
        "Borrower notified that the tool was marked returned.",
      );
    }
    return null;
  },
});

export const myRequests = query({
  args: {},
  returns: v.array(loanViewValidator),
  handler: async (ctx) => {
    const { user } = await requireProfile(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    loans.sort((a, b) => b.createdAt - a.createdAt);
    return await toLoanViews(ctx, loans, user._id);
  },
});

export const incoming = query({
  args: {},
  returns: v.array(loanViewValidator),
  handler: async (ctx) => {
    const { user } = await requireProfile(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .collect();
    loans.sort((a, b) => {
      if (a.status === "pending" && b.status !== "pending") return -1;
      if (b.status === "pending" && a.status !== "pending") return 1;
      return b.createdAt - a.createdAt;
    });
    return await toLoanViews(ctx, loans, user._id);
  },
});

export const pendingIncomingCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return 0;
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (!user) return 0;
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_lender_status", (q) =>
        q.eq("lenderId", user._id).eq("status", "pending"),
      )
      .collect();
    return pending.length;
  },
});

const overdueLoanValidator = v.object({
  loanId: v.id("loans"),
  borrowerEmail: v.string(),
  borrowerName: v.string(),
  toolName: v.string(),
  endDate: v.string(),
  day: v.string(),
  idempotencyKey: v.string(),
});

export const overdueForReminder = internalQuery({
  args: { asOf: v.string() },
  returns: v.array(overdueLoanValidator),
  handler: async (ctx, args) => {
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();
    const overdue = approved.filter((loan) => loan.endDate < args.asOf);
    const results = [];
    for (const loan of overdue) {
      const idempotencyKey = reminderIdempotencyKey(loan._id, args.asOf);
      const existing = await ctx.db
        .query("reminders")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
        .unique();
      if (existing?.status === "sent") continue;
      const borrower = await ctx.db.get(loan.borrowerId);
      if (!borrower?.email) continue;
      results.push({
        loanId: loan._id,
        borrowerEmail: borrower.email,
        borrowerName: firstName(borrower.name),
        toolName: loan.toolName,
        endDate: loan.endDate,
        day: args.asOf,
        idempotencyKey,
      });
    }
    return results;
  },
});
