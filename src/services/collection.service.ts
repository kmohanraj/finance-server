import { Prisma } from "@prisma/client";
import logger from "../utils/logger";
import * as CollectionRepository from "../repository/collection.repository";
import * as UserRepository from "../repository/users.repository";
import CONSTANTS from "../config/constants";
import { IStatus } from "../types/type";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export const create = async (
  data: Prisma.collectionsCreateInput,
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
      is_paid: true,
      created_by: currentUser.email
    };
    const collection = await CollectionRepository.create(payload);
    if (collection) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.COLLECTION.CREATE
      };
    }
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.COLLECTION.CREATE
    };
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
  id: number,
  userId: number
) => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  const payload = {
    ...data,
    updated_by: currentUser?.email
  };
  const update = await CollectionRepository.update(payload, { id });
  if (update) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.COLLECTION.UPDATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.COLLECTION.UPDATE
  };
};

export const getAllByCustomer = async (userId: number, customerId: number) => {
  try {
    const currentUser = await UserRepository.findByValue({ id: userId });
    if (currentUser) {
      const collections = await CollectionRepository.getAllByCustomer({
        orderBy: [{ updated_at: "desc" }],
        where: {
          customer_id: customerId
        }
      });
      if (collections) {
        return {
          status: STATUS_CODE.STATUS_200,
          message: collections
        };
      }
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
