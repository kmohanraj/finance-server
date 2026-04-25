import logger from "../utils/logger";
import { PrismaDBClient } from "../app";
import { Prisma } from "@prisma/client";
import CONSTANTS from "../config/constants";

const { ERROR } = CONSTANTS.MESSAGES;

export const create = async (
  data:
    | Prisma.group_collectionsCreateInput
    | Prisma.group_collectionsUncheckedCreateInput,
  select?: Prisma.group_collectionsSelect
) => {
  try {
    return await PrismaDBClient.group_collections.create({ data, select });
  } catch (err) {
    logger.info(
      `${ERROR.COLLECTION.CREATE}, {cause: ${err}, payload: ${JSON.stringify(
        data
      )}}`
    );
  }
};

export const update = async (
  data: Prisma.group_collectionsUpdateInput,
  condition: Prisma.group_collectionsWhereUniqueInput
) => {
  try {
    return await PrismaDBClient.group_collections.update({
      data: data,
      where: condition
    });
  } catch (err) {
    logger.info(
      `${ERROR.COLLECTION.UPDATE}, {cause: ${err}, payload: ${JSON.stringify(
        data
      )}}`
    );
  }
};

export const getAllByCustomer = async (
  data: Prisma.group_collectionsFindManyArgs
) => {
  try {
    return await PrismaDBClient.group_collections.findMany(data);
  } catch (err) {
    logger.info(
      `${ERROR.COLLECTION.ALL}, {cause: ${err}, payload: ${JSON.stringify(
        data
      )}}`
    );
  }
};

export const deleteCollection = async (
  condition: Prisma.group_collectionsWhereUniqueInput
) => {
  try {
    return await PrismaDBClient.group_collections.delete({ where: condition });
  } catch (err) {
    logger.info(
      `${ERROR.COLLECTION.DELETE}, {cause: ${err}, condition: ${JSON.stringify(
        condition
      )}}`
    );
  }
};
