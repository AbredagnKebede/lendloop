import { v } from "convex/values";
import { addDays } from "../shared/dates";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internalMutation } from "./_generated/server";
import { fail } from "./lib/auth";
import { currentDay } from "./lib/clock";

const DAY = 86_400_000;

async function clearDemo(ctx: MutationCtx) {
  const loans = await ctx.db
    .query("loans")
    .withIndex("by_seed", (q) => q.eq("seedTag", "demo"))
    .collect();
  for (const loan of loans) {
    const reminders = await ctx.db
      .query("reminders")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .collect();
    for (const reminder of reminders) await ctx.db.delete(reminder._id);
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .collect();
    for (const event of events) await ctx.db.delete(event._id);
    await ctx.db.delete(loan._id);
  }
  const tools = await ctx.db
    .query("tools")
    .withIndex("by_seed", (q) => q.eq("seedTag", "demo"))
    .collect();
  for (const tool of tools) await ctx.db.delete(tool._id);
  const users = await ctx.db
    .query("users")
    .withIndex("by_seed", (q) => q.eq("seedTag", "demo"))
    .collect();
  for (const user of users) await ctx.db.delete(user._id);
}

export const resetDemo = internalMutation({
  args: {},
  returns: v.object({
    tools: v.number(),
    loans: v.number(),
    users: v.number(),
  }),
  handler: async (ctx) => {
    const [tools, loans, users] = await Promise.all([
      ctx.db.query("tools").withIndex("by_seed", (q) => q.eq("seedTag", "demo")).collect(),
      ctx.db.query("loans").withIndex("by_seed", (q) => q.eq("seedTag", "demo")).collect(),
      ctx.db.query("users").withIndex("by_seed", (q) => q.eq("seedTag", "demo")).collect(),
    ]);
    await clearDemo(ctx);
    return { tools: tools.length, loans: loans.length, users: users.length };
  },
});

export const loadDemo = internalMutation({
  args: {
    attachToClerkId: v.optional(v.string()),
    reset: v.optional(v.boolean()),
  },
  returns: v.object({
    tools: v.number(),
    loans: v.number(),
    attached: v.boolean(),
  }),
  handler: async (ctx, args) => {
    if (args.reset !== false) await clearDemo(ctx);
    const now = Date.now();
    const today = currentDay();

    let attachedId: Id<"users"> | null = null;
    if (args.attachToClerkId) {
      const clerkId = args.attachToClerkId.trim();
      if (!/^[\w:-]{1,128}$/.test(clerkId)) {
        fail("INVALID", "Pass a Clerk user id, like user_abc.");
      }
      const existing = await ctx.db
        .query("users")
        .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
        .unique();
      if (existing) {
        attachedId = existing._id;
      } else {
        attachedId = await ctx.db.insert("users", {
          clerkId,
          email: "",
          name: "Neighbor",
          role: "member",
          trustedLender: false,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    const ada = await ctx.db.insert("users", {
      clerkId: "seed_ada",
      email: "ada.berhanu@example.com",
      name: "Ada Berhanu",
      role: "member",
      trustedLender: true,
      seedTag: "demo",
      createdAt: now,
      updatedAt: now,
    });
    const ben = await ctx.db.insert("users", {
      clerkId: "seed_ben",
      email: "ben.ortega@example.com",
      name: "Ben Ortega",
      role: "member",
      trustedLender: false,
      seedTag: "demo",
      createdAt: now,
      updatedAt: now,
    });
    const cho = await ctx.db.insert("users", {
      clerkId: "seed_cho",
      email: "cho.patel@example.com",
      name: "Cho Patel",
      role: "member",
      trustedLender: false,
      seedTag: "demo",
      createdAt: now,
      updatedAt: now,
    });

    const host = attachedId ?? ada;

    async function addTool(
      ownerId: Id<"users">,
      name: string,
      category: "power_tools" | "garden" | "kitchen" | "camping" | "automotive",
      condition: "excellent" | "good" | "fair",
      description: string,
    ) {
      return await ctx.db.insert("tools", {
        ownerId,
        name,
        category,
        condition,
        description,
        active: true,
        seedTag: "demo",
        createdAt: now,
        updatedAt: now,
      });
    }

    await addTool(
      ada,
      "Hedge trimmer",
      "garden",
      "good",
      "Sharp enough for a small hedge. I can leave it on the porch.",
    );
    const drill = await addTool(
      ben,
      "Cordless drill",
      "power_tools",
      "excellent",
      "18V drill with a charger and a few bits.",
    );
    await addTool(
      cho,
      "Dutch oven",
      "kitchen",
      "good",
      "Six quart. Please return it clean and dry.",
    );
    const stove = await addTool(
      cho,
      "Camp stove",
      "camping",
      "fair",
      "Two burners. The igniter is fussy, so bring matches.",
    );
    const sockets = await addTool(
      ben,
      "Socket set",
      "automotive",
      "good",
      "Metric sockets. The case latches.",
    );
    const saw = await addTool(
      host,
      "Pruning saw",
      "garden",
      "good",
      "Folding saw for branches up to a couple of inches.",
    );

    async function addLoan(input: {
      toolId: Id<"tools">;
      toolName: string;
      toolCategory: "power_tools" | "garden" | "camping" | "automotive";
      borrowerId: Id<"users">;
      lenderId: Id<"users">;
      startDate: string;
      endDate: string;
      status: "pending" | "approved" | "returned";
    }) {
      return await ctx.db.insert("loans", {
        ...input,
        seedTag: "demo",
        createdAt: now,
        updatedAt: now,
      });
    }

    await addLoan({
      toolId: saw,
      toolName: "Pruning saw",
      toolCategory: "garden",
      borrowerId: ben,
      lenderId: host,
      startDate: addDays(today, 3),
      endDate: addDays(today, 5),
      status: "pending",
    });
    const overdue = await addLoan({
      toolId: stove,
      toolName: "Camp stove",
      toolCategory: "camping",
      borrowerId: host,
      lenderId: cho,
      startDate: addDays(today, -10),
      endDate: addDays(today, -2),
      status: "approved",
    });
    await addLoan({
      toolId: drill,
      toolName: "Cordless drill",
      toolCategory: "power_tools",
      borrowerId: cho,
      lenderId: ben,
      startDate: addDays(today, 14),
      endDate: addDays(today, 16),
      status: "approved",
    });
    await addLoan({
      toolId: sockets,
      toolName: "Socket set",
      toolCategory: "automotive",
      borrowerId: ada,
      lenderId: ben,
      startDate: addDays(today, -20),
      endDate: addDays(today, -15),
      status: "returned",
    });

    await ctx.db.insert("automationEvents", {
      loanId: overdue,
      kind: "reminder_sent",
      summary: "Reminder sent",
      scope: "loan",
      createdAt: now - 2 * DAY,
    });

    return { tools: 6, loans: 4, attached: attachedId !== null };
  },
});
