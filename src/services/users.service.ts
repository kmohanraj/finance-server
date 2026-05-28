import { Prisma } from "@prisma/client";
import bcryptCompareHash from "../utils/bcryptCompareHash";
import logger, { loginRecords } from "../utils/logger";
import signJWT from "../utils/signJWT";
import * as UserRepository from "../repository/users.repository";
import * as OrganizationRepo from "../repository/organization.repository";
import CONSTANTS from "../config/constants";
import generateHashedString from "../utils/generateHashedString";
import {
  IStatus,
  IResetPasswordOnFirstLogin,
  AuthRequest
} from "../types/type";
import envVars from "../utils/env-vars";

const { MESSAGES, STATUS_CODE, ROLE_ID } = CONSTANTS;

const checkIsExisting = async (data: {
  id?: number;
  org_id: number;
  phone: string;
  email: string;
}) => {
  return await UserRepository.findByValue({
    AND: [
      {
        OR: [{ phone: data.phone }, { email: { equals: data.email } }]
      },
      { id: { not: data.id } }
    ]
  });
};

export const register = async (
  data: Prisma.usersUncheckedCreateInput,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  try {
    const passwordHash = generateHashedString(data.password);
    const isExisting = await checkIsExisting({
      org_id: Number(data.org_id),
      phone: data.phone as string,
      email: data.email
    });
    if (isExisting) {
      return {
        status: STATUS_CODE.STATUS_409,
        message: MESSAGES.ERROR.USER.EXISTS
      };
    }
    const payload: Prisma.usersUncheckedCreateInput = {
      email: data.email.toLocaleLowerCase(),
      name: data.name,
      phone: data.phone,
      role_id: data.role_id,
      org_id: data.org_id ? data.org_id : null,
      branch_id: data.branch_id ? data.branch_id : null,
      password: passwordHash,
      created_by: currentUser?.email,
      updated_by: currentUser?.email
    };
    const user = await UserRepository.create(payload);
    if (user) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.USER.USER_CREATE
      };
    } else {
      return {
        status: STATUS_CODE.STATUS_500,
        message: MESSAGES.ERROR.USER.USER_CREATE
      };
    }
  } catch (err) {
    logger.info(`${MESSAGES.ERROR.USER.USER_CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.USER.USER_CREATE
    };
  }
};

export const resetPasswordFirstLogin = async (
  currentUser: AuthRequest["user"],
  payload: IResetPasswordOnFirstLogin
) => {
  if (!currentUser) {
    return {
      status: STATUS_CODE.STATUS_400,
      message: MESSAGES.ERROR.USER.USER_NOT_FOUND
    };
  }
  if (!currentUser.isFirstLogin) {
    return {
      status: STATUS_CODE.STATUS_400,
      message: MESSAGES.ERROR.USER.INVALID_FIRST_LOGIN
    };
  }
  if (!bcryptCompareHash) {
    return {
      status: STATUS_CODE.STATUS_400,
      message: MESSAGES.ERROR.USER.INVALID_OLD_PASSWORD
    };
  }
  const passwordHash = generateHashedString(payload.new_password as string);
  const update = await UserRepository.update(
    {
      password: passwordHash,
      isFirstLogin: false
    },
    { id: currentUser.user_id }
  );
  if (!update) {
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.USER.USER_UPDATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_200,
    message: MESSAGES.SUCCESS.USER.CHANGE_PASSWORD
  };
};

export const login = async (email: string, password: string) => {
  try {
    const currentUser = await UserRepository.findByValue({
      email: email.toLocaleLowerCase(),
      is_active: true,
      deleted_at: { equals: null },
      OR: [
        {
          organizations: {
            deleted_at: null
          }
        },
        {
          organizations: null
        }
      ]
    });
    if (currentUser === null) {
      return {
        status: STATUS_CODE.STATUS_401,
        message: MESSAGES.ERROR.USER.USER_INACTIVE
      };
    }
    if (bcryptCompareHash(password, currentUser?.password as string)) {
      const payload = {
        user_id: currentUser?.id,
        email: currentUser?.email,
        role_id: currentUser?.role_id,
        ...(currentUser?.isFirstLogin
          ? { isFirstLogin: currentUser?.isFirstLogin }
          : {})
      };
      if (currentUser?.org_id) {
        Object.assign(payload, { org_id: currentUser?.org_id });
      }
      if (currentUser?.branch_id) {
        Object.assign(payload, { branch_id: currentUser?.branch_id });
      }
      // Sign JWT with the fixed secret;
      const accessToken = signJWT(
        payload,
        envVars.token.jwtSecret,
        envVars.token.accessTokenExpiry
      );
      await UserRepository.update(
        { access_token: accessToken },
        { id: currentUser?.id }
      );
      let currentUserLogo = { logo: "" };
      if (currentUser?.org_id) {
        const orgResult = await OrganizationRepo.findByValue({
          id: currentUser?.org_id
        });
        const isObject = typeof orgResult === "object";
        const hasLogo = isObject && orgResult !== null && "logo" in orgResult;
        if (orgResult && hasLogo) {
          currentUserLogo = orgResult as { logo: string };
        } else {
          currentUserLogo = { logo: "" };
        }
      }

      return {
        status: STATUS_CODE.STATUS_200,
        message: {
          user_id: currentUser?.id,
          org_id: currentUser?.org_id,
          role_id: currentUser?.role_id,
          branch_id: currentUser?.branch_id,
          name: currentUser?.name,
          email: currentUser?.email,
          isFirstLogin: currentUser?.isFirstLogin,
          logo: currentUserLogo?.logo,
          accessToken
        },
        accessToken
      };
    } else {
      loginRecords.info(
        `email: ${email}, password: ${password}, timestamp: ${new Date()}`
      );
      return {
        status: STATUS_CODE.STATUS_400,
        message: MESSAGES.ERROR.USER.USER_PASSWORD_NOT_MATCH
      };
    }
  } catch (err) {
    logger.info(`Unable to login, { cause: ${err}`);
    return {
      status: STATUS_CODE.STATUS_400,
      message: MESSAGES.ERROR.USER.USER_LOGIN
    };
  }
};

export const logout = async (currentUser: AuthRequest["user"]) => {
  try {
    if (!currentUser?.user_id) {
      return {
        status: STATUS_CODE.STATUS_401,
        message: MESSAGES.ERROR.USER.USER_NOT_FOUND
      };
    }

    await UserRepository.update(
      {
        access_token: null
      },
      {
        id: currentUser.user_id
      }
    );

    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.USER.LOGOUT
    };
  } catch (err) {
    logger.error(`Logout failed: ${err}`);

    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.USER.USER_LOGOUT
    };
  }
};

export const remove = async (id: number, userId: number): Promise<IStatus> => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  if (currentUser) {
    const response = await UserRepository.softDelete({ id }, currentUser.email);
    if (response) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: MESSAGES.SUCCESS.USER.USER_DELETE
      };
    }
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.USER.USER_DELETE
  };
};

export const update = async (
  data: Prisma.usersUncheckedCreateInput,
  id: number,
  userId: number
): Promise<IStatus> => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  const isExisting = await checkIsExisting({
    id: id,
    phone: data.phone as string,
    email: data.email,
    org_id: 0
  });
  if (isExisting) {
    return {
      status: STATUS_CODE.STATUS_409,
      message: MESSAGES.ERROR.USER.EXISTS
    };
  }
  const { password, ...filterData } = data;
  const updatePass = password
    ? { password: generateHashedString(password as string) }
    : null;
  const payload = {
    ...filterData,
    ...updatePass,
    updated_by: currentUser?.email
  };
  const response = await UserRepository.update(payload, { id });
  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.USER.USER_UPDATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.USER.USER_UPDATE
  };
};

export const getAll = async (currentUser: AuthRequest["user"]) => {
  let getAll;
  const selectedQuery = {
    id: true,
    name: true,
    email: true,
    access_token: false,
    password: false,
    phone: true,
    is_active: true,
    branch_id: true,
    role_id: true,
    org_id: true,
    roles: { select: { id: true, name: true } },
    organizations: { select: { id: true, name: true } },
    branches: { select: { id: true, name: true } }
  };
  switch (currentUser?.role_id) {
    case ROLE_ID.SUPER_ID:
      getAll = await UserRepository.findMany({
        where: {
          role_id: ROLE_ID.ADMIN_ID,
          deleted_at: null
        },
        select: selectedQuery
      });
      break;
    case ROLE_ID.ADMIN_ID:
      getAll = await UserRepository.findMany({
        where: {
          org_id: currentUser.org_id,
          deleted_at: null
        },
        select: selectedQuery
      });
      break;
    default:
      getAll = await UserRepository.findMany({
        where: {
          role_id: {
            notIn: [ROLE_ID.SUPER_ID, ROLE_ID.ADMIN_ID]
          },
          org_id: currentUser?.org_id,
          branch_id: currentUser?.branch_id,
          deleted_at: null
        },
        select: { ...selectedQuery, branch_id: true }
      });
  }
  if (getAll) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: getAll
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.USER.USER_FETCH_ALL
  };
};
