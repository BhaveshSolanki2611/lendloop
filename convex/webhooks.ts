import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { buildReminderIdempotencyKey, signWebhookPayload } from "./lib/security";

export const logAutomationEvent = internalMutation({
  args: {
    loanId: v.id("loans"),
    eventType: v.union(
      v.literal("request_notification_sent"),
      v.literal("request_notification_failed"),
      v.literal("overdue_reminder_sent"),
      v.literal("overdue_reminder_failed")
    ),
    idempotencyKey: v.string(),
    summary: v.string(),
    markReminderSent: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    // Idempotency guard: duplicate callbacks NEVER create duplicate records.
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing) {
      return { deduplicated: true, eventId: existing._id };
    }

    const now = Date.now();
    const eventId = await ctx.db.insert("automationEvents", {
      loanId: args.loanId,
      eventType: args.eventType,
      idempotencyKey: args.idempotencyKey,
      summary: args.summary.slice(0, 240),
      createdAt: now,
    });

    if (args.markReminderSent) {
      const loan = await ctx.db.get(args.loanId);
      if (loan) {
        await ctx.db.patch(loan._id, {
          reminderCount: loan.reminderCount + 1,
          lastReminderAt: now,
          updatedAt: now,
        });
      }
    } else if (args.eventType === "request_notification_sent") {
      await ctx.db.patch(args.loanId, {
        lastNotificationAt: now,
        updatedAt: now,
      });
    }

    return { deduplicated: false, eventId };
  },
});

/**
 * Data-minimized overdue loan snapshot for the daily n8n reminder workflow.
 * Returns NO emails, NO street addresses, NO clerkIds.
 */
export const getOverdueLoansForN8n = internalQuery({
  args: { todayUtc: v.string() },
  handler: async (ctx, args) => {
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved"))
      .collect();

    const overdue = approved.filter((l) => l.endDate < args.todayUtc);

    return await Promise.all(
      overdue.map(async (loan) => {
        const [tool, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          loanId: loan._id,
          toolName: tool?.name ?? "Tool",
          borrowerFirstName: (borrower?.displayName ?? "Neighbor").split(" ")[0],
          dueDate: loan.endDate,
          idempotencyKey: buildReminderIdempotencyKey(loan._id, args.todayUtc),
        };
      })
    );
  },
});

/**
 * Outbound HMAC-SHA256 signed webhook -> n8n Request Notification workflow.
 */
export const sendRequestEvent = internalAction({
  args: {
    loanId: v.id("loans"),
    event: v.union(v.literal("request_created"), v.literal("status_changed")),
    status: v.string(),
    toolName: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const url = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;

    if (!url || !secret) {
      await ctx.runMutation(internal.webhooks.logAutomationEvent, {
        loanId: args.loanId,
        eventType: "request_notification_failed",
        idempotencyKey: args.idempotencyKey,
        summary: "n8n webhook not configured (set N8N_REQUEST_WEBHOOK_URL & N8N_WEBHOOK_SECRET).",
      });
      return;
    }

    // Minimal payload — strictly what n8n needs to compose a notification.
    const rawBody = JSON.stringify({
      event: args.event,
      loanId: args.loanId,
      status: args.status,
      toolName: args.toolName,
      startDate: args.startDate,
      endDate: args.endDate,
      idempotencyKey: args.idempotencyKey,
    });
    const ts = String(Date.now());
    const signature = await signWebhookPayload(secret, ts, rawBody);

    let lastErr = "unknown";
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LendLoop-Timestamp": ts,
            "X-LendLoop-Signature": signature,
            "X-LendLoop-Idempotency-Key": args.idempotencyKey,
          },
          body: rawBody,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        await ctx.runMutation(internal.webhooks.logAutomationEvent, {
          loanId: args.loanId,
          eventType: "request_notification_sent",
          idempotencyKey: args.idempotencyKey,
          summary: `Notification dispatched (${args.status})`,
        });
        return;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }

    await ctx.runMutation(internal.webhooks.logAutomationEvent, {
      loanId: args.loanId,
      eventType: "request_notification_failed",
      idempotencyKey: args.idempotencyKey,
      summary: `Notification failed after 2 attempts (${lastErr})`,
    });
  },
});
