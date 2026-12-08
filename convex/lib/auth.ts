import type { UserIdentity } from "convex/server";
import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export type Role = "admin" | "member";
export type DbCtx = QueryCtx | MutationCtx;

export function fail(code: string, message: string): never {
  throw new ConvexError({ code, message });
}

export function roleFromIdentity(identity: UserIdentity): Role {
  return identity.role === "admin" ? "admin" : "member";
}

export function isAdmin(identity: UserIdentity): boolean {
  return roleFromIdentity(identity) === "admin";
}

export function displayName(identity: UserIdentity): string {
  const name = identity.name?.trim();
  if (name) return name.slice(0, 80);
  const mailbox = identity.email?.split("@")[0];
  return mailbox || "Neighbor";
}

export async function requireIdentity(ctx: DbCtx): Promise<UserIdentity> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) fail("UNAUTHENTICATED", "Sign in required.");
  return identity;
}

export async function userByClerkId(ctx: DbCtx, clerkId: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
    .unique();
}

export async function requireProfile(ctx: DbCtx): Promise<{
  identity: UserIdentity;
  user: Doc<"users">;
}> {
  const identity = await requireIdentity(ctx);
  const user = await userByClerkId(ctx, identity.subject);
  if (!user) {
    fail("PROFILE_MISSING", "Your profile is still being set up. Refresh and try again.");
  }
  return { identity, user };
}

export async function ensureUser(ctx: MutationCtx): Promise<{
  identity: UserIdentity;
  user: Doc<"users">;
}> {
  const identity = await requireIdentity(ctx);
  const role = roleFromIdentity(identity);
  const email = identity.email ?? "";
  const name = displayName(identity);
  const now = Date.now();
  const existing = await userByClerkId(ctx, identity.subject);
  if (existing) {
    const patch: {
      email?: string;
      name?: string;
      role?: Role;
      updatedAt?: number;
    } = {};
    if (existing.email !== email) patch.email = email;
    if (existing.name !== name) patch.name = name;
    if (existing.role !== role) patch.role = role;
    if (Object.keys(patch).length > 0) {
      patch.updatedAt = now;
      await ctx.db.patch(existing._id, patch);
    }
    return {
      identity,
      user: { ...existing, email, name, role },
    };
  }
  const id = await ctx.db.insert("users", {
    clerkId: identity.subject,
    email,
    name,
    role,
    trustedLender: false,
    createdAt: now,
    updatedAt: now,
  });
  const user = await ctx.db.get(id);
  if (!user) fail("INTERNAL", "Could not create your profile.");
  return { identity, user };
}
