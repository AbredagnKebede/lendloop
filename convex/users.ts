import { v } from "convex/values";
import { displayName, ensureUser, roleFromIdentity, userByClerkId } from "./lib/auth";
import { meValidator } from "./lib/shapes";
import { mutation, query } from "./_generated/server";

export const me = query({
  args: {},
  returns: v.union(meValidator, v.null()),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await userByClerkId(ctx, identity.subject);
    const role = roleFromIdentity(identity);
    if (!user) {
      return {
        id: null,
        name: displayName(identity),
        email: identity.email ?? "",
        role,
        trustedLender: false,
        ready: false,
      };
    }
    return {
      id: user._id,
      name: user.name,
      email: user.email,
      role,
      trustedLender: user.trustedLender,
      ready: true,
    };
  },
});

export const sync = mutation({
  args: {},
  returns: v.object({ ready: v.literal(true) }),
  handler: async (ctx) => {
    await ensureUser(ctx);
    return { ready: true as const };
  },
});
