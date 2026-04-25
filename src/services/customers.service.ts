/* eslint-disable indent */
import {
  customers,
  Prisma,
  loans,
  LoanStatus,
  CustomerType
} from "@prisma/client";
import logger from "../utils/logger";
import * as CustomerRepository from "../repository/customers.repository";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";
import { getCurrentRoleFlags } from "../utils/util";
import moment from "moment";
import { PrismaDBClient } from "../app";
import { generateSequence } from "./sequences.service";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export const create = async (
  data: Prisma.customersUncheckedCreateInput & {
    group_id: number;
    collection_type_id?: number;
  },
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  try {
    if (!currentUser?.org_id || !currentUser?.email) {
      return {
        status: STATUS_CODE.STATUS_400,
        message: "Missing required user information"
      };
    }

    await PrismaDBClient.$transaction(async (tx) => {
      const customerCode = await generateSequence(
        tx,
        currentUser?.org_id,
        "CUSTOMER",
        "C"
      );
      const { group_id, collection_type_id, ...customerData } = data;
      const payload = {
        ...customerData,
        customer_code: customerCode,
        org_id: currentUser?.org_id,
        created_by: currentUser?.email
      };
      const newCustomer = await tx.customers.create({ data: payload });
      if (group_id) {
        const memberCode = await generateSequence(
          tx,
          currentUser?.org_id,
          "MEMBER",
          "M"
        );
        await tx.group_members.create({
          data: {
            member_code: memberCode,
            customer_id: newCustomer?.id,
            group_id: group_id,
            collection_type_id: Number(collection_type_id),
            created_by: currentUser.email
          }
        });
      }
    });
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.CUSTOMER.CREATE
    };
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.CUSTOMER.CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.CREATE
    };
  }
};

export const update = async (
  data: Prisma.customersUncheckedUpdateInput,
  currentUser: AuthRequest["user"],
  id: number
) => {
  const payload = {
    ...data,
    org_id: currentUser?.org_id,
    updated_by: currentUser?.email
  };
  const update = await CustomerRepository.update(payload, { id });
  if (update) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.CUSTOMER.UPDATE
    };
  } else {
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.UPDATE
    };
  }
};

export const findByValue = async (
  id: number,
  currentUser: AuthRequest["user"]
) => {
  try {
    const query: Prisma.customersFindFirstArgs = {
      where: {
        id: id,
        deleted_at: null,
        org_id: Number(currentUser?.org_id)
      },
      include: {
        loans: true
      }
    };
    const customer = await CustomerRepository.findByValue(query);
    if (customer) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: customer
      };
    }
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.ALL
    };
  } catch (err) {
    logger.info(`{cause: ${err}}`);
  }
};

const getNextExpectedDate = (
  lastPaidAt: Date | null,
  startDate: Date,
  collectionTypeId: number
) => {
  const baseDate = lastPaidAt ? moment(lastPaidAt) : moment(startDate);

  switch (collectionTypeId) {
    case 1: // DAILY
      return baseDate.add(1, "day");

    case 2: // WEEKLY
      return baseDate.add(1, "week");

    case 3: // MONTHLY
      return baseDate.add(1, "month");

    default:
      return baseDate;
  }
};

const getLoanDrivesStatus = (loan: loans) => {
  const principalAmount = Number(loan.principal_amount);
  const interestAmount = Number(loan.interest_amount);
  const totalAmount = principalAmount + interestAmount;

  const collectionAmount = Number(loan.collection_amount);

  const today = moment().startOf("day");

  const endDate = loan.end_date ? moment(loan.end_date).startOf("day") : null;

  // 1️⃣ Settled (fully paid)
  if (collectionAmount >= totalAmount && loan.status === LoanStatus.ACTIVE) {
    return "Settled";
  }

  // 2️⃣ Closed (manual)
  if (loan.status === LoanStatus.CLOSED) {
    return "Closed";
  }

  // 3️⃣ Defaulted
  if (loan.status === LoanStatus.DEFAULTED) {
    return "Defaulted";
  }

  // 4️⃣ Overdue (past end date)
  if (endDate && today.isAfter(endDate)) {
    return "Overdue";
  }

  // 5️⃣ Late (missed expected collection)
  const expectedDate = getNextExpectedDate(
    loan.last_paid_at,
    loan.start_date,
    loan.collection_type_id
  ).startOf("day");

  if (today.isAfter(expectedDate)) {
    return "Late";
  }

  // 6️⃣ Active
  return "Active";
};

