import { LoanStatus, Prisma } from "@prisma/client";
import * as LoanRepository from "../repository/loan.repository";
import * as CustomerRepository from "../repository/customers.repository";
import logger from "../utils/logger";
import CONSTANTS from "../config/constants";
import { AuthRequest } from "../types/type";
import { generateCode } from "../utils/util";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export const create = async (
  data: Prisma.loansCreateInput,
  customerId?: number,
  currentUser?: AuthRequest["user"]
) => {
  try {
    const checkCustomer = await CustomerRepository.findByValue({
      where: {
        id: customerId
      }
    });
    if (currentUser && checkCustomer) {
      const payload: Prisma.loansUncheckedCreateInput = {
        ...data,
        customer_id: Number(customerId),
        created_by: currentUser?.email as string
      };
      const customer = await LoanRepository.create({ data: payload });
      if (customer) {
        const loanNumber = generateCode("L", customer?.id);
        await LoanRepository.update(
          { loan_number: loanNumber },
          { id: customer.id }
        );

        return {
          status: STATUS_CODE.STATUS_200,
          message: MESSAGES.SUCCESS.CUSTOMER.CREATE
        };
      }
    }

    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.CREATE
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
  data: Prisma.loansUpdateInput,
  loanId: number,
  currentUser: AuthRequest["user"]
) => {
  try {
    if (currentUser) {
      data.updated_by = currentUser?.email;
      const updatedLoan = await LoanRepository.update(data, { id: loanId });
      if (updatedLoan) {
        return {
          status: STATUS_CODE.STATUS_200,
          message: MESSAGES.SUCCESS.LOAN.UPDATE
        };
      }
    }
    return {
      status: STATUS_CODE.STATUS_404,
      message: MESSAGES.ERROR.LOAN.NOT_FOUND
    };
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.LOAN.UPDATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.LOAN.UPDATE
    };
  }
};
export const findByValue = async (customerId: number) => {
  try {
    const query: Prisma.loansFindFirstArgs = {
      orderBy: [{ status: "asc" }, { updated_at: "desc" }],
      where: {
        customer_id: customerId,
        deleted_at: null
      }
    };
    const loans = await LoanRepository.findByValue(query);
    if (loans) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: loans ?? []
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

export const getByLoanId = async (loanId: number) => {
  try {
    const query: Prisma.loansFindFirstArgs = {
      where: {
        id: loanId,
        deleted_at: null
      },
      orderBy: [{ status: "asc" }, { updated_at: "desc" }],
      include: {
        collections: true
      }
    };
    const loans = await LoanRepository.findFirst(query);
    if (loans) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: loans ?? []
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

export const updateStatus = async (
  loanId: number,
  customerId: number,
  status: LoanStatus
) => {
  try {
    const loan = await LoanRepository.findByValue({
      where: {
        id: loanId,
        customer_id: customerId
      }
    });
    if (loan) {
      const updatedLoan = await LoanRepository.update(
        {
          status: LoanStatus[status as keyof typeof LoanStatus]
        },
        { id: loanId }
      );
      if (updatedLoan) {
        return {
          status: STATUS_CODE.STATUS_200,
          message: MESSAGES.SUCCESS.LOAN.CLOSE
        };
      } else {
        return {
          status: STATUS_CODE.STATUS_500,
          message: MESSAGES.ERROR.LOAN.CLOSE
        };
      }
    } else {
      return {
        status: STATUS_CODE.STATUS_404,
        message: MESSAGES.ERROR.LOAN.NOT_FOUND
      };
    }
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.LOAN.CLOSE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.LOAN.CLOSE
    };
  }
};
