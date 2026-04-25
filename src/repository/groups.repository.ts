import logger from "../utils/logger";
import { PrismaDBClient } from "../app";
import { Prisma } from "@prisma/client";
import CONSTANTS from "../config/constants";

const { ERROR } = CONSTANTS.MESSAGES;

export const create = async (
  data: Prisma.groupsUncheckedCreateInput,
  select?: Prisma.groupsSelect
) => {
  try {
    console.log("data in repo", { data });
    return await PrismaDBClient.groups.create({ data, select });
  } catch (err) {
    logger.info(
      `${ERROR.CUSTOMER.CREATE}, { cause: ${err}, payload: ${JSON.stringify(
        data
      )}}`
    );
  }
};

export const update = async (
  data: Prisma.groupsUncheckedUpdateInput,
  condition: Prisma.groupsWhereUniqueInput
) => {
  try {
    return await PrismaDBClient.groups.update({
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

export const findByValue = async (data: Prisma.groupsFindManyArgs) => {
  try {
    return await PrismaDBClient.groups.findFirst(data);
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};

export const remove = async (condition: Prisma.groupsWhereUniqueInput) => {
  try {
    return await PrismaDBClient.groups.delete({ where: condition });
  } catch (err) {
    logger.error("error");
  }
};

export const getAll = async (data?: Prisma.groupsFindManyArgs) => {
  try {
    return await PrismaDBClient.groups.findMany(data);
  } catch (err) {
    logger.error("error");
  }
};
