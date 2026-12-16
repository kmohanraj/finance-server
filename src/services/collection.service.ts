import { paymentDay } from "./day-management";
import { audit, payment, invalidReason, readReason } from "./audit";
import { getCurrentRoleFlags } from "../utils/util";
import { requireEditApproval, scopedLoan } from "./loan-edit-requests";
import { LoanStatus, Prisma } from "@prisma/client";
import logger from "../utils/logger";
import * as CollectionRepository from "../repository/collection.repository";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";
import { protectLoanHistory } from "./loan-protection";
import { getToday } from "../utils/util";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

type CollectionAction = "CREATE" | "UPDATE" | "DELETE";

type CollectionTxInput = {
  action: CollectionAction;
  data?: any;
  loanId: number;
  collectionId?: number;
  currentUser: AuthRequest["user"];
};

export const handleCollectionTransaction = async ({
  action,
  data,
  loanId,
  collectionId,
  currentUser
}: CollectionTxInput): Promise<IStatus> => {
  if (
    !currentUser ||
    (action === "DELETE" && !getCurrentRoleFlags(currentUser.role_id).isAdmin)
  ) {
    return { status: 403, message: "Access denied." };
  }
  return protectLoanHistory(async (tx) => {
    const loan = await tx.loans.findFirst({
      where: scopedLoan(currentUser, loanId),
      include: { customers: { select: { deleted_at: true, branch_id: true } } }
    });
    if (!loan) return { status: 404, message: "Loan not found." };
    if (loan.status === LoanStatus.CLOSED || loan.customers.deleted_at) {
      return {
        status: 409,
        message:
          "Payments for a closed loan or archived customer can’t be changed."
      };
    }

    let dayId: number | null = null;
    if (action !== "CREATE" && collectionId) {
      const payment = await tx.collections.findFirst({
        where: { id: collectionId, loan_id: loanId, deleted_at: null },
        select: { work_day_id: true }
      });
      dayId = payment?.work_day_id ?? null;
      if (dayId && !(await tx.work_days.findFirst({ where: { id: dayId, status: "OPEN" } })))
        return { status: 409, message: "Return or reopen the settlement before changing this payment." };
    }
    const touchDay = async () => {
      if (dayId) await tx.work_days.update({ where: { id: dayId }, data: { revision: { increment: 1 } } });
    };
    switch (action) {
      case "CREATE": {
        const amount = Number(data?.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          return { status: 400, message: "Enter a valid payment amount." };
        }
        const { payment_mode, payment_reference, description } = data;
        const day = await paymentDay(tx, currentUser, loan.customers.branch_id);
        if (day === false) return { status: 409, message: "No open settlement for this branch today. Check your branch or ask a reviewer to return or reopen the settlement." };
        dayId = day;
        await touchDay();
        await tx.collections.create({
          data: {
            work_day_id: dayId,
            collector_id: currentUser.user_id,
            collection_branch_id: loan.customers.branch_id,
            amount,
            payment_mode,
            payment_reference,
            description,
            loan_id: loanId,
            created_by: currentUser.email
          }
        });

        await tx.loans.update({
          where: { id: loanId },
          data: {
            collection_amount: { increment: amount },
            last_paid_at: getToday()
          }
        });

        return {
          status: STATUS_CODE.STATUS_200,
          message: MESSAGES.SUCCESS.COLLECTION.CREATE
        };
      }

      case "UPDATE": {
        const amount = Number(data?.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          return { status: 400, message: "Enter a valid payment amount." };
        }
        const existingCollection = await tx.collections.findFirst({
          where: { id: collectionId, loan_id: loanId, deleted_at: null }
        });
        if (!existingCollection || !collectionId)
          return { status: 404, message: "Payment not found." };

        const reason = readReason(data.description);
        if (!reason) return invalidReason;
        const grant = await requireEditApproval(
          tx,
          currentUser,
          loanId,
          collectionId
        );
        if (grant?.status) return grant;

        const { payment_mode, payment_reference, description } = data;
        await touchDay();
        const updated = await tx.collections.update({
          where: { id: existingCollection.id },
          data: {
            amount,
            payment_mode,
            payment_reference,
            description,
            updated_by: currentUser.email
          }
        });
        const diffAmount = updated.amount.minus(existingCollection.amount);
        let balance = loan;
        if (!diffAmount.isZero()) {
          const result = await tx.loans.update({
            where: { id: loanId },
            data: { collection_amount: { increment: diffAmount } }
          });
          balance = { ...loan, ...result };
        }
        await audit(tx, currentUser, {
          action: "Collection modified",
          loan,
          reason,
          collectionId,
          before: payment(existingCollection, loan),
          after: payment(updated, balance),
          delta: diffAmount,
          ...grant
        });

        return {
          status: STATUS_CODE.STATUS_200,
          message: MESSAGES.SUCCESS.COLLECTION.UPDATE
        };
      }

      case "DELETE": {
        const reason = readReason(data?.reason);
        if (!reason) return invalidReason;
        if (!collectionId)
          return { status: 404, message: "Payment not found." };
        await touchDay();
        const collection = await tx.collections.update({
          where: { id: collectionId, loan_id: loanId, deleted_at: null },
          data: { deleted_at: new Date(), deleted_by: currentUser.email }
        });
        const latest = await tx.collections.findFirst({
          where: { loan_id: loanId, deleted_at: null },
          orderBy: { created_at: "desc" }
        });
        const balance = await tx.loans.update({
          where: { id: loanId },
          data: {
            collection_amount: { decrement: collection.amount },
            last_paid_at: latest?.created_at ?? null,
            updated_by: currentUser?.email
          }
        });

        await audit(tx, currentUser, {
          action: "Collection reversed",
          loan,
          reason,
          collectionId,
          before: payment({ ...collection, deleted_at: null }, loan),
          after: payment(collection, balance),
          delta: collection.amount.negated()
        });
        await tx.loan_edit_requests.updateMany({
          where: {
            loan_id: loanId,
            collection_id: collection.id,
            status: { in: ["PENDING", "APPROVED"] }
          },
          data: {
            status: "REJECTED",
            decided_at: new Date(),
            decided_by: currentUser.user_id
          }
        });

        return {
          status: STATUS_CODE.STATUS_200,
          message: "Collection reversed."
        };
      }

      default:
        throw new Error("Invalid collection action");
    }
  });
};

