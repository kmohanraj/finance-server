import { Prisma } from "@prisma/client";
import bcryptCompareHash from "../utils/bcryptCompareHash";
import logger, { loginRecords } from "../utils/logger";
import signJWT from "../utils/signJWT";
import * as UserRepository from "../repository/users.repository";
import * as OrganizationRepo from "../repository/organization.repository";
import CONSTANTS from "../config/constants";
import generateHashedString from "../utils/generateHashedString";
import { IStatus, IResetPasswordOnFirstLogin } from "../types/type";
import findOrGenerateKey from "../utils/findOrGenerateKey";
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
  currentUserId: number
): Promise<IStatus> => {
  try {
    const passwordHash = generateHashedString(data.password);
    const currentUser = await UserRepository.findByValue({
      id: Number(currentUserId)
    });
    if (!currentUser) {
      return {
        status: STATUS_CODE.STATUS_401,
        message: MESSAGES.ERROR.USER.NO_ACCESS
      };
    }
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
    // const isUserAlreadyExists = await UserRepository.findByValue({
    //   email: data.email.toLocaleLowerCase()
    // });
    // if (isUserAlreadyExists) {
    //   return {
    //     status: STATUS_CODE.STATUS_409,
    //     message: MESSAGES.ERROR.USER.USER_ALREADY_EXISTS
    //   };
    // }
    const payload: Prisma.usersUncheckedCreateInput = {
      email: data.email.toLocaleLowerCase(),
      name: data.name,
      phone: data.phone,
      role_id: data.role_id,
      org_id: data.org_id ? data.org_id : null,
      branch_id: data.branch_id ? data.branch_id : null,
      password: passwordHash,
      created_by: currentUser.email,
      updated_by: currentUser.email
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
  payload: IResetPasswordOnFirstLogin
) => {
  const currentUser = await UserRepository.findByValue({
    email: payload.email.toLocaleLowerCase()
  });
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
    { id: currentUser.id }
  );
  if (!update) {
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.USER.USER_UPDATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_200,
    message: { isFirstLogin: update.isFirstLogin }
  };
};

export const login = async (email: string, password: string) => {
  try {
    const key = await findOrGenerateKey();
    const currentUser = await UserRepository.findByValue({
      email: email.toLocaleLowerCase(),
      is_active: true,
      deleted_at: { equals: null },
      OR: [
        {
          organizations: {
            OR: [
              {
                is_active: true,
                deleted_at: null
              }
            ],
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
        userId: currentUser?.id,
        role_id: currentUser?.role_id,
        name: currentUser?.name
      };
      const token = signJWT(
        payload,
        key as string,
        envVars.token.refreshTokenExpiry
      );
      const updateToken = await UserRepository.update(
        { access_token: token },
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
      const accessToken = signJWT(
        payload,
        updateToken?.access_token as string,
        envVars.token.accessTokenExpiry
      );
      return {
        status: STATUS_CODE.STATUS_200,
        message: {
          user_id: currentUser?.id,
          role_id: currentUser?.role_id,
          org_id: currentUser?.org_id,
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

export const getAll = async (userId: number) => {
  const currentUser = await UserRepository.findByValue({ id: userId });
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
