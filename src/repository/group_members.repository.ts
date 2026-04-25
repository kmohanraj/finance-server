import logger from "../utils/logger";
import { PrismaDBClient } from "../app";
import { Prisma } from "@prisma/client";

export const getAll = async (data?: Prisma.group_membersFindManyArgs) => {
  try {
    return await PrismaDBClient.group_members.findMany(data);
  } catch (err) {
    logger.error("error");
  }
};

export const findByValue = async (data: Prisma.group_membersFindManyArgs) => {
  try {
    return await PrismaDBClient.group_members.findMany(data);
  } catch (err) {
    logger.error(`{cause: ${err}}`);
  }
};
