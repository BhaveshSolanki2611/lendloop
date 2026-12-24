import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireUser } from "./lib/auth";
import { canTransitionLoan, validateDateRange } from "./lib/rbac";

async function hydrateLoans(ctx: any, loans: any[]) {
  return await Promise.all(
    loans.map(async (loan) => {
      const [tool, lender, borrower, events] = await Promise.all([
        ctx.db.get(loan.toolId),
        ctx.db.get(loan.lenderId),
        ctx.db.get(loan.borrowerId),
        ctx.db
          .query("automationEvents")
          .withIndex("by_loan", (q: any) => q.eq("loanId", loan._id))
          .order("desc")
          .take(3),
      ]);
      return {
        _id: loan._id,
        toolId: loan.toolId,
        toolName: tool?.name ?? "Removed tool",
        toolCategory: tool?.category ?? "other",
        lenderName: lender?.displayName ?? "Neighbor",
        lenderTrusted: lender?.isTrustedLender ?? false,
        borrowerName: borrower?.displayName ?? "Neighbor",
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        note: loan.note ?? "",
        reminderCount: loan.reminderCount,
        lastReminderAt: loan.lastReminderAt,
        createdAt: loan.createdAt,
        recentActivity: events.map((ev: any) => ({
          eventType: ev.eventType,
          summary: ev.summary,
          createdAt: ev.createdAt,
        })),
      };
    })
  );
}

export const listMyRequests = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", actor._id))
      .order("desc")
      .collect();
    return await hydrateLoans(ctx, loans);
  },
});

export const listIncomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", actor._id))
      .order("desc")
      .collect();
    return await hydrateLoans(ctx, loans);
  },
});

export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new ConvexError("Tool not found.");
    if (!tool.isAvailable) throw new ConvexError("This tool is currently unavailable.");
    if (tool.ownerId === actor._id) {
      throw new ConvexError("You cannot request to borrow your own tool.");
    }

    const dateCheck = validateDateRange(args.startDate, args.endDate);
    if (!dateCheck.valid) throw new ConvexError(dateCheck.reason ?? "Invalid dates.");

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      lenderId: tool.ownerId,
      borrowerId: actor._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      note: args.note?.trim().slice(0, 240),
      reminderCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    // Fire HMAC-signed webhook asynchronously via Convex scheduler (minimal non-PII payload).
    await ctx.scheduler.runAfter(0, internal.webhooks.sendRequestEvent, {
      loanId,
      event: "request_created",
      status: "pending",
      toolName: tool.name,
      startDate: args.startDate,
      endDate: args.endDate,
      idempotencyKey: `req:${loanId}:pending:${now}`,
    });

    return loanId;
  },
});

export const updateStatus = mutation({
  args: {
    loanId: v.id("loans"),
    status: v.union(v.literal("approved"), v.literal("declined"), v.literal("returned")),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new ConvexError("Loan request not found.");

    const check = canTransitionLoan(
      { userId: actor._id, role: actor.role },
      { lenderId: loan.lenderId, borrowerId: loan.borrowerId, status: loan.status },
      args.status
    );
    if (!check.allowed) {
      throw new ConvexError(check.reason ?? "Forbidden status transition.");
    }

    const tool = await ctx.db.get(loan.toolId);
    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: args.status,
      updatedAt: now,
    });

    // Keep tool availability consistent with approved / returned status.
    if (tool) {
      if (args.status === "approved") {
        await ctx.db.patch(tool._id, { isAvailable: false, updatedAt: now });
      } else if (args.status === "returned") {
        await ctx.db.patch(tool._id, { isAvailable: true, updatedAt: now });
      }
    }

    await ctx.scheduler.runAfter(0, internal.webhooks.sendRequestEvent, {
      loanId: loan._id,
      event: "status_changed",
      status: args.status,
      toolName: tool?.name ?? "Tool",
      startDate: loan.startDate,
      endDate: loan.endDate,
      idempotencyKey: `req:${loan._id}:${args.status}:${now}`,
    });
  },
});
