import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifyWebhookSignature } from "./lib/security";
import type { Id } from "./_generated/dataModel";

const http = httpRouter();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * GET /n8n/overdue-loans
 * Protected by HMAC-SHA256 signature over `<timestamp>.GET:/n8n/overdue-loans:<todayUtc>`.
 */
http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
    const todayUtc = new Date().toISOString().slice(0, 10);
    const check = await verifyWebhookSignature({
      secret,
      timestampMs: request.headers.get("x-lendloop-timestamp"),
      signature: request.headers.get("x-lendloop-signature"),
      rawBody: `GET:/n8n/overdue-loans:${todayUtc}`,
    });
    if (!check.ok) {
      return jsonResponse({ error: check.reason }, 401);
    }

    const loans = await ctx.runQuery(internal.webhooks.getOverdueLoansForN8n, {
      todayUtc,
    });
    return jsonResponse({ date: todayUtc, count: loans.length, loans });
  }),
});

/**
 * POST /n8n/reminders/record
 * Idempotent write-back from n8n overdue reminder workflow.
 * Verifies HMAC-SHA256 signature over `<timestamp>.<rawBody>`.
 */
http.route({
  path: "/n8n/reminders/record",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
    const rawBody = await request.text();
    const check = await verifyWebhookSignature({
      secret,
      timestampMs: request.headers.get("x-lendloop-timestamp"),
      signature: request.headers.get("x-lendloop-signature"),
      rawBody,
    });
    if (!check.ok) {
      return jsonResponse({ error: check.reason }, 401);
    }

    let parsed: { loanId?: string; idempotencyKey?: string; summary?: string };
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    if (!parsed.loanId || !parsed.idempotencyKey) {
      return jsonResponse({ error: "loanId and idempotencyKey are required." }, 400);
    }

    const result = await ctx.runMutation(internal.webhooks.logAutomationEvent, {
      loanId: parsed.loanId as Id<"loans">,
      eventType: "overdue_reminder_sent",
      idempotencyKey: parsed.idempotencyKey,
      summary: parsed.summary ?? "Overdue reminder sent",
      markReminderSent: true,
    });

    return jsonResponse({ ok: true, ...result });
  }),
});

export default http;
