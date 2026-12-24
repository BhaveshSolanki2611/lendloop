export type Role = "user" | "admin";
export type LoanStatus = "pending" | "approved" | "declined" | "returned";

export interface Actor {
  userId: string;
  role: Role;
}

export function canEditOrDeleteTool(actor: Actor, ownerId: string): boolean {
  return actor.role === "admin" || actor.userId === ownerId;
}

export function canViewAllLoans(actor: Actor): boolean {
  return actor.role === "admin";
}

export function canSetTrustedLender(actor: Actor): boolean {
  return actor.role === "admin";
}

export function canTransitionLoan(
  actor: Actor,
  loan: { lenderId: string; borrowerId: string; status: LoanStatus },
  nextStatus: LoanStatus
): { allowed: boolean; reason?: string } {
  const isLender = actor.userId === loan.lenderId;
  const isBorrower = actor.userId === loan.borrowerId;
  const isAdmin = actor.role === "admin";

  if (!isLender && !isBorrower && !isAdmin) {
    return { allowed: false, reason: "Not a participant on this loan." };
  }

  if (nextStatus === "approved" || nextStatus === "declined") {
    if (!isLender && !isAdmin) {
      return { allowed: false, reason: "Only the tool owner can approve or decline." };
    }
    if (loan.status !== "pending") {
      return { allowed: false, reason: `Cannot move from ${loan.status} to ${nextStatus}.` };
    }
    return { allowed: true };
  }

  if (nextStatus === "returned") {
    if (!isLender && !isBorrower && !isAdmin) {
      return { allowed: false, reason: "Unauthorized return action." };
    }
    if (loan.status !== "approved") {
      return { allowed: false, reason: "Only approved loans can be marked returned." };
    }
    return { allowed: true };
  }

  return { allowed: false, reason: "Unsupported loan status transition." };
}

export function validateDateRange(
  startDate: string,
  endDate: string
): { valid: boolean; reason?: string } {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(startDate) || !iso.test(endDate)) {
    return { valid: false, reason: "Dates must use YYYY-MM-DD format." };
  }
  const s = Date.parse(`${startDate}T00:00:00Z`);
  const e = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e)) {
    return { valid: false, reason: "Invalid calendar date." };
  }
  if (e < s) {
    return { valid: false, reason: "End date must be on or after start date." };
  }
  const maxDays = 90;
  if ((e - s) / 86400000 > maxDays) {
    return { valid: false, reason: `Loan duration cannot exceed ${maxDays} days.` };
  }
  return { valid: true };
}
