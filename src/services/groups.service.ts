import { groupAccess } from "./group-access";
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
    const manager = currentUser.role_id === CONSTANTS.ROLE_ID.MANAGER_ID;
    if (
      !groupAccess(currentUser) ||
      (!manager && currentUser.role_id !== CONSTANTS.ROLE_ID.ADMIN_ID)
    )
      return { status: 403, message: "Access denied." };
    const branch_id = manager ? currentUser.branch_id : data.branch_id;
    if (manager && data.branch_id != null && data.branch_id !== branch_id)
      return { status: 403, message: "Access denied." };
    return await PrismaDBClient.$transaction(async (tx) => {
      if (
        branch_id != null &&
        (!Number.isSafeInteger(branch_id) ||
          !(await tx.branches.findFirst({
            where: { id: branch_id, org_id: currentUser.org_id },
            select: { id: true }
          })))
      )
        return { status: 400, message: "Select a valid branch." };
      const groupCode = await generateSequence(
        tx,
        currentUser.org_id,
        "GROUP",
        "G"
      );
      await tx.groups.create({
        data: {
          name: data.name,
          total_amount: data.total_amount,
          interest_amount: data.interest_amount,
          tenure: data.tenure,
          total_members: data.total_members,
          start_date: data.start_date,
          status: data.status,
          chit_config: data.chit_config,
          org_id: currentUser.org_id,
          branch_id,
          group_code: groupCode,
          created_by: currentUser.email
        }
      });
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.CUSTOMER.CREATE
      };
    });
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.CUSTOMER.CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.CREATE
    };
  }
};

export const getAll = async (currentUser: AuthRequest["user"]) => {
  const scope = groupAccess(currentUser);
  if (!scope) return { status: 403, message: "Access denied." };
  try {
    const groups = await GroupsRepository.getAll({
      where: scope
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
