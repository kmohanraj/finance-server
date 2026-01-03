import { Prisma } from "@prisma/client";
import * as UserRepository from "../repository/users.repository";
import * as ExpenseRepository from "../repository/expense.repository";
import CONSTANTS from "../config/constants";

const { MESSAGES, STATUS_CODE, ROLE_ID } = CONSTANTS;

export const create = async (
  data: Prisma.expensesCreateInput,
  currentUserId: number
) => {
  const currentUser = await UserRepository.findByValue({ id: currentUserId });
  const payload = {
    ...data,
    org_id: currentUser?.org_id,
    branch_id: currentUser?.branch_id ?? null,
    created_by: currentUser?.email
  };

  const response = await ExpenseRepository.create(payload);
  console.log("---response", { response });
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
  userId: number
) => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  const payload = {
    ...data,
    updated_by: currentUser?.email
  };
  const response = await ExpenseRepository.update(payload, { id });
  console.log("---response", { response });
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

export const getAll = async (userId: number) => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  let response;
  switch (currentUser?.role_id) {
    case ROLE_ID.ADMIN_ID:
      response = await ExpenseRepository.getAll({
        where: {
          org_id: Number(currentUser.org_id)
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
        orderBy: [{ updated_at: "desc" }]
      });
      break;
    case ROLE_ID.EMPLOYEE_ID:
      response = await ExpenseRepository.getAll({
        where: {
          branch_id: Number(currentUser.org_id)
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
