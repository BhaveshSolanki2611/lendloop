import { mutation, query } from "./_generated/server";
import { getAuthenticatedUserOrNull, requireUser } from "./lib/auth";

/**
 * Ensures the signed-in Clerk user has a matching Convex user record.
 * Role defaults strictly to "user" — admins must be promoted server-side
 * (e.g. via Convex dashboard) to prevent self-elevation attacks.
 */
export const syncCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");

    const now = Date.now();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();

    const displayName =
      identity.name?.trim() ||
      identity.nickname?.trim() ||
      identity.email?.split("@")[0] ||
      "Neighbor";
    const email = identity.email || "";

    if (existing) {
      await ctx.db.patch(existing._id, {
        displayName,
        email,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      displayName,
      email,
      role: "user",
      isTrustedLender: false,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthenticatedUserOrNull(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      displayName: user.displayName,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
    };
  },
});

export const listLenders = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireUser(ctx);
    if (actor.role !== "admin") throw new Error("Forbidden: admin role required.");
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      _id: u._id,
      displayName: u.displayName,
      role: u.role,
      isTrustedLender: u.isTrustedLender,
      createdAt: u.createdAt,
    }));
  },
});
