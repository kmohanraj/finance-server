import { Prisma } from "@prisma/client";
import { PrismaDBClient } from "../app";
import logger from "../util/logger";
import CONSTANTS from "../config/constants";

const { ERROR } = CONSTANTS.MESSAGES;

export const create = async (
  data: Prisma.branchesCreateInput | Prisma.branchesUncheckedCreateInput,
  select?: Prisma.branchesSelect
) => {
  try {
    return await PrismaDBClient.branches.create({ data, select });
  } catch (err) {
    logger.info(
      `${ERROR.BRANCH.CREATE}, {cause: ${err}, payload: ${JSON.stringify(
        data
      )}}`
    );
  }
};
export const update = async (
  data: Prisma.branchesUncheckedUpdateInput,
  condition: Prisma.branchesWhereUniqueInput
) => {
  try {
    return await PrismaDBClient.branches.update({
      data: data,
      where: condition
    });
  } catch (err) {
    logger.info(
      `${ERROR.BRANCH.UPDATE}, {cause: ${err}, payload: ${JSON.stringify(
        data
      )}}`
    );
  }
};

export const remove = async (condition: Prisma.branchesWhereUniqueInput) => {
  try {
    return await PrismaDBClient.branches.delete({ where: condition });
  } catch (err) {
    logger.error("error");
  }
};

export const getAll = async (data?: Prisma.branchesFindManyArgs) => {
  try {
    return await PrismaDBClient.branches.findMany(data);
  } catch (err) {
    logger.error("error");
  }
};
