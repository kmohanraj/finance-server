import { protectLoanHistory } from "./loan-protection";
import { scopedLoan } from "./loan-edit-requests";
import { audit, invalidReason, loanTerms, readReason } from "./audit";
import { AuthRequest } from "../types/type";

export function cancellation(
  actor: AuthRequest["user"],
  loanId: number,
  body: {
    reason?: unknown;
    decision?: unknown;
    requestId?: unknown;
  }
) {
  const reason = readReason(body.reason);
  if (!actor?.org_id || ![2, 3].includes(actor.role_id))
    return { status: 403, message: "Access denied." };
  if (!reason) return invalidReason;
  return protectLoanHistory(async (tx) => {
    const loan = await tx.loans.findFirst({ where: scopedLoan(actor, loanId) });
    if (!loan) return { status: 404, message: "Loan not found." };
    const scope = { org_id: actor.org_id, loan_id: loanId, status: "PENDING" };
    const pending = await tx.loan_cancellations.findFirst({ where: scope });
    const eligible =
      loan.status === "ACTIVE" &&
      (loan.collection_amount == null || loan.collection_amount.isZero()) &&
      !(await tx.collections.findFirst({
        where: { loan_id: loanId, deleted_at: null }
      }));
    if (body.decision === undefined) {
      if (!eligible || pending)
        return {
          status: 409,
          message:
            "Only active loans without payments or a pending request can be cancelled."
        };
      const request = await tx.loan_cancellations.create({
        data: {
          ...scope,
          reason,
          requested_by: actor.user_id,
          loan_version: loan.updated_at
        }
      });
      await audit(tx, actor, {
        action: "Cancellation requested",
        reason,
        loan,
        before: loanTerms(loan),
        after: { request: "Pending" },
        approvalId: request.id
      });
      return { status: 200, message: "Cancellation requested." };
    }
    if (actor.role_id !== 2 || pending?.requested_by === actor.user_id)
      return {
        status: 403,
        message: "A different admin must review this request."
      };
    if (
      !pending ||
      pending.id !== body.requestId ||
      (body.decision !== "APPROVED" && body.decision !== "REJECTED")
    )
      return { status: 409, message: "Refresh the pending requests." };
    const approve = body.decision === "APPROVED";
    if (approve && (!eligible || +loan.updated_at !== +pending.loan_version))
      return {
        status: 409,
        message:
          "The loan changed. Reject this request and review the latest loan."
      };
    const now = new Date();
    await tx.loan_cancellations.update({
      where: { id: pending.id, status: "PENDING" },
      data: {
        status: approve ? "APPROVED" : "REJECTED",
        decided_by: actor.user_id,
        decided_at: now
      }
    });
    if (approve) {
      await tx.loans.update({
        where: { id: loan.id, deleted_at: null },
        data: { deleted_at: now, deleted_by: actor.email }
      });
      await tx.loan_edit_requests.updateMany({
        where: { loan_id: loanId, status: { in: ["PENDING", "APPROVED"] } },
        data: { status: "REJECTED", decided_at: now, decided_by: actor.user_id }
      });
    }
    await audit(tx, actor, {
      action: approve ? "Loan cancelled" : "Cancellation rejected",
      reason,
      loan,
      before: {
        ...loanTerms(loan),
        requestedBy: pending.requested_by,
        requestReason: pending.reason
      },
      after: { request: approve ? "Cancelled" : "Rejected" },
      approvalId: pending.id,
      approvedBy: approve ? actor.user_id : null,
      approvedAt: approve ? now : null,
      delta: approve ? loan.principal_amount.negated() : undefined
    });
    return {
      status: 200,
      message: approve ? "Loan cancelled." : "Cancellation rejected."
    };
  });
}
