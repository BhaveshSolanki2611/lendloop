import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const TOOL_CATEGORIES = v.union(
  v.literal("power-tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("electronics"),
  v.literal("other")
);

export const TOOL_CONDITIONS = v.union(
  v.literal("like-new"),
  v.literal("good"),
  v.literal("fair")
);

export const USER_ROLES = v.union(v.literal("user"), v.literal("admin"));

export const LOAN_STATUSES = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("returned")
);

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    displayName: v.string(),
    email: v.string(),
    role: USER_ROLES,
    isTrustedLender: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerkId", ["clerkId"])
    .index("by_role", ["role"]),

  tools: defineTable({
    name: v.string(),
    category: TOOL_CATEGORIES,
    condition: TOOL_CONDITIONS,
    description: v.string(),
    ownerId: v.id("users"),
    isAvailable: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"])
    .index("by_available", ["isAvailable"]),

  loans: defineTable({
    toolId: v.id("tools"),
    lenderId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD
    endDate: v.string(), // YYYY-MM-DD
    status: LOAN_STATUSES,
    note: v.optional(v.string()),
    reminderCount: v.number(),
    lastReminderAt: v.optional(v.number()),
    lastNotificationAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tool", ["toolId"])
    .index("by_lender", ["lenderId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_status_endDate", ["status", "endDate"]),

  // Idempotent log of outbound & inbound n8n automation events.
  automationEvents: defineTable({
    loanId: v.id("loans"),
    eventType: v.union(
      v.literal("request_notification_sent"),
      v.literal("request_notification_failed"),
      v.literal("overdue_reminder_sent"),
      v.literal("overdue_reminder_failed")
    ),
    idempotencyKey: v.string(),
    summary: v.string(),
    createdAt: v.number(),
  })
    .index("by_loan", ["loanId"])
    .index("by_idempotencyKey", ["idempotencyKey"]),
});
