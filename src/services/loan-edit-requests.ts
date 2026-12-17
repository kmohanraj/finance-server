import { audit } from "./audit";
import { customerAccess } from "./customer-access";
import { LoanEditRequestStatus, LoanStatus, Prisma } from "@prisma/client";
import { AuthRequest } from "../types/type";
import { getCurrentRoleFlags } from "../utils/util";
import { protectLoanHistory } from "./loan-protection";

type Actor = NonNullable<AuthRequest["user"]>;
const states = LoanEditRequestStatus;

export function scopedLoan(
  actor: AuthRequest["user"],
  loanId: number
): Prisma.loansWhereInput {
  const customers = customerAccess(actor);
  return customers && Number.isSafeInteger(loanId) && loanId > 0
    ? { id: loanId, deleted_at: null, customers }
    : { id: 0 };
}

export async function requireEditApproval(
  tx: Prisma.TransactionClient,
  actor: Actor,
  loanId: number,
  collectionId = 0
) {
  if (getCurrentRoleFlags(actor.role_id).isAdmin) return;
  const grant = await tx.loan_edit_requests.updateMany({
    where: {
      org_id: actor.org_id,
      loan_id: loanId,
      collection_id: collectionId,
      requested_by: actor.user_id,
      status: states.APPROVED
    },
    data: { status: states.USED }
  });
  if (!grant.count)
    return { status: 403, message: "An admin must approve this edit first." };
  const record = await tx.loan_edit_requests.findUniqueOrThrow({
    where: {
      loan_id_collection_id_requested_by: {
        loan_id: loanId,
        collection_id: collectionId,
        requested_by: actor.user_id
      }
    }
  });
  if (!record.decided_by || record.decided_by === actor.user_id)
    throw new Error("Invalid approval");
  return {
    approvalId: record.id,
    approvedBy: record.decided_by,
    approvedAt: record.decided_at
  };
}

export async function listPendingEditRequests(actor: AuthRequest["user"]) {
  if (!actor?.org_id || !getCurrentRoleFlags(actor.role_id).isAdmin) {
    return { status: 403, message: "Access denied." };
  }
  return protectLoanHistory(async (tx) => {
    const requests = await tx.loan_edit_requests.findMany({
      where: {
        org_id: actor.org_id,
        status: states.PENDING,
        loan: {
          deleted_at: null,
          status: { not: LoanStatus.CLOSED },
          customers: { org_id: actor.org_id, deleted_at: null }
        }
      },
      orderBy: { requested_at: "asc" },
      include: {
        loan: {
          select: { loan_number: true, customers: { select: { name: true } } }
        }
      }
    });
    return { status: 200, message: requests };
  });
}

type RequestAction =
  | { kind: "list" }
  | { kind: "request"; collectionId: number }
  | { kind: "decide"; requestId: number; decision: unknown };

export async function handleEditRequests(
  actor: AuthRequest["user"],
  loanId: number,
  action: RequestAction
) {
  if (!actor) return { status: 403, message: "Access denied." };
  if (!Number.isSafeInteger(loanId) || loanId <= 0)
    return { status: 400, message: "Select a valid loan." };
  const isAdmin = getCurrentRoleFlags(actor.role_id).isAdmin;
  return protectLoanHistory(async (tx) => {
    const loan = await tx.loans.findFirst({
      where: scopedLoan(actor, loanId)
    });
    if (!loan) return { status: 404, message: "Loan not found." };

    const scope = { org_id: actor.org_id, loan_id: loanId };
    if (action.kind === "list") {
      const requests = await tx.loan_edit_requests.findMany({
        where: {
          ...scope,
          ...(isAdmin ? {} : { requested_by: actor.user_id })
        },
        orderBy: { requested_at: "desc" }
      });
      return { status: 200, message: requests };
    }
    if (loan.status === LoanStatus.CLOSED)
      return { status: 409, message: "This loan is closed." };

    if (action.kind === "decide") {
      if (!isAdmin)
        return {
          status: 403,
          message: "Only an admin can review edit requests."
        };
      if (
        !Number.isSafeInteger(action.requestId) ||
        (action.decision !== states.APPROVED &&
          action.decision !== states.REJECTED)
      ) {
        return { status: 400, message: "Select a valid request and decision." };
      }
      const request = await tx.loan_edit_requests.findFirst({
        where: { ...scope, id: action.requestId, status: states.PENDING }
      });
      if (!request || request.requested_by === actor.user_id)
        return {
          status: 409,
          message: "A different admin must review a pending request."
        };
      const result = await tx.loan_edit_requests.updateMany({
        where: { ...scope, id: action.requestId, status: states.PENDING },
        data: {
          status: action.decision,
          decided_by: actor.user_id,
          decided_at: new Date()
        }
      });
      if (result.count)
        await audit(tx, actor, {
          action:
            action.decision === states.APPROVED
              ? "Edit approved"
              : "Edit rejected",
          reason: "Edit request reviewed",
          loan,
          collectionId: request.collection_id || undefined,
          approvalId: request.id,
          before: { status: "PENDING", requestedBy: request.requested_by },
          after: { status: action.decision }
        });
      return result.count
        ? { status: 200, message: "Request reviewed." }
        : { status: 409, message: "This request is no longer pending." };
    }

    if (isAdmin) return { status: 403, message: "Admins can edit directly." };
    const collectionId = action.collectionId;
    if (!Number.isSafeInteger(collectionId) || collectionId < 0) {
      return { status: 400, message: "Select a valid payment." };
    }
    if (
      collectionId &&
      !(await tx.collections.findFirst({
        where: { id: collectionId, loan_id: loanId, deleted_at: null },
        select: { id: true }
      }))
    )
      return { status: 404, message: "Payment not found." };

    const key = {
      loan_id: loanId,
      collection_id: collectionId,
      requested_by: actor.user_id
    };
    const existing = await tx.loan_edit_requests.findUnique({
      where: { loan_id_collection_id_requested_by: key }
    });
    if (
      existing?.status === states.APPROVED ||
      existing?.status === states.PENDING
    ) {
      return { status: 200, message: "An edit request already exists." };
    }
    const request = await tx.loan_edit_requests.upsert({
      where: { loan_id_collection_id_requested_by: key },
      create: { ...key, org_id: actor.org_id, requester_email: actor.email },
      update: {
        status: states.PENDING,
        requested_at: new Date(),
        decided_by: null,
        decided_at: null
      }
    });
    await audit(tx, actor, {
      action: "Edit requested",
      reason: "Edit access requested",
      loan,
      collectionId: collectionId || undefined,
      approvalId: request.id,
      before: {},
      after: { status: "PENDING" }
    });
    return { status: 200, message: "Edit request sent to your admin." };
  });
}
