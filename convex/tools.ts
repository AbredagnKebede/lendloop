import { v } from "convex/values";
import { availabilityFor } from "../shared/dates";
import { LIMITS, cleanDescription, cleanName } from "../shared/text";
import { ensureUser, fail, isAdmin, requireIdentity, requireProfile, userByClerkId } from "./lib/auth";
import { currentDay } from "./lib/clock";
import { notifyParty } from "./lib/notify";
import { boardToolValidator } from "./lib/shapes";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { categoryValidator, conditionValidator } from "./schema";

const publicToolValidator = v.object({
  name: v.string(),
  category: categoryValidator,
});

async function activeTools(ctx: QueryCtx, category?: Doc<"tools">["category"]) {
  const tools = await ctx.db
    .query("tools")
    .withIndex("by_active", (q) => q.eq("active", true))
    .collect();
  return category ? tools.filter((tool) => tool.category === category) : tools;
}

async function boardRows(
  ctx: QueryCtx,
  viewerId: Id<"users"> | null,
  category?: Doc<"tools">["category"],
) {
  const today = currentDay();
  const tools = await activeTools(ctx, category);
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_status", (q) => q.eq("status", "approved"))
    .collect();
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_status", (q) => q.eq("status", "pending"))
    .collect();
  const owners = new Map<Id<"users">, Doc<"users"> | null>();
  const rows = [];
  for (const tool of tools) {
    if (!owners.has(tool.ownerId)) {
      owners.set(tool.ownerId, await ctx.db.get(tool.ownerId));
    }
    const owner = owners.get(tool.ownerId);
    rows.push({
      id: tool._id,
      name: tool.name,
      category: tool.category,
      condition: tool.condition,
      description: tool.description,
      ownerName: owner?.name ?? "Neighbor",
      trustedLender: owner?.trustedLender ?? false,
      isMine: viewerId !== null && tool.ownerId === viewerId,
      availability: availabilityFor(
        approved.filter((loan) => loan.toolId === tool._id),
        today,
      ),
      pendingCount: pending.filter((loan) => loan.toolId === tool._id).length,
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}

export const listPublic = query({
  args: { category: v.optional(categoryValidator) },
  returns: v.array(publicToolValidator),
  handler: async (ctx, args) => {
    const tools = await activeTools(ctx, args.category);
    return tools
      .map((tool) => ({ name: tool.name, category: tool.category }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const listBoard = query({
  args: { category: v.optional(categoryValidator) },
  returns: v.array(boardToolValidator),
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const user = await userByClerkId(ctx, identity.subject);
    return await boardRows(ctx, user?._id ?? null, args.category);
  },
});

export const myListings = query({
  args: {},
  returns: v.array(boardToolValidator),
  handler: async (ctx) => {
    const { user } = await requireProfile(ctx);
    const rows = await boardRows(ctx, user._id);
    return rows.filter((row) => row.isMine);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    const { user } = await ensureUser(ctx);
    const name = cleanName(args.name);
    const description = cleanDescription(args.description);
    if (!name) fail("INVALID", "Give the tool a name between 2 and 80 characters.");
    if (!description) {
      fail("INVALID", "Add a short description, up to 500 characters.");
    }
    const owned = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
    if (owned.filter((tool) => tool.active).length >= LIMITS.maxActiveListings) {
      fail("LIMIT", "You have reached the listing limit.");
    }
    const now = Date.now();
    return await ctx.db.insert("tools", {
      ownerId: user._id,
      name,
      category: args.category,
      condition: args.condition,
      description,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user } = await ensureUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || !tool.active) fail("NOT_FOUND", "That listing is no longer available.");
    if (tool.ownerId !== user._id) {
      fail("FORBIDDEN", "You can only edit your own listings.");
    }
    const name = cleanName(args.name);
    const description = cleanDescription(args.description);
    if (!name) fail("INVALID", "Give the tool a name between 2 and 80 characters.");
    if (!description) {
      fail("INVALID", "Add a short description, up to 500 characters.");
    }
    await ctx.db.patch(tool._id, {
      name,
      category: args.category,
      condition: args.condition,
      description,
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { user, identity } = await ensureUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || !tool.active) fail("NOT_FOUND", "That listing is no longer available.");
    const admin = isAdmin(identity);
    if (tool.ownerId !== user._id && !admin) {
      fail("FORBIDDEN", "You can only remove your own listings.");
    }
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
      .collect();
    if (loans.some((loan) => loan.status === "approved")) {
      fail(
        "CONFLICT",
        "This tool has an approved loan. Mark it returned before removing the listing.",
      );
    }
    const now = Date.now();
    await ctx.db.patch(tool._id, { active: false, removedAt: now, updatedAt: now });
    for (const loan of loans) {
      if (loan.status !== "pending") continue;
      await ctx.db.patch(loan._id, { status: "declined", updatedAt: now });
      const borrower = await ctx.db.get(loan.borrowerId);
      const declined = await ctx.db.get(loan._id);
      if (declined) {
        await notifyParty(
          ctx,
          declined,
          borrower,
          user,
          "loan.declined",
          "Listing removed",
        );
      }
    }
    if (admin && tool.ownerId !== user._id) {
      await ctx.db.insert("automationEvents", {
        kind: "admin_audit",
        summary: `${user.name} removed the listing ${tool.name}.`,
        scope: "system",
        createdAt: now,
      });
    }
    return null;
  },
});