export const create = async (
  data: Prisma.collectionsCreateInput,
  loanId: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  try {
    const response = await handleCollectionTransaction({
      action: "CREATE",
      data,
      loanId,
      currentUser
    });
    return response;
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.COLLECTION.CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.CREATE
    };
  }
};

export const update = async (
  data: Prisma.collectionsUpdateInput,
  loanId: number,
  collectionId: number,
  currentUser: AuthRequest["user"]
) => {
  if (typeof data?.description !== "string" || !data.description.trim()) {
    return {
      status: STATUS_CODE.STATUS_400,
      message: "Enter a note to edit this payment."
    };
  }
  const response = await handleCollectionTransaction({
    action: "UPDATE",
    data: { ...data, description: data.description.trim() },
    loanId,
    collectionId,
    currentUser
  });
  return response;
};

export const getAllByCustomer = async (
  customerId: number,
  loanId: number,
  actor: AuthRequest["user"],
  collectionId?: number
) => {
  if (
    !Number.isSafeInteger(customerId) ||
    customerId < 1 ||
    (collectionId !== undefined &&
      (!Number.isSafeInteger(collectionId) || collectionId < 1))
  ) {
    return { status: 404, message: "Payment history not found." };
  }
  try {
    const collections = await CollectionRepository.getAllByCustomer({
      orderBy: [{ updated_at: "desc" }],
      where: {
        ...(collectionId === undefined ? {} : { id: collectionId }),
        deleted_at: null,
        loans: { ...scopedLoan(actor, loanId), customer_id: customerId }
      }
    });
    if (collections) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: collections
      };
    }

    return {
      status: STATUS_CODE.STATUS_500,
      message: "No collections"
    };
  } catch (err) {
    logger.info(`${MESSAGES.ERROR.COLLECTION.CREATE}, { cause: ${err}}}`);
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_500,
      message: "No Collection"
    };
  }
};

export const deleteCollection = async (
  loanId: number,
  collectionId: number,
  currentUser: AuthRequest["user"],
  reason?: unknown
) => {
  const response = await handleCollectionTransaction({
    action: "DELETE",
    data: { reason },
    loanId,
    collectionId,
    currentUser: currentUser
  });
  return response;
};
