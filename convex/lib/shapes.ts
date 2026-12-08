import { v } from "convex/values";
import {
  availabilityValidator,
  categoryValidator,
  conditionValidator,
  eventKindValidator,
  loanStatusValidator,
  roleValidator,
} from "../schema";

export const activityValidator = v.object({
  id: v.id("automationEvents"),
  kind: eventKindValidator,
  summary: v.string(),
  createdAt: v.number(),
});

export const loanViewValidator = v.object({
  id: v.id("loans"),
  toolId: v.id("tools"),
  toolName: v.string(),
  category: categoryValidator,
  startDate: v.string(),
  endDate: v.string(),
  status: loanStatusValidator,
  borrowerName: v.string(),
  lenderName: v.string(),
  isLender: v.boolean(),
  isBorrower: v.boolean(),
  overdue: v.boolean(),
  daysOverdue: v.number(),
  activity: v.array(activityValidator),
});

export const boardToolValidator = v.object({
  id: v.id("tools"),
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
  ownerName: v.string(),
  trustedLender: v.boolean(),
  isMine: v.boolean(),
  availability: availabilityValidator,
  pendingCount: v.number(),
});

export const meValidator = v.object({
  id: v.union(v.id("users"), v.null()),
  name: v.string(),
  email: v.string(),
  role: roleValidator,
  trustedLender: v.boolean(),
  ready: v.boolean(),
});

export const actionResultValidator = v.union(
  v.object({
    ok: v.literal(true),
    duplicate: v.boolean(),
  }),
  v.object({
    ok: v.literal(false),
    reason: v.string(),
  }),
);
