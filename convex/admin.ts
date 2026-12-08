import { v } from "convex/values";
import { ensureUser, fail, isAdmin, requireProfile } from "./lib/auth";
import { toLoanViews } from "./lib/loanView";
import { loanViewValidator } from "./lib/shapes";
import { mutation, query } from "./_generated/server";

const lenderValidator = v.object({
  id: v.id("users"),
  name: v.string(),
  email: v.string(),
  trustedLender: v.boolean(),
  listingCount: v.number(),
});

const listingValidator = v.object({
  id: v.id("tools"),
  name: v.string(),
  category: v.string(),
  ownerName: v.string(),
  active: v.boolean(),
});

const failureValidator = v.object({
  id: v.id("automationEvents"),
  kind: v.string(),
  summary: v.string(),
  createdAt: v.number(),
});

export const overview = query({
  args: {},
  returns: v.object({
    lenders: v.array(lenderValidator),
    listings: v.array(listingValidator),
    loans: v.array(loanViewValidator),
    activity: v.array(failureValidator),
  }),
  handler: async (ctx) => {
    const { identity, user } = await requireProfile(ctx);
    if (!isAdmin(identity)) fail("FORBIDDEN", "Admin access required.");

    const users = await ctx.db.query("users").take(200);
    const tools = await ctx.db.query("tools").take(200);
    const lenders = users
      .map((neighbor) => ({
        id: neighbor._id,
        name: neighbor.name,
        email: neighbor.email,
        trustedLender: neighbor.trustedLender,
        listingCount: tools.filter((tool) => tool.ownerId === neighbor._id && tool.active)
          .length,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const owners = new Map(users.map((neighbor) => [neighbor._id, neighbor.name]));
    const listings = tools
      .filter((tool) => tool.active)
      .map((tool) => ({
        id: tool._id,
        name: tool.name,
        category: tool.category,
        ownerName: owners.get(tool.ownerId) ?? "Neighbor",
        active: tool.active,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const loans = await ctx.db.query("loans").order("desc").take(100);
    const loanViews = await toLoanViews(ctx, loans, user._id);
    const systemEvents = await ctx.db
      .query("automationEvents")
      .withIndex("by_scope", (q) => q.eq("scope", "system"))
      .collect();
    const activity = systemEvents
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map((event) => ({
        id: event._id,
        kind: event.kind,
        summary: event.summary,
        createdAt: event.createdAt,
      }));

    return { lenders, listings, loans: loanViews, activity };
  },
});

export const setTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    trusted: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { identity, user } = await ensureUser(ctx);
    if (!isAdmin(identity)) {
      fail("FORBIDDEN", "Only an admin can update trusted lenders.");
    }
    const neighbor = await ctx.db.get(args.userId);
    if (!neighbor) fail("NOT_FOUND", "That neighbor doesn't exist.");
    if (neighbor.trustedLender === args.trusted) return null;
    const now = Date.now();
    await ctx.db.patch(neighbor._id, { trustedLender: args.trusted, updatedAt: now });
    const verb = args.trusted ? "marked" : "removed";
    const suffix = args.trusted ? "as a trusted lender" : "from trusted lenders";
    await ctx.db.insert("automationEvents", {
      kind: "admin_audit",
      summary: `${user.name} ${verb} ${neighbor.name} ${suffix}.`,
      scope: "system",
      createdAt: now,
    });
    return null;
  },
});
