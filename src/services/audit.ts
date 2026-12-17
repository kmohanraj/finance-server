import { Prisma, loans, collections } from "@prisma/client";
import { AuthRequest } from "../types/type";

export type Actor = NonNullable<AuthRequest["user"]>;
export const readReason = (value: unknown) =>
  typeof value === "string" && value.trim().length <= 500 ? value.trim() : "";
export const invalidReason = {
  status: 400,
  message: "Enter a reason of up to 500 characters."
};

export const loanTerms = (row: loans) => ({
  principal: row.principal_amount.toFixed(2),
  interest: row.interest_amount.toFixed(2),
  monthlyRate: row.interest_rate?.toString() ?? null,
  schedule: row.collection_type_id,
  tenure: row.tenure,
  start: row.start_date.toISOString(),
  end: row.end_date.toISOString(),
  status: row.status,
  collected: row.collection_amount?.toFixed(2) ?? "0.00"
});
export const payment = (row: collections, loan: loans) => ({
  amount: row.amount.toFixed(2),
  mode: row.payment_mode,
  note: row.description,
  referenceSuffix: row.payment_reference
    ? "…" + row.payment_reference.slice(-4)
    : null,
  pending: loan.principal_amount
    .plus(loan.interest_amount)
    .minus(loan.collection_amount ?? 0)
    .toFixed(2),
  reversed: !!row.deleted_at
});

type Event = {
  action:
    | "Signed in"
    | "Sign-in failed"
    | "Signed out"
    | "Password changed"
    | "Mobile session unlocked"
    | "Recovery assigned"
    | "Repayment submitted"
    | "Repayment confirmed"
    | "Repayment rejected"
    | "Shortage written off"
    | "Settlement opened"
    | "Day started"
    | "Day submitted"
    | "Day approved"
    | "Day returned"
    | "Day reopened"
    | "Day settings changed"
    | "Customer archived"
    | "Loan modified"
    | "Loan status changed"
    | "Collection modified"
    | "Collection reversed"
    | "Cancellation requested"
    | "Loan cancelled"
    | "Cancellation rejected"
    | "Expense modified"
    | "Expense approved"
    | "Expense rejected"
    | "Edit requested"
    | "Edit approved"
    | "Edit rejected";
  reason: string;
  before: Prisma.InputJsonObject;
  after: Prisma.InputJsonObject;
  delta?: Prisma.Decimal;
  loan?: loans;
  customerId?: number;
  branchId?: number | null;
  collectionId?: number;
  expenseId?: number;
  approvalId?: number;
  approvedBy?: number | null;
  approvedAt?: Date | null;
};

export async function audit(
  tx: Prisma.TransactionClient,
  actor: Actor,
  event: Event
) {
  const customerId = event.customerId ?? event.loan?.customer_id;
  let customer;
  if (customerId) {
    customer = await tx.customers.findFirstOrThrow({
      where: { id: customerId, org_id: actor.org_id },
      select: { name: true, customer_code: true, branch_id: true }
    });
  }
  const branchId = customer?.branch_id ?? event.branchId;
  let branch;
  if (branchId) {
    branch = await tx.branches.findFirst({
      where: { id: branchId, org_id: actor.org_id },
      select: { name: true }
    });
  }
  await tx.audit_logs.create({
    data: {
      org_id: actor.org_id,
      branch_id: branchId,
      branch_name: branch?.name,
      customer_id: customerId,
      customer_name: customer?.name,
      customer_code: customer?.customer_code,
      loan_id: event.loan?.id,
      loan_number: event.loan?.loan_number,
      collection_id: event.collectionId,
      expense_id: event.expenseId,
      action: event.action,
      actor_id: actor.user_id,
      actor_name: actor.name || actor.email,
      actor_role: actor.role_id,
      reason: event.reason,
      before_values: event.before,
      after_values: event.after,
      amount_delta: event.delta,
      approval_id: event.approvalId,
      approved_by: event.approvedBy,
      approved_at: event.approvedAt
    }
  });
}
