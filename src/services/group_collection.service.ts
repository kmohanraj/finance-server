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
  currentUser?: { email?: string };
};

export const handleCollectionTransaction = async ({
  action,
  data,
  groupId,
  memberId,
  amount = 0,
  collectionId,
  currentUser
}: CollectionTxInput): Promise<TransactionResult> => {
  return PrismaDBClient.$transaction(async (tx) => {
    switch (action) {
      case "CREATE": {
        if (!memberId) {
          throw new Error("Loan ID is required for update");
        }
        // eslint-disable-next-line @typescript-eslint/no-unused-vars, no-unused-vars
        const { loans: _loans, ...collectionData } = data;
        await tx.group_collections.create({
          data: {
            ...collectionData,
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

      case "UPDATE": {
        if (!collectionId) {
          throw new Error("collectionId is required for update");
        }
        // 1️ Read old collection amount
        const existingCollection = await tx.collections.findUnique({
          where: { id: collectionId },
          select: { amount: true }
        });

        if (!existingCollection) {
          throw new Error("Collection not found");
        }
        const oldAmount = existingCollection.amount;
        const newAmount = data.amount;

        const diffAmount = Number(newAmount) - Number(oldAmount);
        // 2 Update collection
        await tx.collections.update({
          where: { id: collectionId },
          data: { ...data, updated_by: currentUser?.email }
        });

        // adjust only if amount changed
        if (data.amount !== 0) {
          await tx.loans.update({
            where: { id: memberId },
            data: {
              collection_amount: { increment: diffAmount }
            }
          });
        }

        return {
          status: STATUS_CODE.STATUS_200,
          message: MESSAGES.SUCCESS.COLLECTION.UPDATE
        };
      }

      case "DELETE": {
        const collection = await tx.collections.delete({
          where: { id: collectionId }
        });

        await tx.loans.update({
          where: { id: memberId },
          data: {
            collection_amount: { decrement: collection.amount },
            updated_by: currentUser?.email
          }
        });

        return {
          status: STATUS_CODE.STATUS_200,
          message: MESSAGES.SUCCESS.COLLECTION.DELETE
        };
      }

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
    const response = await handleCollectionTransaction({
      action: "CREATE",
      data,
      groupId,
      memberId,
      amount: Number(data.amount),
      currentUser
    });
    if (response) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.COLLECTION.CREATE
      };
    }
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.COLLECTION.CREATE
    };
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
  const response = await handleCollectionTransaction({
    action: "UPDATE",
    data,
    groupId,
    memberId,
    collectionId,
    currentUser
  });
  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.COLLECTION.UPDATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.COLLECTION.UPDATE
  };
};

export const getAllByCustomer = async (groupId: number, memberId: number) => {
  try {
    const collections = await GroupCollectionRepository.getAllByCustomer({
      orderBy: [{ updated_at: "desc" }],
      where: {
        group_id: groupId,
        group_member_id: memberId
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
  const response = await handleCollectionTransaction({
    action: "DELETE",
    groupId,
    memberId,
    collectionId,
    currentUser: currentUser
  });
  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.COLLECTION.DELETE
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.COLLECTION.DELETE
  };
};
