import { OrganizationStatus, Prisma } from "@prisma/client";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";
import * as UserRepository from "../repository/users.repository";
import * as OrganizationRepository from "../repository/organization.repository";

const { STATUS_CODE, MESSAGES } = CONSTANTS;

const checkIsExisting = async (data: {
  id?: number;
  name: string;
  phone: string;
  email: string;
}) => {
  return await OrganizationRepository.findByValue({
    AND: [
      {
        OR: [
          { name: { equals: data.name } },
          { phone: data.phone },
          { email: data.email }
        ]
      },
      { id: { not: data.id } }
    ]
  });
};

export const create = async (
  data: Prisma.organizationsCreateInput,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  const isExisting = await checkIsExisting(data);
  if (isExisting) {
    return {
      status: STATUS_CODE.STATUS_403,
      message: MESSAGES.ERROR.ORGANIZATION.EXISTS
    };
  }
  if (currentUser) {
    const payload = {
      ...data,
      created_by: currentUser?.email as string,
      updated_by: currentUser?.email as string
    };
    const response = await OrganizationRepository.create({ ...payload });
    if (response) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.ORGANIZATION.CREATE
      };
    }
  }

  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.ORGANIZATION.CREATE
  };
};

export const update = async (
  data: Prisma.organizationsUncheckedUpdateInput,
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  const isExisting = await checkIsExisting({
    id,
    name: data.name as string,
    phone: data.phone as string,
    email: data.email as string
  });
  if (isExisting) {
    return {
      status: STATUS_CODE.STATUS_403,
      message: MESSAGES.ERROR.ORGANIZATION.EXISTS
    };
  }
  const payload = {
    ...data,
    updated_by: currentUser?.email as string
  };
  const response = await OrganizationRepository.update(payload, { id });
  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.ORGANIZATION.UPDATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.ORGANIZATION.UPDATE
  };
};

export const remove = async (
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (currentUser) {
    // It is soft delete
    const response = await OrganizationRepository.softDelete({ id });
    if (response) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.ORGANIZATION.STATUS
      };
    }
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.ORGANIZATION.DELETE
  };
};

export const hardRemove = async (
  id: number,
  userId: number
): Promise<IStatus> => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  if (currentUser) {
    // It is hard delete
    const response = await OrganizationRepository.remove({ id: id });
    if (response) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.ORGANIZATION.DELETE
      };
    }
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.ORGANIZATION.DELETE
  };
};

export const orgStatus = async (
  id: number,
  status: OrganizationStatus,
  userId: number
): Promise<IStatus> => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  if (currentUser) {
    const response = await OrganizationRepository.changeStatus(
      { id },
      status,
      currentUser?.email
    );
    if (response) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.ORGANIZATION.STATUS
      };
    }
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.ORGANIZATION.STATUS
  };
};

export const getAll = async () => {
  const selectQuery = {
    id: true,
    name: true,
    email: true,
    logo: true,
    phone: true,
    address: true,
    customer_limit: true,
    status: true,
    created_by: true,
    updated_by: true
  };
  const response = await OrganizationRepository.findMany({
    where: {
      deleted_at: null
    },
    select: selectQuery
  });

  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: response
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.ORGANIZATION.GET_ALL
  };
};
