import logger from "../utils/logger";
import { PrismaDBClient } from "../app";
import { Prisma } from "@prisma/client";

export const create = async (data: Prisma.loansCreateArgs) => {
  try {
    return await PrismaDBClient.loans.create(data);
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};
export const update = async (
  data: Prisma.loansUpdateInput,
  condition: Prisma.loansWhereUniqueInput
) => {
  try {
    return await PrismaDBClient.loans.update({
      data: data,
      where: condition
    });
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};

export const findByValue = async (data: Prisma.loansFindManyArgs) => {
  try {
    return await PrismaDBClient.loans.findMany(data);
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};

export const findFirst = async (data: Prisma.loansFindManyArgs) => {
  try {
    return await PrismaDBClient.loans.findFirst(data);
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};

export const getAll = async (data?: Prisma.loansFindManyArgs) => {
  try {
    return await PrismaDBClient.loans.findMany(data);
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};

export const remove = async (condition: Prisma.loansWhereUniqueInput) => {
  try {
    return await PrismaDBClient.loans.delete({ where: condition });
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};
