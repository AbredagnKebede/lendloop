import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { CATEGORIES, CONDITIONS } from "../shared/categories";

export const categoryValidator = v.union(
  v.literal("power_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("automotive"),
  v.literal("other"),
);

export const conditionValidator = v.union(
  v.literal("excellent"),
  v.literal("good"),
  v.literal("fair"),
);

export const loanStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const roleValidator = v.union(v.literal("admin"), v.literal("member"));

export const availabilityValidator = v.union(
  v.literal("available"),
  v.literal("reserved"),
  v.literal("on_loan"),
  v.literal("overdue"),
);

export const eventKindValidator = v.union(
  v.literal("notification_sent"),
  v.literal("notification_skipped"),
  v.literal("dispatch_failed"),
  v.literal("reminder_sent"),
  v.literal("reminder_failed"),
  v.literal("workflow_error"),
  v.literal("admin_audit"),
);

const schemaCategories = [
  "power_tools",
  "garden",
  "kitchen",
  "camping",
  "automotive",
  "other",
] as const;

const schemaConditions = ["excellent", "good", "fair"] as const;

if (
  schemaCategories.length !== CATEGORIES.length ||
  schemaCategories.some((category, index) => category !== CATEGORIES[index]) ||
  schemaConditions.length !== CONDITIONS.length ||
  schemaConditions.some((condition, index) => condition !== CONDITIONS[index])
) {
  throw new Error("convex/schema.ts drifted from shared/categories.ts");
}

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    role: roleValidator,
    trustedLender: v.boolean(),
    seedTag: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerkId", ["clerkId"])
    .index("by_seed", ["seedTag"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    active: v.boolean(),
    removedAt: v.optional(v.number()),
    seedTag: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_active", ["active"])
    .index("by_seed", ["seedTag"]),

  loans: defineTable({
    toolId: v.id("tools"),
    toolName: v.string(),
    toolCategory: categoryValidator,
    borrowerId: v.id("users"),
    lenderId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatusValidator,
    seedTag: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tool", ["toolId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_lender_status", ["lenderId", "status"])
    .index("by_status", ["status"])
    .index("by_seed", ["seedTag"]),

  reminders: defineTable({
    loanId: v.id("loans"),
    day: v.string(),
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    createdAt: v.number(),
  })
    .index("by_key", ["idempotencyKey"])
    .index("by_loan", ["loanId"]),

  automationEvents: defineTable({
    loanId: v.optional(v.id("loans")),
    kind: eventKindValidator,
    summary: v.string(),
    scope: v.union(v.literal("loan"), v.literal("system")),
    createdAt: v.number(),
  })
    .index("by_loan", ["loanId"])
    .index("by_scope", ["scope"]),

  nonces: defineTable({
    nonce: v.string(),
    seenAt: v.number(),
  }).index("by_nonce", ["nonce"]),
});
