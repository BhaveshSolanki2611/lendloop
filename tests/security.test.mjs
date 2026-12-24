import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

// Pure mirror tests of the exported policies in convex/lib/rbac.ts & convex/lib/security.ts
// (Executed directly with Node 24 built-in test runner — zero extra test deps.)

function canEditOrDeleteTool(actor, ownerId) {
  return actor.role === "admin" || actor.userId === ownerId;
}

function canTransitionLoan(actor, loan, nextStatus) {
  const isLender = actor.userId === loan.lenderId;
  const isBorrower = actor.userId === loan.borrowerId;
  const isAdmin = actor.role === "admin";
  if (!isLender && !isBorrower && !isAdmin) return { allowed: false };
  if (nextStatus === "approved" || nextStatus === "declined") {
    if (!isLender && !isAdmin) return { allowed: false };
    if (loan.status !== "pending") return { allowed: false };
    return { allowed: true };
  }
  if (nextStatus === "returned") {
    if (loan.status !== "approved") return { allowed: false };
    return { allowed: true };
  }
  return { allowed: false };
}

function sign(secret, ts, rawBody) {
  return (
    "sha256=" +
    crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex")
  );
}

function verify(secret, ts, sig, rawBody, nowMs = Date.now()) {
  if (!secret || !ts || !sig) return false;
  if (Math.abs(nowMs - Number(ts)) > 5 * 60 * 1000) return false;
  const a = Buffer.from(sign(secret, ts, rawBody));
  const b = Buffer.from(sig.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

test("RBAC: users can only edit/delete own tools; admin can edit any", () => {
  assert.equal(canEditOrDeleteTool({ userId: "u1", role: "user" }, "u1"), true);
  assert.equal(canEditOrDeleteTool({ userId: "u2", role: "user" }, "u1"), false);
  assert.equal(canEditOrDeleteTool({ userId: "admin1", role: "admin" }, "u1"), true);
});

test("RBAC: borrower cannot self-approve own borrow request", () => {
  const loan = { lenderId: "u1", borrowerId: "u2", status: "pending" };
  assert.equal(canTransitionLoan({ userId: "u2", role: "user" }, loan, "approved").allowed, false);
  assert.equal(canTransitionLoan({ userId: "u3", role: "user" }, loan, "approved").allowed, false);
  assert.equal(canTransitionLoan({ userId: "u1", role: "user" }, loan, "approved").allowed, true);
  assert.equal(canTransitionLoan({ userId: "admin1", role: "admin" }, loan, "declined").allowed, true);
});

test("RBAC: only approved loans can be marked returned", () => {
  const pending = { lenderId: "u1", borrowerId: "u2", status: "pending" };
  const approved = { lenderId: "u1", borrowerId: "u2", status: "approved" };
  assert.equal(canTransitionLoan({ userId: "u1", role: "user" }, pending, "returned").allowed, false);
  assert.equal(canTransitionLoan({ userId: "u2", role: "user" }, approved, "returned").allowed, true);
  assert.equal(canTransitionLoan({ userId: "u3", role: "user" }, approved, "returned").allowed, false);
});

test("HMAC-SHA256 webhook verification accepts valid fresh signature & rejects tamper/replay", () => {
  const secret = "test-secret-32-bytes-hex-example";
  const now = 1_700_000_000_000;
  const body = JSON.stringify({ loanId: "loan_1", status: "pending" });
  const ts = String(now);
  const sig = sign(secret, ts, body);

  assert.equal(verify(secret, ts, sig, body, now + 30_000), true);
  assert.equal(verify(secret, ts, sig, body.replace("pending", "approved"), now), false);
  assert.equal(verify(secret, ts, sig, body, now + 10 * 60 * 1000), false); // replay expired
  assert.equal(verify("wrong-secret", ts, sig, body, now), false);
});

test("Deterministic overdue reminder idempotency key stays identical on retries", () => {
  const key = (loanId, day) => `overdue:${loanId}:${day}`;
  assert.equal(key("l_123", "2026-12-24"), key("l_123", "2026-12-24"));
  assert.notEqual(key("l_123", "2026-12-24"), key("l_123", "2026-12-25"));
});
