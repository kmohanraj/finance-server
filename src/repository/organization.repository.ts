import { Prisma } from "@prisma/client";
import { PrismaDBClient } from "../app";
import CONSTANTS from "../config/constants";
import logger from "../utils/logger";

const { ORGANIZATION } = CONSTANTS.MESSAGES.ERROR;

// Helper to handle errors and logging
const handleDbOperation = async <T>(
  operation: () => Promise<T>,
  errorMsg: string
) => {
  try {
    return await operation();
  } catch (err) {
    logger.info(`${errorMsg} {cause: ${err}}`);
    return err;
  }
};

export const create = async (data: Prisma.organizationsUncheckedCreateInput) =>
  handleDbOperation(
    () => PrismaDBClient.organizations.create({ data }),
    ORGANIZATION.CREATE
  );

export const findMany = async (data?: Prisma.organizationsFindManyArgs) =>
  handleDbOperation(
    () => PrismaDBClient.organizations.findMany(data),
    ORGANIZATION.GET_ALL
  );

export const findByValue = async (data: Prisma.organizationsWhereInput) =>
  handleDbOperation(
    () => PrismaDBClient.organizations.findFirst({ where: data }),
    ORGANIZATION.FIND_BY_ID
  );

export const findByUnique = async (
  data: Prisma.organizationsWhereUniqueInput
) =>
  handleDbOperation(
    () => PrismaDBClient.organizations.findUnique({ where: data }),
    ORGANIZATION.EXISTS
  );

export const softDelete = async (
  condition: Prisma.organizationsWhereUniqueInput
  // userEmail: string
) =>
  handleDbOperation(
    () =>
      PrismaDBClient.organizations.update({
        where: condition,
        // data: { deleted_at: new Date(), deleted_by: userEmail }
        data: { is_active: false }
      }),
    ORGANIZATION.DELETE
  );

export const remove = async (condition: Prisma.organizationsWhereUniqueInput) =>
  handleDbOperation(
    () =>
      PrismaDBClient.$transaction([
        PrismaDBClient.collections.deleteMany({
          where: {
            customers: {
              org_id: condition.id
            }
          }
        }),
        PrismaDBClient.customers.deleteMany({
          where: {
            org_id: condition.id
          }
        }),
        PrismaDBClient.branches.deleteMany({
          where: {
            org_id: condition.id
          }
        }),
        PrismaDBClient.users.deleteMany({
          where: {
            org_id: condition.id,
            roles: {
              name: { not: "Super Admin" }
            }
          }
        }),
        PrismaDBClient.organizations.delete({
          where: {
            id: condition.id
          }
        })
      ]),
    "Error removing organization and related entities"
  );

export const changeStatus = async (
  condition: Prisma.organizationsWhereUniqueInput,
  status: boolean,
  userEmail: string
) =>
  handleDbOperation(
    () =>
      PrismaDBClient.organizations.update({
        where: condition,
        data: { is_active: status, updated_by: userEmail }
      }),
    ORGANIZATION.STATUS
  );

export const update = async (
  data: Prisma.organizationsUncheckedUpdateInput,
  condition: Prisma.organizationsWhereUniqueInput
) =>
  handleDbOperation(
    () =>
      PrismaDBClient.organizations.update({
        data,
        where: condition
      }),
    ORGANIZATION.UPDATE
  );
