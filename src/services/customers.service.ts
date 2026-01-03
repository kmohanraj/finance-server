/* eslint-disable indent */
import { customers, Prisma, collections } from "@prisma/client";
import logger from "../utils/logger";
import * as UserRepository from "../repository/users.repository";
import * as CustomerRepository from "../repository/customers.repository";
import CONSTANTS from "../config/constants";
import { IStatus } from "../types/type";
import { getCurrentRoleFlags, getCustomerDueDetails } from "../utils/util";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

type CustomerWithCollections = customers & { collections: collections[] };

export const create = async (
  data: Prisma.customersCreateInput,
  currentUserId: number
): Promise<IStatus> => {
  try {
    const currentUser = await UserRepository.findByValue({ id: currentUserId });
    if (!currentUser) {
      return {
        status: STATUS_CODE.STATUS_401,
        message: MESSAGES.ERROR.USER.NO_ACCESS
      };
    }
    const payload = {
      ...data,
      org_id: currentUser?.org_id,
      created_by: currentUser?.email,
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
  data: Prisma.customersUncheckedUpdateInput
) => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  const payload = {
    ...data,
    org_id:
      typeof currentUser?.org_id === "number" ? currentUser.org_id : undefined,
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

export const findByValue = async (userId: number, id: number) => {
  try {
    const currentUser = await UserRepository.findByValue({ id: userId });
    const query = {
      where: {
        id: id,
        deleted_at: null,
        org_id: Number(currentUser?.org_id)
      },
      include: {
        collections: true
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

export const getAll = async (userId: number) => {
  try {
    const currentUser = await UserRepository.findByValue({ id: userId });
    const roleFlags = getCurrentRoleFlags(Number(currentUser?.role_id));
    const query = roleFlags.isAdmin
      ? {
          orderBy: [{ updated_at: "desc" as const }],
          where: {
            deleted_at: null,
            org_id: Number(currentUser?.org_id)
          },
          include: {
            collections: true
          }
        }
      : {
          orderBy: [{ updated_at: "desc" as const }],
          where: {
            deleted_at: null,
            branch_id: Number(currentUser?.branch_id),
            org_id: Number(currentUser?.org_id)
          },
          include: {
            collections: true
          }
        };
    const customers = await CustomerRepository.getAll(query);
    if (customers) {
      const result = customers.map((customer) => {
        const status = getCustomerDueDetails({
          startDate: customer.start_date,
          endDate: customer.end_date,
          duesCount: customer.days_of_interest,
          collectionType: customer.collection_type_id,
          isActive: customer.is_active as boolean,
          collections: (customer as CustomerWithCollections).collections,
          totalAmount:
            Number(customer.principal_amount) +
            Number(customer.interest_amount),
          totalCollectedAmount: (
            customer as CustomerWithCollections
          ).collections.reduce(
            (acc: number, current: { amount: unknown }) =>
              acc + Number(current.amount),
            0
          )
        });
        return { ...customer, status: status };
      });

      return {
        status: CONSTANTS.STATUS_CODE.STATUS_200,
        message: result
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
