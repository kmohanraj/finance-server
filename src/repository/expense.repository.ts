import { Prisma } from "@prisma/client";
import { PrismaDBClient } from "../app";
import logger from "../utils/logger";
import CONSTANTS from "../config/constants";

const { ERROR } = CONSTANTS.MESSAGES;

export const create = async (
  data: Prisma.expensesCreateInput | Prisma.expensesUncheckedCreateInput,
  select?: Prisma.expensesSelect
) => {
  try {
    return await PrismaDBClient.expenses.create({ data, select });
  } catch (err) {
    logger.info(
      `${ERROR.EXPENSE.CREATE}, {cause: ${err}, payload: ${JSON.stringify(data)}}`
    );
  }
};

export const update = async (
  data: Prisma.expensesUpdateInput,
  condition: Prisma.expensesWhereUniqueInput
) => {
  try {
    return await PrismaDBClient.expenses.update({
      data: data,
      where: condition
    });
  } catch (err) {
    logger.info(
      `${ERROR.EXPENSE.UPDATE}, {cause: ${err}, payload: ${JSON.stringify(data)}}`
    );
  }
};

export const findByValue = async (data: Prisma.expensesWhereUniqueInput) => {
  try {
    return await PrismaDBClient.expenses.findFirst({ where: data });
  } catch (err) {
    logger.info(`${ERROR.EXPENSE.FIND_BY_ID}, {cause: ${err}}`);
  }
};

export const getAll = async (data: Prisma.expensesFindManyArgs) => {
  try {
    return await PrismaDBClient.expenses.findMany(data);
  } catch (err) {
    logger.info(`{error: ${err}}`);
  }
};

export const remove = async (condition: Prisma.expensesWhereUniqueInput) => {
  try {
    return await PrismaDBClient.expenses.delete({ where: condition });
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};
