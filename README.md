# LendLoop

> **Borrow what you need. Lend what you don't.**

Neighborhood tool-lending board with role-based access control enforced inside Convex backend functions and bidirectional HMAC-signed n8n automation workflows.

## Stack
- **Frontend:** Next.js 15 (App Router) + TypeScript + Tailwind CSS
- **Auth:** Clerk (`@clerk/nextjs` + `ConvexProviderWithClerk`)
- **Backend / Database:** Convex (real-time queries, server-enforced RBAC, scheduled actions, HTTP routes)
- **Automation:** n8n (self-hosted via `docker-compose.yml` + 3 exported workflows: Request Notification, Overdue Reminders, Error Handler)

---

## Architecture

```text
  [Next.js App Router + Clerk]
               │
               │ JWT (verified by Convex auth.config.ts)
               ▼
       [Convex Backend]
   ┌───────────────────────────┐
   │ tools.listPublicAvailable │──► Public "/" (name + category ONLY, zero PII)
   │ tools.* / loans.* / admin │──► Server-enforced RBAC (user vs admin)
   │ automationEvents          │──► Idempotency log (by_idempotencyKey)
   └───────┬───────────▲───────┘
           │           │
 HMAC-SHA256│          │ HMAC-SHA256 (signed GET + idempotent POST write-back)
 +timestamp │          │
           ▼           │
      [Self-Hosted n8n (Docker)]
   01 Request Notification (webhook + retries)
   02 Daily Overdue Reminders (09:00 UTC cron)
   03 Error Handler (sanitized failure alerts)
```

---

## Features Implemented
- **Public page (`/`):** Shows `LendLoop`, tagline, read-only list of available tools (**name + category only — zero owner PII**), and Clerk `"Sign in to lend or borrow"` CTA.
- **Authenticated dashboard:**
  - **All tools** with availability status, category filters, and Trusted Lender badges.
  - **My listings:** Create, edit, toggle availability, and delete own listings (`name`, `category`, `condition`, `description`).
  - **My requests:** Borrow requests for date ranges (`YYYY-MM-DD`, validated `<=90` days) + status + **recent automation activity** (e.g. `"Overdue reminder sent · 2 days ago"`).
  - **Incoming requests:** Approve/decline own tool requests + mark approved loans returned + **recent automation activity**.
  - **Admin view** *(server-authorized only)*: Remove any listing, view all loans, and toggle **`Trusted Lender`** status on lenders.
- **Security & RBAC (enforced in Convex functions, NOT UI only):**
  - Default role on Clerk sync is strictly `"user"` (no client-side role elevation).
  - Ownership checks inside `convex/tools.ts`, `convex/loans.ts`, `convex/admin.ts` via pure helpers in `convex/lib/rbac.ts`.
  - Admin mutations call `requireAdmin(ctx)`.
  - Cannot borrow your own tool, cannot delete a tool with an active approved loan, cannot transition `pending -> returned` directly.
- **Bidirectional HMAC-SHA256 & Idempotent n8n Workflows:**
  - `X-LendLoop-Timestamp` + `X-LendLoop-Signature: sha256=<hex>` signed over `<timestamp>.<rawBody>` with `±5 min` replay protection and constant-time equality check (`crypto.timingSafeEqual` / XOR byte compare).
  - Deterministic idempotency key `overdue:<loanId>:<YYYY-MM-DD>` indexed uniquely in `automationEvents` so retries **never** duplicate reminders or increment `reminderCount` twice.
  - Minimal data payloads in webhooks (zero emails, addresses, or Clerk IDs).
  - Explicit retry settings + `03-error-handler.json` so failures never fail silently.

---

## Local Setup

### 1. Environment Variables
```bash
cp .env.example .env.local
```
Generate strong secrets:
```bash
openssl rand -hex 32   # N8N_WEBHOOK_SECRET
openssl rand -hex 32   # N8N_ENCRYPTION_KEY
```
Configure Clerk:
1. Create a Clerk app & Convex JWT template named **`convex`**.
2. Set `CLERK_JWT_ISSUER_DOMAIN` in Convex Dashboard environment variables alongside `N8N_WEBHOOK_SECRET` and `N8N_REQUEST_WEBHOOK_URL`.

### 2. Start Convex & Next.js
```bash
npm install
npx convex dev      # in terminal 1 — pushes schema & functions
npm run dev         # in terminal 2 — http://localhost:3000
```

### 3. Start Self-Hosted n8n (Docker — or n8n Cloud Free Trial)
```bash
docker compose --env-file .env.local up -d
```
*(No Docker installed? Import the same 3 JSON workflows into a free n8n Cloud workspace and set the same env vars.)*
Open `http://localhost:5678`, sign in with `N8N_BASIC_AUTH_USER` / `N8N_BASIC_AUTH_PASSWORD`, and import all 3 JSON workflows from `n8n/workflows/`:
1. `01-request-notification.json`
2. `02-overdue-reminders.json`
3. `03-error-handler.json` *(link as Error Workflow in 01 and 02)*

> **Zero secrets in workflow JSONs:** Every secret and URL is read from `$env.*`.

### 4. Promote an Admin User
In the Convex Dashboard → `Data` → `users`, change a test user's `role` field from `"user"` to `"admin"`.

### 5. Run Verification Tests
```bash
npm test            # Node built-in test runner (RBAC + HMAC + replay + idempotency)
npm run typecheck   # Strict TypeScript check
```

---

## Security & Data-Minimization Decisions
- **Public view strips owner metadata:** `tools.listPublicAvailable` projects only `_id`, `name`, and `category`.
- **RBAC in Convex handlers:** UI buttons only improve UX; direct RPC calls from unauthorized users throw `ConvexError("Forbidden...")`.
- **Replay & tampering defense:** Both Convex HTTP endpoints and n8n Code nodes verify HMAC-SHA256 + `±5 min` timestamp skew before parsing payloads.
- **No silent automation failures:** Outbound webhooks retry twice and log `request_notification_failed` visibly on the loan record; n8n errors trigger `03-error-handler.json` with sanitized context (no secrets).
- **Security headers:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and locked `Permissions-Policy` in `next.config.ts`.

## What I Would Change for Production
1. **Per-key secret rotation & KMS/Vault** (support `current` + `previous` HMAC secrets during rotation windows).
2. **Dead-letter queue (DLQ) & alerting** (Sentry/Datadog + Slack/PagerDuty alert on repeated webhook failures).
3. **Real transactional email/SMS delivery** (Postmark/SES/Resend) with user notification preferences and unsubscribe controls.
4. **Overlapping date-range locking** (prevent two approved loans from overlapping on the same tool via date-range conflict checks).
5. **Audit trail table** for all admin actions (listing removal, `Trusted Lender` toggles) with actor ID and reason.
6. **CSP header + rate limiting** on Convex HTTP endpoints and Clerk session hardening (MFA required for `admin` role).
7. **Automated E2E tests** (Playwright tests covering sign-in, tool CRUD, borrow/approve/return, and RBAC denial paths).
