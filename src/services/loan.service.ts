import { scheduleAllowed } from "./plan-features";
import { audit, loanTerms, invalidReason, readReason } from "./audit";
import { customerAccess } from "./customer-access";
import { requireEditApproval, scopedLoan } from "./loan-edit-requests";
import { isLoanPaid, protectLoanHistory } from "./loan-protection";
import { CustomerType, LoanStatus, Prisma } from "@prisma/client";
import * as LoanRepository from "../repository/loan.repository";
import logger from "../utils/logger";
import CONSTANTS from "../config/constants";
import { AuthRequest } from "../types/type";
import { generateCode, getCurrentRoleFlags, getLoanDueStatus, getTimeZone } from "../utils/util";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export const create = async (
  data: Prisma.loansUncheckedCreateInput,
  customerId?: number,
  currentUser?: AuthRequest["user"],
) => {
  const customers = customerAccess(currentUser);
  if (!currentUser || !customers || !customerId || !Number.isSafeInteger(customerId) || customerId < 1) {
    return { status: 404, message: "Customer not found." };
  }
  if (!data || typeof data !== "object") return { status: 400, message: "Provide loan details." };
  const { principal_amount, interest_amount, interest_rate, collection_type_id, tenure, start_date, end_date } = data;

  return protectLoanHistory(async (tx) => {
    if (!scheduleAllowed(currentUser.features, Number(collection_type_id)))
      return { status: 403, message: "Collection schedule disabled for this plan." };
    const customer = await tx.customers.findFirst({
      where: { ...customers, id: customerId, status: true },
      select: { id: true },
    });
    if (!customer) return { status: 404, message: "Customer not found." };

    const loan = await tx.loans.create({
      data: {
        customer_id: customer.id, principal_amount, interest_amount, interest_rate,
        collection_type_id, tenure, start_date, end_date, created_by: currentUser.email,
      },
      select: { id: true },
    });
    await tx.loans.update({ where: { id: loan.id }, data: { loan_number: generateCode("L", loan.id) } });
    return { status: 200, message: MESSAGES.SUCCESS.CUSTOMER.CREATE };
  });
};

export const update = async (
  data: Prisma.loansUpdateInput & { reason?: string },
  loanId: number,
  customerId: number,
  currentUser: AuthRequest["user"],
) => {
  if (!currentUser) return { status: 403, message: "Access denied." };
  if (!data || typeof data !== "object") return { status: 400, message: "Provide loan details." };
  const reason = readReason(data.reason);
  if (!reason) return invalidReason;
  if (data.status !== undefined || data.deleted_at !== undefined || data.customers !== undefined) {
    return { status: 400, message: "Use the loan status action to close or reopen a loan." };
  }
  const { principal_amount, interest_amount, interest_rate, collection_type_id, tenure, start_date, end_date } = data;

  return protectLoanHistory(async (tx) => {
    const loan = await tx.loans.findFirst({
      where: { ...scopedLoan(currentUser, loanId), customer_id: customerId }
    });
    if (!loan) return { status: 404, message: MESSAGES.ERROR.LOAN.NOT_FOUND };
    if (loan.status === LoanStatus.CLOSED) return { status: 409, message: "This loan is closed." };

    if (loan.collection_type_id !== Number(collection_type_id) && !scheduleAllowed(currentUser.features, Number(collection_type_id)))
      return { status: 403, message: "Collection schedule disabled for this plan." };
    const grant = await requireEditApproval(tx, currentUser, loanId);
    if (grant?.status) return grant;

    const updated = await tx.loans.update({
      where: { id: loanId },
      data: { principal_amount, interest_amount, interest_rate, collection_type_id, tenure, start_date, end_date, updated_by: currentUser.email },
    });
    await audit(tx, currentUser, {
      action: "Loan modified",
      reason,
      loan,
      before: loanTerms(loan),
      after: loanTerms(updated),
      delta: updated.principal_amount.minus(loan.principal_amount),
      ...grant
    });
    return { status: 200, message: MESSAGES.SUCCESS.LOAN.UPDATE };
  });
};
export const listForReport = async (currentUser: AuthRequest["user"], includeCollections = true) => {
  const orgId = Number(currentUser?.org_id);
  const { isAdmin, isManager, isEmployee } = getCurrentRoleFlags(Number(currentUser?.role_id));
  const scope: Prisma.customersWhereInput = {
    org_id: orgId,
    branches: { is: { org_id: orgId } },
    customer_type: CustomerType.LOAN
  };
  if (isManager || isEmployee) scope.branch_id = Number(currentUser?.branch_id);
  if (isEmployee) scope.assignee_user_id = Number(currentUser?.user_id);
  if (
    (!isAdmin && !isManager && !isEmployee) ||
    [scope.org_id, scope.branch_id, scope.assignee_user_id].some(
      (id) => id !== undefined && (!Number.isInteger(id) || Number(id) <= 0)
    )
  ) {
    return { status: STATUS_CODE.STATUS_403, message: "Missing loan report access scope" };
  }

  const loans = await LoanRepository.getAll({
    where: { deleted_at: null, customers: { is: scope } },
    orderBy: [{ customers: { updated_at: "desc" } }, { status: "asc" }, { updated_at: "desc" }, { id: "desc" }],
    select: {
      id: true,
      customer_id: true,
      loan_number: true,
      principal_amount: true,
      interest_amount: true,
      collection_amount: true,
      collection_type_id: true,
      tenure: true,
      start_date: true,
      end_date: true,
      status: true,
      _count: { select: { collections: { where: { deleted_at: null } } } },
      ...(includeCollections ? {
        collections: {
          where: { deleted_at: null },
          orderBy: [{ created_at: "desc" }, { id: "desc" }],
          select: {
            id: true, amount: true, payment_mode: true, payment_reference: true,
            description: true, created_at: true, created_by: true, updated_by: true,
          },
        },
      } : {}),
      customers: {
        select: {
          customer_code: true,
          name: true,
          mobile: true,
          branch_id: true,
          branches: { select: { name: true } }
        }
      }
    }
  });
  if (!loans) {
    return { status: STATUS_CODE.STATUS_500, message: "Failed to load report loans" };
  }
  const now = getTimeZone();
  return {
    status: STATUS_CODE.STATUS_200,
    message: loans.map(({ _count, ...loan }) => ({
      ...loan, due_status: getLoanDueStatus(loan, _count.collections, now),
    })),
  };
};

