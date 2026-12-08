import { v } from "convex/values";
import { appTimeZone, currentDay } from "./lib/clock";
import { query } from "./_generated/server";

export const today = query({
  args: {},
  returns: v.object({
    today: v.string(),
    timeZone: v.string(),
  }),
  handler: async () => ({
    today: currentDay(),
    timeZone: appTimeZone(),
  }),
});
