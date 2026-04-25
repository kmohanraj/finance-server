import logger from "../utils/logger";
import { PrismaDBClient } from "../app";
import { Prisma } from "@prisma/client";
import CONSTANTS from "../config/constants";

const { ERROR } = CONSTANTS.MESSAGES;

export const create = async (
  data: Prisma.customersCreateInput | Prisma.customersUncheckedCreateInput,
  select?: Prisma.customersSelect
) => {
  try {
    console.log("data in repo", { data });
    return await PrismaDBClient.customers.create({ data, select });
  } catch (err) {
    logger.info(
      `${ERROR.CUSTOMER.CREATE}, { cause: ${err}, payload: ${JSON.stringify(
        data
      )}}`
    );
  }
};

export const update = async (
  data: Prisma.customersUncheckedUpdateInput,
  condition: Prisma.customersWhereUniqueInput
) => {
  try {
    return await PrismaDBClient.customers.update({
      data: data,
      where: condition
    });
  } catch (err) {
    logger.info(
      `${ERROR.CUSTOMER.UPDATE}, {cause: ${err}, payload: ${JSON.stringify(
        data
      )}}`
    );
  }
};

export const findByValue = async (data: Prisma.customersFindManyArgs) => {
  try {
    return await PrismaDBClient.customers.findFirst(data);
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};

export const remove = async (condition: Prisma.customersWhereUniqueInput) => {
  try {
    return await PrismaDBClient.customers.delete({ where: condition });
  } catch (err) {
    logger.error("error");
  }
};

export const getAll = async (data?: Prisma.customersFindManyArgs) => {
  try {
    return await PrismaDBClient.customers.findMany(data);
  } catch (err) {
    logger.error("error");
  }
};
