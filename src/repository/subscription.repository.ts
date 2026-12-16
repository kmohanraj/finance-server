import { Prisma } from "@prisma/client";
import { PrismaDBClient } from "../app";
import logger from "../utils/logger";
import CONSTANTS from "../config/constants";

const { SUBSCRIPTION } = CONSTANTS.MESSAGES.ERROR;

export const create = (data: Prisma.subscription_plansUncheckedCreateInput) =>
  PrismaDBClient.subscription_plans.create({ data });

export const update = (data: Prisma.subscription_plansUncheckedUpdateInput, id: number, updated_at: Date) =>
  PrismaDBClient.subscription_plans.update({ where: { id, updated_at }, data }).catch(error => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return null;
    throw error;
  });

export const findByValue = async (
  data: Prisma.subscription_plansWhereInput
) => {
  try {
    return await PrismaDBClient.subscription_plans.findFirst({ where: data });
  } catch (err) {
    logger.info(`${SUBSCRIPTION.FIND_BY_ID}, {cause: ${err}}`);
  }
};

export const findById = async (id: number) => {
  try {
    return await PrismaDBClient.subscription_plans.findUnique({
      where: { id }
    });
  } catch (err) {
    logger.info(`${SUBSCRIPTION.FIND_BY_ID}, {cause: ${err}}`);
  }
};

export const getAll = async () => {
  try {
    return await PrismaDBClient.subscription_plans.findMany({
      orderBy: [{ updated_at: "desc" }]
    });
  } catch (err) {
    logger.info(`${SUBSCRIPTION.GET_ALL}, {cause: ${err}}`);
  }
};