export const findByValue = async (customerId: number, actor: AuthRequest["user"]) => {
  const customers = customerAccess(actor);
  if (!customers || !Number.isSafeInteger(customerId) || customerId < 1) {
    return { status: 404, message: "Customer not found." };
  }
  try {
    const query: Prisma.loansFindManyArgs = {
      include: { _count: { select: { collections: { where: { deleted_at: null } } } } },
      orderBy: [{ status: "asc" }, { updated_at: "desc" }],
      where: {
        customer_id: customerId,
        customers,
        deleted_at: null
      }
    };
    const loans = await LoanRepository.findByValue(query);
    if (loans) {
      const now = getTimeZone();
      return {
        status: STATUS_CODE.STATUS_200,
        message: loans.map((loan) => ({
          ...loan,
          due_status: getLoanDueStatus(
            loan,
            (loan as typeof loan & { _count: { collections: number } })._count.collections,
            now
          ),
        }))
      };
    }
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.ALL
    };
  } catch (err) {
    logger.info(`{cause: ${err}}`);
    return { status: 500, message: "Unable to load loans." };
  }
};

export const getByLoanId = async (loanId: number, customerId: number, actor: AuthRequest["user"]) => {
  if (!Number.isSafeInteger(customerId) || customerId < 1) return { status: 404, message: "Loan not found." };
  try {
    const query: Prisma.loansFindFirstArgs = {
      where: {
        ...scopedLoan(actor, loanId),
        customer_id: customerId
      },
      orderBy: [{ status: "asc" }, { updated_at: "desc" }],
      include: {
        collections: { where: { deleted_at: null } }
      }
    };
    const loans = await LoanRepository.findFirst(query);
    if (loans) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: {
          ...loans,
          due_status: getLoanDueStatus(loans,
            (loans as typeof loans & { collections: { deleted_at: Date | null }[] }).collections
              .filter((payment) => !payment.deleted_at).length),
        }
      };
    }
    return {
      status: 404,
      message: "Loan not found."
    };
  } catch (err) {
    logger.info(`{cause: ${err}}`);
    return { status: 500, message: "Unable to load the loan." };
  }
};

export const updateStatus = async (
  loanId: number,
  customerId: number,
  status: LoanStatus,
  actor: AuthRequest["user"],
  reasonInput?: unknown
) => {
  if (!actor?.org_id || !getCurrentRoleFlags(actor.role_id).isAdmin) {
    return { status: 403, message: "Only an admin can change the loan status." };
  }
  const reason = readReason(reasonInput);
  if (!reason) return invalidReason;
  if (!Object.values(LoanStatus).includes(status)) return { status: 400, message: "Invalid loan status." };

  return protectLoanHistory(async (db) => {
    const scope = { ...scopedLoan(actor, loanId), customer_id: customerId };
    const loan = await db.loans.findFirst({ where: scope });
    if (!loan) return { status: 404, message: MESSAGES.ERROR.LOAN.NOT_FOUND };
    if (status === LoanStatus.CLOSED && !isLoanPaid(loan)) {
      return { status: 409, message: "Collect the outstanding principal and interest before closing this loan." };
    }
    await db.loans.update({ where: { id: loan.id }, data: { status, updated_by: actor.email } });
    await audit(db, actor, {
      action: "Loan status changed",
      reason,
      loan,
      before: { status: loan.status },
      after: { status }
    });
    return { status: 200, message: MESSAGES.SUCCESS.LOAN.CLOSE };
  });
};
