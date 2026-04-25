import { Prisma } from "@prisma/client";
import logger from "../utils/logger";
import * as GroupsRepository from "../repository/groups.repository";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";
import { PrismaDBClient } from "../app";
import { generateSequence } from "./sequences.service";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export const create = async (
  data: Prisma.groupsUncheckedCreateInput,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  try {
    if (!currentUser?.org_id || !currentUser?.email) {
      return {
        status: STATUS_CODE.STATUS_400,
        message: "Invalid user data"
      };
    }
    await PrismaDBClient.$transaction(async (tx) => {
      const groupCode = await generateSequence(
        tx,
        currentUser.org_id,
        "GROUP",
        "G"
      );
      await tx.groups.create({
        data: {
          ...data,
          org_id: currentUser.org_id,
          group_code: groupCode,
          created_by: currentUser.email
        }
      });
    });
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.CUSTOMER.CREATE
    };
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.CUSTOMER.CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.CREATE
    };
  }
};

export const getAll = async (currentUser: AuthRequest["user"]) => {
  try {
    const groups = await GroupsRepository.getAll({
      where: { org_id: currentUser?.org_id }
    });
    return {
      status: STATUS_CODE.STATUS_200,
      message: groups
    };
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.GROUP.GET_ALL}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.GROUP.GET_ALL
    };
  }
};
