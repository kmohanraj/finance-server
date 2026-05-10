import { Prisma } from "@prisma/client";
import * as ExpenseRepository from "../repository/expense.repository";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";

const { MESSAGES, STATUS_CODE, ROLE_ID } = CONSTANTS;

export const create = async (
  data: Prisma.expensesCreateInput & { branch_id: number },
  currentUser: AuthRequest["user"]
) => {
  const payload = {
    ...data,
    org_id: currentUser?.org_id,
    branch_id: data.branch_id ? data.branch_id : currentUser?.branch_id,
    created_by: currentUser?.email
  };

  const response = await ExpenseRepository.create(payload);
  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.EXPENSE.CREATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.EXPENSE.CREATE
  };
};

export const update = async (
  data: Prisma.expensesUpdateInput,
  id: number,
  currentUser: AuthRequest["user"]
) => {
  const payload = {
    ...data,
    updated_by: currentUser?.email
  };
  const response = await ExpenseRepository.update(payload, { id });
  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.EXPENSE.UPDATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.EXPENSE.UPDATE
  };
};

export const getAll = async (currentUser: AuthRequest["user"]) => {
  let response;
  switch (currentUser?.role_id) {
    case ROLE_ID.ADMIN_ID:
      response = await ExpenseRepository.getAll({
        where: {
          org_id: Number(currentUser.org_id)
        },
        include: {
          branches: {
            select: {
              name: true
            }
          },
          users: {
            select: {
              name: true
            }
          }
        },
        orderBy: [{ updated_at: "desc" }]
      });
      break;
    case ROLE_ID.MANAGER_ID:
      response = await ExpenseRepository.getAll({
        where: {
          org_id: Number(currentUser.org_id),
          branch_id: Number(currentUser.branch_id)
        },
        include: {
          users: {
            select: {
              name: true
            }
          }
        },
        orderBy: [{ updated_at: "desc" }]
      });
      break;
    case ROLE_ID.EMPLOYEE_ID:
      response = await ExpenseRepository.getAll({
        where: {
          user_id: Number(currentUser.user_id),
          branch_id: Number(currentUser.branch_id)
        },
        include: {
          users: {
            select: {
              name: true
            }
          }
        },
        orderBy: [{ updated_at: "desc" }]
      });
      break;
    default:
      response = await ExpenseRepository.getAll({
        orderBy: [{ updated_at: "desc" }]
      });
  }

  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: response
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.EXPENSE.ALL
  };
};

export const hardRemove = async (
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (currentUser?.user_id) {
    // It is hard delete
    const response = await ExpenseRepository.remove({ id: id });
    if (response) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.EXPENSE.DELETE
      };
    }
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.EXPENSE.DELETE
  };
};
