import { groupMemberAccess } from "./group-access";
import { AuthRequest } from "../types/type";
import { customers, Prisma } from "@prisma/client";
import logger from "../utils/logger";
import * as GroupMembersRepository from "../repository/group_members.repository";
import CONSTANTS from "../config/constants";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export const findByValue = async (groupId: number, actor: AuthRequest["user"]) => {
  try {
    const query: Prisma.group_membersFindManyArgs = {
      include: {
        customers: true
      },
      orderBy: [{ updated_at: "desc" }],
      where: groupMemberAccess(actor, groupId)
    };
    const members = await GroupMembersRepository.findByValue(query);
    const transformMembers = members?.map(
      (member: (typeof members)[0] & { customers?: customers }) => {
        return {
          id: member.id,
          code: member.member_code,
          name: member.customers?.name,
          mobile: member.customers?.mobile,
          collection_amount: member.collection_amount,
          address: member.customers?.address,
          reference_name: member.customers?.reference_name,
          reference_mobile: member.customers?.reference_mobile,
          branch_id: member.customers?.branch_id,
          assignee_user_id: member?.customers?.assignee_user_id,
          is_winner: member.is_winner,
          last_paid_at: member.last_paid_at,
          collection_type_id: member.collection_type_id,
          group_id: member.group_id
        };
      }
    );
    if (transformMembers) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: transformMembers ?? []
      };
    }
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.ALL
    };
  } catch (err) {
    logger.info(`{cause: ${err}}`);
    return { status: 500, message: "Unable to load members." };
  }
};
