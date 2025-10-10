import { Prisma } from "@prisma/client";
import logger from "../util/logger";
import * as BranchRepository from "../repository/branch.repository";
import * as UserRepository from "../repository/users.repository";
import CONSTANTS from "../config/constants";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export const create = async (
  data: Prisma.branchesCreateInput,
  currentUserId: number
) => {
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
      created_by: currentUser.email
    };
    const branch = await BranchRepository.create(payload);
    if (branch) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.BRANCH.CREATE
      };
    }
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.BRANCH.CREATE
    };
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.BRANCH.CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.BRANCH.CREATE
    };
  }
};

export const update = async (
  data: Prisma.branchesUpdateInput,
  id: number,
  userId: number
) => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  const payload = {
    ...data,
    updated_by: currentUser?.email
  };
  const update = await BranchRepository.update(payload, { id });
  if (update) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.BRANCH.UPDATE
    };
  } else {
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.BRANCH.UPDATE
    };
  }
};

export const remove = async (userId: number, branchId: number) => {
  try {
    const customer = await BranchRepository.remove({ id: branchId });
    if (customer) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.BRANCH.DELETE
      };
    }
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.BRANCH.DELETE
    };
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.BRANCH.DELETE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.BRANCH.DELETE
    };
  }
};

export const getAll = async () => {
  try {
    const branch = await BranchRepository.getAll({
      orderBy: [{ updated_at: "desc" }]
    });
    if (branch) {
      return {
        status: CONSTANTS.STATUS_CODE.STATUS_200,
        message: branch
      };
    }
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_500,
      message: CONSTANTS.MESSAGES.ERROR.BRANCH.ALL
    };
  } catch (err) {
    logger.info(`${MESSAGES.ERROR.BRANCH.CREATE}, { cause: ${err}}}`);
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_500,
      message: CONSTANTS.MESSAGES.ERROR.BRANCH.ALL
    };
  }
};
