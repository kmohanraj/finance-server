import { SubscriptionConflict } from "./current-subscription";
import { LoanStatus, Prisma } from "@prisma/client";
import { PrismaDBClient } from "../app";
import { IStatus } from "../types/type";
import logger from "../utils/logger";

type LoanBalance = {
  principal_amount: Prisma.Decimal;
  interest_amount: Prisma.Decimal;
  collection_amount: Prisma.Decimal | null;
};

export const isLoanPaid = (loan: LoanBalance) =>
  (loan.collection_amount ?? new Prisma.Decimal(0)).gte(
    loan.principal_amount.plus(loan.interest_amount)
  );

export const hasUnfinishedLoans = async (
  db: Prisma.TransactionClient,
  customers: Prisma.customersWhereInput
) => {
  const loans = await db.loans.findMany({
    where: { deleted_at: null, customers },
    select: {
      principal_amount: true,
      interest_amount: true,
      collection_amount: true,
      status: true
    }
  });
  return loans.some(
    (loan) => loan.status === LoanStatus.DEFAULTED || !isLoanPaid(loan)
  );
};

export const hasLoanHistory = async (
  db: Prisma.TransactionClient,
  customers: Prisma.customersWhereInput
) =>
  Boolean(
    await db.loans.findFirst({ where: { customers }, select: { id: true } })
  );

export const protectLoanHistory = async (
  action: (db: Prisma.TransactionClient) => Promise<IStatus>
): Promise<IStatus> => {
  try {
    return await PrismaDBClient.$transaction(action, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    });
  } catch (error) {
    if (error instanceof SubscriptionConflict) return { status: 409, message: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2034")
        return {
          status: 409,
          message: "Related records changed. Refresh and try again."
        };
      if (error.code === "P2025")
        return { status: 404, message: "The record could not be found." };
      if (error.code === "P2003")
        return { status: 409, message: "Related records prevent this change." };
    }
    logger.error("Could not complete loan-protected change", error);
    return {
      status: 500,
      message: "Unable to complete the change. Try again."
    };
  }
};
