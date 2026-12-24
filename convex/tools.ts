import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { TOOL_CATEGORIES, TOOL_CONDITIONS } from "./schema";
import { requireUser } from "./lib/auth";
import { canEditOrDeleteTool } from "./lib/rbac";

/**
 * PUBLIC (unauthenticated) read-only listing.
 * Data minimization: exposes ONLY _id, name, and category — ZERO owner PII.
 */
export const listPublicAvailable = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_available", (q) => q.eq("isAvailable", true))
      .order("desc")
      .collect();

    return tools.map((t) => ({
      _id: t._id,
      name: t.name,
      category: t.category,
    }));
  },
});

/**
 * Authenticated browse view with optional category filter.
 */
export const listAll = query({
  args: { category: v.optional(TOOL_CATEGORIES) },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .order("desc")
          .collect()
      : await ctx.db.query("tools").order("desc").collect();

    return await Promise.all(
      tools.map(async (t) => {
        const owner = await ctx.db.get(t.ownerId);
        return {
          _id: t._id,
          name: t.name,
          category: t.category,
          condition: t.condition,
          description: t.description,
          isAvailable: t.isAvailable,
          isOwner: t.ownerId === actor._id,
          ownerName: owner?.displayName ?? "Neighbor",
          ownerTrusted: owner?.isTrustedLender ?? false,
          createdAt: t.createdAt,
        };
      })
    );
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireUser(ctx);
    return await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", actor._id))
      .order("desc")
      .collect();
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: TOOL_CATEGORIES,
    condition: TOOL_CONDITIONS,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const name = args.name.trim();
    const description = args.description.trim();
    if (name.length < 2 || name.length > 80) {
      throw new ConvexError("Tool name must be 2–80 characters.");
    }
    if (description.length < 5 || description.length > 400) {
      throw new ConvexError("Description must be 5–400 characters.");
    }

    const now = Date.now();
    return await ctx.db.insert("tools", {
      name,
      category: args.category,
      condition: args.condition,
      description,
      ownerId: actor._id,
      isAvailable: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: TOOL_CATEGORIES,
    condition: TOOL_CONDITIONS,
    description: v.string(),
    isAvailable: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new ConvexError("Tool not found.");

    if (!canEditOrDeleteTool({ userId: actor._id, role: actor.role }, tool.ownerId)) {
      throw new ConvexError("Forbidden: you can only edit your own listings.");
    }

    const name = args.name.trim();
    const description = args.description.trim();
    if (name.length < 2 || name.length > 80) {
      throw new ConvexError("Tool name must be 2–80 characters.");
    }
    if (description.length < 5 || description.length > 400) {
      throw new ConvexError("Description must be 5–400 characters.");
    }

    await ctx.db.patch(args.toolId, {
      name,
      category: args.category,
      condition: args.condition,
      description,
      isAvailable: args.isAvailable,
      updatedAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new ConvexError("Tool not found.");

    if (!canEditOrDeleteTool({ userId: actor._id, role: actor.role }, tool.ownerId)) {
      throw new ConvexError("Forbidden: you can only delete your own listings.");
    }

    const activeLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId))
      .collect();
    if (activeLoans.some((l) => l.status === "approved")) {
      throw new ConvexError("Cannot delete a tool with an active approved loan.");
    }

    await ctx.db.delete(args.toolId);
  },
});
