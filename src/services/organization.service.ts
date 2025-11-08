import { IStatus } from "../types/type";
import { Prisma } from "@prisma/client";
import CONSTANTS from "../config/constants";
import * as UserRepository from "../repository/users.repository";
import * as OrganizationRepository from "../repository/organization.repository";

const { STATUS_CODE, MESSAGES, ROLE_ID } = CONSTANTS;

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
// class OrganizationService {
export const create = async (
  data: Prisma.organizationsCreateInput,
  userId: number
): Promise<IStatus> => {
  // const isExisting = await OrganizationRepository.findByValue({
  //   OR: [
  //     { name: { equals: data.name } },
  //     { phone: data.phone },
  //     { email: data.email }
  //   ]
  // });
  const isExisting = await checkIsExisting(data);
  if (isExisting) {
    return {
      status: STATUS_CODE.STATUS_403,
      message: MESSAGES.ERROR.ORGANIZATION.EXISTS
    };
  }
  const currentUser = await UserRepository.findByValue({ id: userId });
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
  userId: number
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
  const currentUser = await UserRepository.findByValue({ id: userId });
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

export const remove = async (id: number, userId: number): Promise<IStatus> => {
  console.log("----params", { id, userId });
  const currentUser = await UserRepository.findByValue({ id: userId });
  if (currentUser) {
    // It is soft delete
    const response = await OrganizationRepository.softDelete(
      { id }
      // currentUser?.email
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
  status: boolean,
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

export const getAll = async (userId: number) => {
  const currentUser = await UserRepository.findByValue({ id: userId });

  let response;
  const selectQuery = {
    id: true,
    name: true,
    email: true,
    logo: true,
    phone: true,
    address: true,
    customer_limit: true,
    // group_limit: true,
    is_active: true,
    created_by: true,
    updated_by: true
  };
  switch (currentUser?.role_id) {
    case ROLE_ID.ADMIN_ID:
      response = await OrganizationRepository.findMany({
        orderBy: [
          {
            updated_at: "desc"
          }
        ],
        where: {
          is_active: true,
          deleted_at: null,
          id: Number(currentUser?.org_id)
        },
        select: selectQuery
      });
      break;

    case ROLE_ID.MANAGER_ID:
      response = await OrganizationRepository.findMany({
        orderBy: [
          {
            updated_at: "desc"
          }
        ],
        where: {
          deleted_at: null,
          is_active: true,
          id: Number(currentUser?.org_id)
        },
        select: selectQuery
      });
      break;

    case ROLE_ID.EMPLOYEE_ID:
      response = await OrganizationRepository.findMany({
        orderBy: [
          {
            updated_at: "desc"
          }
        ],
        where: {
          deleted_at: null,
          is_active: true,
          id: Number(currentUser?.org_id)
        },
        select: selectQuery
      });
      break;

    default:
      response = await OrganizationRepository.findMany({
        where: {
          deleted_at: null
        },
        select: selectQuery
      });
      break;
  }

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
