import { groupMemberAccess } from "./group-access";
import { Prisma } from "@prisma/client";
import logger from "../utils/logger";
import * as GroupCollectionRepository from "../repository/group_collections.repository";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";
import { PrismaDBClient } from "../app";
import { getToday } from "../utils/util";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

interface TransactionResult {
  status: number;
  message: string;
}

type CollectionAction = "CREATE" | "UPDATE" | "DELETE";

type CollectionTxInput = {
  action: CollectionAction;
  data?: any;
  groupId: number;
  memberId: number;
  amount?: number;
  collectionId?: number;
  currentUser: AuthRequest["user"];
};

export const handleCollectionTransaction = async ({
  action,
  data,
  groupId,
  memberId,
  amount = 0,
  currentUser
}: CollectionTxInput): Promise<TransactionResult> => {
  return PrismaDBClient.$transaction(async (tx) => {
    if (!Number.isSafeInteger(memberId) || memberId < 1) {
      return { status: 404, message: "Group member not found." };
    }
    const member = await tx.group_members.findFirst({
      where: { AND: [groupMemberAccess(currentUser, groupId), { id: memberId }] },
      select: { id: true },
    });
    if (!member) return { status: 404, message: "Group member not found." };
    switch (action) {
      case "CREATE": {
        if (!Number.isFinite(amount) || amount <= 0) {
          return { status: 400, message: "Enter a valid payment amount." };
        }
        const { payment_mode, payment_ref } = data;
        await tx.group_collections.create({
          data: {
            amount, payment_mode, payment_ref,
            group_id: groupId,
            group_member_id: memberId,
            created_by: currentUser?.email
          }
        });

        await tx.group_members.update({
          where: { id: memberId },
          data: {
            collection_amount: { increment: amount },
            last_paid_at: getToday()
          }
        });

        return {
          status: STATUS_CODE.STATUS_200,
          message: MESSAGES.SUCCESS.COLLECTION.CREATE
        };
      }

      // Group payment corrections are not supported by the public routes.
      case "UPDATE":
      case "DELETE":
        return { status: 405, message: "Group payment corrections are unavailable." };

      default:
        throw new Error("Invalid collection action");
    }
  });
};

export const create = async (
  data: Prisma.group_collectionsCreateInput,
  groupId: number,
  memberId: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  try {
    return await handleCollectionTransaction({
      action: "CREATE",
      data,
      groupId,
      memberId,
      amount: Number(data?.amount),
      currentUser,
    });
  } catch (err) {
    logger.error(`${MESSAGES.ERROR.COLLECTION.CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.CREATE
    };
  }
};

export const update = async (
  data: Prisma.collectionsUpdateInput,
  groupId: number,
  memberId: number,
  collectionId: number,
  currentUser: AuthRequest["user"]
) => {
  return handleCollectionTransaction({
    action: "UPDATE",
    data,
    groupId,
    memberId,
    collectionId,
    currentUser
  });
};

export const getAllByCustomer = async (groupId: number, memberId: number, actor: AuthRequest["user"]) => {
  if (!Number.isSafeInteger(memberId) || memberId < 1) return { status: 404, message: "Group member not found." };
  try {
    const collections = await GroupCollectionRepository.getAllByCustomer({
      orderBy: [{ updated_at: "desc" }],
      where: {
        group_id: groupId,
        group_member_id: memberId,
        group_members: groupMemberAccess(actor, groupId),
      }
    });
    if (collections) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: collections
      };
    }

    return {
      status: STATUS_CODE.STATUS_500,
      message: "No collections"
    };
  } catch (err) {
    logger.info(`${MESSAGES.ERROR.COLLECTION.CREATE}, { cause: ${err}}}`);
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_500,
      message: "No Collection"
    };
  }
};

export const deleteCollection = async (
  groupId: number,
  memberId: number,
  collectionId: number,
  currentUser: AuthRequest["user"]
) => {
  // const deleteCol = await CollectionRepository.deleteCollection({ id });
  return handleCollectionTransaction({
    action: "DELETE",
    groupId,
    memberId,
    collectionId,
    currentUser: currentUser
  });
};
