import { Prisma } from "@prisma/client";
import logger from "../utils/logger";
import * as BranchRepository from "../repository/branch.repository";
import CONSTANTS from "../config/constants";
import { getCurrentRoleFlags } from "../utils/util";
const { MESSAGES, STATUS_CODE } = CONSTANTS;
import { AuthRequest } from "../types/type";

export const create = async (
  data: Prisma.branchesCreateInput,
  currentUser: AuthRequest["user"]
) => {
  try {
    const rolesFlags = getCurrentRoleFlags(Number(currentUser?.role_id));
    const isManager = rolesFlags.isManager;
    const isEmployeeNotCurrentUser = rolesFlags.isEmployee && !currentUser;
    if (isManager || isEmployeeNotCurrentUser) {
      return {
        status: STATUS_CODE.STATUS_401,
        message: MESSAGES.ERROR.USER.NO_ACCESS
      };
    }
    const payload = {
      ...data,
      org_id: currentUser?.org_id,
      created_by: currentUser?.email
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
  currentUser: AuthRequest["user"]
) => {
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

export const remove = async (branchId: number) => {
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

// eslint-disable-next-line no-unused-vars
export const getAll = async (user: AuthRequest["user"]) => {
  try {
    const rolesFlags = getCurrentRoleFlags(Number(user?.role_id));
    if (rolesFlags.isAdmin && user?.user_id) {
      const branch = await BranchRepository.getAll({
        orderBy: [{ updated_at: "desc" }],
        where: {
          org_id: Number(user?.org_id)
        }
      });
      if (branch) {
        return {
          status: CONSTANTS.STATUS_CODE.STATUS_200,
          message: branch
        };
      }
    }

    if (rolesFlags.isManager) {
      const branch = await BranchRepository.getAll({
        orderBy: [{ updated_at: "desc" }],
        where: {
          id: Number(user?.branch_id),
          org_id: Number(user?.org_id)
        }
      });
      if (branch) {
        return {
          status: CONSTANTS.STATUS_CODE.STATUS_200,
          message: branch
        };
      }
    }
    if (rolesFlags.isEmployee) {
      const branch = await BranchRepository.getAll({
        orderBy: [{ updated_at: "desc" }],
        where: {
          id: Number(user?.branch_id),
          org_id: Number(user?.org_id)
        }
      });
      if (branch) {
        return {
          status: CONSTANTS.STATUS_CODE.STATUS_200,
          message: branch
        };
      }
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
