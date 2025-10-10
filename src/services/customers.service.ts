import { Prisma } from "@prisma/client";
import logger from "../util/logger";
import * as UserRepository from "../repository/users.repository";
import * as CustomerRepository from "../repository/customers.repository";
// import * as CollectionRepository from "../repository/collection.repository";
import CONSTANTS from "../config/constants";
import { IStatus } from "../types/type";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export const create = async (
  data: Prisma.customersCreateInput,
  currentUserId: number
): Promise<IStatus> => {
  try {
    const currentUser = await UserRepository.findByValue({ id: currentUserId });
    if (!currentUser) {
      return {
        status: STATUS_CODE.STATUS_401,
        message: MESSAGES.ERROR.USER.USER_INVALID
      };
    }
    const payload = {
      ...data,
      created_by: currentUser.email,
      days_of_interest: Number(data.days_of_interest)
    };
    const customer = (await CustomerRepository.create(
      payload
    )) as unknown as Prisma.customersSelect;
    if (customer) {
      // const today = new Date().toLocaleString(undefined, {
      //   timeZone: "Asia/Kolkata"
      // });
      // const nextBillCycle = new Date(today);
      // nextBillCycle.setDate(
      //   nextBillCycle.getDate() + Number(customer.days_of_interest)
      // );
      // const payload = {
      //   amount: 100,
      //   customer_id: Number(customer?.id),
      //   next_bill_cycle: nextBillCycle
      // };
      // await CollectionRepository.create(payload);
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.CUSTOMER.CREATE
      };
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
  userId: number,
  id: number,
  data: Prisma.customersUpdateInput
) => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  const payload = {
    ...data,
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

export const getAll = async () => {
  try {
    const customers = await CustomerRepository.getAll({
      orderBy: [{ updated_at: "desc" }],
      where: {
        deleted_at: null
      }
    });
    if (customers) {
      return {
        status: CONSTANTS.STATUS_CODE.STATUS_200,
        message: customers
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