const getCollectionTypeLabel = (collectionTypeId: number) => {
  switch (collectionTypeId) {
    case 1:
      return "Daily";
    case 2:
      return "Weekly";
    case 3:
      return "Monthly";
    default:
      return null;
  }
};

const getCustomerFinalStatus = (loans: loans[]) => {
  if (!loans.length)
    return {
      status: "No Loans",
      collection_type: null
    };
  let finalStatus = "Closed";
  let collectionType = null;

  for (const loan of loans) {
    const status = getLoanDrivesStatus(loan);

    // Highest Priority → Active
    if (status === "Active") {
      return {
        status: "Active",
        collection_type: getCollectionTypeLabel(loan.collection_type_id)
      };
    }

    // Next priorities
    if (status === "Late") {
      finalStatus = "Late";
      collectionType = getCollectionTypeLabel(loan.collection_type_id);
    }

    if (status === "Overdue" && finalStatus !== "Late") {
      finalStatus = "Overdue";
      collectionType = getCollectionTypeLabel(loan.collection_type_id);
    }

    if (status === "Defaulted" && finalStatus === "Closed") {
      finalStatus = "Defaulted";
      collectionType = getCollectionTypeLabel(loan.collection_type_id);
    }
    if (status === "Settled") {
      finalStatus = "Settled";
      collectionType = getCollectionTypeLabel(loan.collection_type_id);
    }
  }

  return {
    status: finalStatus,
    collection_type: collectionType
  };
};

export const getAll = async (currentUser: AuthRequest["user"]) => {
  try {
    const roleFlags = getCurrentRoleFlags(Number(currentUser?.role_id));
    const selectedQuery = {
      id: true,
      name: true,
      customer_code: true,
      mobile: true,
      address: true,
      reference_name: true,
      reference_mobile: true,
      status: true,
      branch_id: true,
      org_id: true,
      assignee_user_id: true,
      latitude: true,
      longitude: true,
      created_by: true,
      updated_by: true,
      loans: true
    };
    const baseQuery = {
      select: selectedQuery,
      orderBy: [{ updated_at: "desc" as const }],
      where: {
        deleted_at: null,
        customer_type: CustomerType.LOAN,
        org_id: Number(currentUser?.org_id),

        ...(roleFlags.isAdmin
          ? {}
          : roleFlags.isEmployee
            ? {
                assignee_user_id: Number(currentUser?.user_id)
              }
            : {
                branch_id: Number(currentUser?.branch_id)
              })
      }
    };
    const customers = (await CustomerRepository.getAll({
      ...baseQuery
    })) as Array<customers & { loans: loans[] }>;
    const temp = customers?.map((customer) => {
      const loansData = customer.loans;
      const activeLoans = loansData.filter(
        (loan) => loan.status === LoanStatus.ACTIVE
      );
      const principalAmount = loansData.reduce(
        (acc, loan) => acc + Number(loan.principal_amount),
        0
      );
      const interestAmount = loansData.reduce(
        (acc, loan) => acc + Number(loan.interest_amount),
        0
      );
      const totalAmount = principalAmount + interestAmount;
      const collectionAmount = loansData.reduce(
        (acc, loan) => acc + Number(loan.collection_amount),
        0
      );
      const { status: loan_status, collection_type } = getCustomerFinalStatus(
        customer.loans
      );
      // eslint-disable-next-line @typescript-eslint/no-unused-vars, no-unused-vars
      const { loans: _loans, ...customerWithoutLoans } = customer;
      return {
        ...customerWithoutLoans,
        principal_amount: principalAmount,
        total_payable_amount: totalAmount,
        pending_amount: Number(totalAmount - collectionAmount),
        active_loans: activeLoans.length,
        loan_status,
        collection_type
      };
    });

    if (temp) {
      return {
        status: CONSTANTS.STATUS_CODE.STATUS_200,
        message: temp
      };
    }
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_500,
      message: "No Customers"
    };
  } catch (err) {
    logger.info(`${MESSAGES.ERROR.CUSTOMER.ALL}, { cause: ${err}}}`);
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.ALL
    };
  }
};

export const remove = async (customerId: number) => {
  try {
    const customer = await CustomerRepository.remove({ id: customerId });
    if (customer) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: "Customer deleted successfully"
      };
    }
    return {
      status: STATUS_CODE.STATUS_500,
      message: "Error"
    };
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.CUSTOMER.CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.CREATE
    };
  }
};
