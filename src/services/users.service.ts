import { currentSettings } from "./application-settings";
import { subscriptionReadOnly } from "./subscription-access";
import { refreshTerms } from "./renewal";
import { assignedFeatures, entitlementSelect } from "./plan-features";
import { capacityError } from "./plan-access";
import { audit, Actor } from "./audit";
import { hasUnfinishedLoans, protectLoanHistory } from "./loan-protection";
import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import { PrismaDBClient } from "../app";
import bcryptCompareHash from "../utils/bcryptCompareHash";
import logger, { loginRecords } from "../utils/logger";
import { createBrowserSession, hashSession, sessionExpiry } from "../utils/browser-session";
import * as UserRepository from "../repository/users.repository";
import * as OrganizationRepo from "../repository/organization.repository";
import * as BranchRepository from "../repository/branch.repository";
import CONSTANTS from "../config/constants";
import generateHashedString from "../utils/generateHashedString";
import {
  IStatus,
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

type UserScope = { role_id: number; org_id: number | null; branch_id?: number | null };

const canManageUser = (actor: AuthRequest["user"], target: UserScope) => {
  if (!actor || !target.org_id) return false;
  if (actor.role_id === ROLE_ID.SUPER_ID) return target.role_id === ROLE_ID.ADMIN_ID;
  if (actor.org_id !== target.org_id) return false;
  if (actor.role_id === ROLE_ID.ADMIN_ID) {
    return target.role_id === ROLE_ID.MANAGER_ID || target.role_id === ROLE_ID.EMPLOYEE_ID;
  }
  return actor.role_id === ROLE_ID.MANAGER_ID && target.role_id === ROLE_ID.EMPLOYEE_ID &&
    actor.branch_id != null && actor.branch_id === target.branch_id;
};

const canDeleteUser = (actor: AuthRequest["user"], target: UserScope) =>
  actor?.role_id === ROLE_ID.ADMIN_ID && canManageUser(actor, target);

const validAssignment = async (orgId: number, branchId?: number | null) => {
  if (!Number.isSafeInteger(orgId) || orgId < 1 ||
      (branchId != null && (!Number.isSafeInteger(branchId) || branchId < 1))) return false;
  const org = await OrganizationRepo.findByValue({ id: orgId, deleted_at: null });
  if (!org || typeof org !== "object" || !("id" in org)) return false;
  if (branchId == null) return true;
  const branch = await BranchRepository.findByValue({ id: branchId, org_id: orgId });
  return Boolean(branch && typeof branch === "object" && "id" in branch);
};

export const register = async (
  data: Prisma.usersUncheckedCreateInput,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  try {
    const orgId = Number(data.org_id);
    if (!canManageUser(currentUser, { ...data, org_id: orgId })) {
      return { status: STATUS_CODE.STATUS_403, message: "You can’t create a user with this role or organization." };
    }
    if ((data.role_id !== ROLE_ID.ADMIN_ID && !data.branch_id) || !(await validAssignment(orgId, data.branch_id))) {
      return { status: STATUS_CODE.STATUS_400, message: "Select a valid organization and branch." };
    }
    const minimum = (await currentSettings(PrismaDBClient)).values.passwordLength;
    if (!allowedPassword(data.password, minimum)) return invalidPassword(minimum);

    const email = data.email.trim().toLowerCase();
    const passwordHash = generateHashedString(data.password);
    const isExisting = await checkIsExisting({
      org_id: Number(data.org_id),
      phone: data.phone as string,
      email
    });
    if (isExisting) {
      return {
        status: STATUS_CODE.STATUS_409,
        message: MESSAGES.ERROR.USER.EXISTS
      };
    }
    const payload: Prisma.usersUncheckedCreateInput = {
      email,
      name: data.name,
      phone: data.phone,
      role_id: data.role_id,
      org_id: data.org_id ? data.org_id : null,
      branch_id: data.branch_id ? data.branch_id : null,
      password: passwordHash,
      created_by: currentUser?.email,
      updated_by: currentUser?.email
    };
    return protectLoanHistory(async tx => {
      const limit = await capacityError(tx, orgId, "user");
      if (limit) return limit;
      await tx.users.create({ data: payload });
      return { status: 200, message: MESSAGES.SUCCESS.USER.USER_CREATE };
    });
  } catch (err) {
    logger.info(`${MESSAGES.ERROR.USER.USER_CREATE}, {cause: ${err}}`);
    return {
      status: STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.USER.USER_CREATE
    };
  }
};

const allowedPassword = (value: unknown, minimum: number): value is string =>
  typeof value === "string" && value.trim().length >= minimum &&
  Buffer.byteLength(value, "utf8") <= 72;

const invalidPassword = (minimum: number): IStatus => ({
  status: STATUS_CODE.STATUS_400,
  message: `Use at least ${minimum} characters and no more than 72 bytes.`
});

const setOwnPassword = async (
  currentUser: AuthRequest["user"],
  sessionToken: string | undefined,
  payload: { current_password?: unknown; new_password?: unknown },
  firstLogin: boolean
): Promise<IStatus> => {
  if (!currentUser || !sessionToken) {
    return { status: STATUS_CODE.STATUS_401, message: "Sign in to continue." };
  }
  const minimum = (await currentSettings(PrismaDBClient)).values.passwordLength;
  if (!allowedPassword(payload.new_password, minimum)) return invalidPassword(minimum);

  const user = await UserRepository.findByValue({
    id: currentUser.user_id,
    access_token: sessionToken,
    isFirstLogin: firstLogin,
    deleted_at: null,
    is_active: true
  });
  if (!user) return { status: STATUS_CODE.STATUS_400, message: "This password change session is no longer valid." };
  if (typeof payload.current_password !== "string" ||
    !bcryptCompareHash(payload.current_password, user.password)) {
    return { status: STATUS_CODE.STATUS_400, message: "The current password is incorrect." };
  }
  if (bcryptCompareHash(payload.new_password, user.password)) {
    return { status: STATUS_CODE.STATUS_400, message: "Choose a different password." };
  }

  const updated = await UserRepository.update({
    password: generateHashedString(payload.new_password),
    isFirstLogin: false,
    temporary_password_expires_at: null,
    access_token: null,
    updated_by: currentUser.email
  }, {
    id: user.id,
    access_token: sessionToken,
    password: user.password,
    isFirstLogin: firstLogin,
    deleted_at: null,
    is_active: true,
    OR: [{ temporary_password_expires_at: null }, { temporary_password_expires_at: { gt: new Date() } }]
  });

  if (updated) await recordAuth(currentUser, "Password changed", firstLogin ? "First login" : "Password change");
  return updated
    ? { status: STATUS_CODE.STATUS_200, message: "Password updated. Sign in with your new password." }
    : { status: STATUS_CODE.STATUS_409, message: "The account changed. Sign in again and retry." };
};

export const resetPasswordFirstLogin = (
  currentUser: AuthRequest["user"],
  sessionToken: string | undefined,
  payload: { current_password?: unknown; new_password?: unknown }
) => setOwnPassword(currentUser, sessionToken, payload, true);

export const changePassword = (
  currentUser: AuthRequest["user"],
  sessionToken: string | undefined,
  payload: { current_password?: unknown; new_password?: unknown }
) => setOwnPassword(currentUser, sessionToken, payload, false);

export const resetOrganizationAdminPassword = async (
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (currentUser?.role_id !== ROLE_ID.SUPER_ID) {
    return { status: STATUS_CODE.STATUS_403, message: "Only a Super Admin can reset an organization admin’s password." };
  }
  if (!Number.isSafeInteger(id) || id <= 0) {
    return { status: STATUS_CODE.STATUS_400, message: "Invalid user ID." };
  }
  const scope: Prisma.usersWhereInput = {
    id,
    role_id: ROLE_ID.ADMIN_ID,
    deleted_at: null,
    is_active: true,
    organizations: { is: { deleted_at: null } }
  };
  const target = await UserRepository.findByValue(scope);
  if (!target) return { status: STATUS_CODE.STATUS_404, message: "Active organization admin not found." };

  const temporaryPassword = `Aa1!${randomBytes(18).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const updated = await UserRepository.update({
    password: generateHashedString(temporaryPassword),
    isFirstLogin: true,
    temporary_password_expires_at: expiresAt,
    access_token: null,
    updated_by: currentUser.email
  }, { ...scope, password: target.password });

  if (!updated) {
    return { status: STATUS_CODE.STATUS_409, message: "The account changed. Refresh and retry." };
  }
  logger.info("Organization admin password reset", { actor_id: currentUser.user_id, target_id: id });
  return { status: STATUS_CODE.STATUS_200, message: { temporaryPassword, expiresAt } };
};

type AuthAction = "Signed in" | "Sign-in failed" | "Signed out" | "Password changed" | "Mobile session unlocked";

export async function recordAuth(actor: Actor, action: AuthAction, reason: string) {
  // Never associate an unknown sign-in attempt with an arbitrary tenant.
  loginRecords.info(action + " | account " + actor.user_id + " | " + reason);
  if (!actor.org_id) return;
  try {
    await audit(PrismaDBClient, actor, {
      action, reason, branchId: actor.branch_id, before: {}, after: {}
    });
  } catch {
    logger.error("Authentication audit write failed for account " + actor.user_id);
  }
}

export const login = async (email: string, password: string, native = false) => {
  try {
    const identifier = email.trim().toLowerCase();
    const mobile = identifier.replace(/[ ()-]/g, "").match(/^(?:[+]91|91|0)?([0-9]{10})$/);
    const denied = { sessionId: undefined, expiresAt: undefined, status: STATUS_CODE.STATUS_401, message: "Invalid email, mobile number or password." };
    const matches = await PrismaDBClient.users.findMany({
      include: { organizations: { select: { name: true, logo: true, ...entitlementSelect } } },
      where: {
        ...(mobile ? { phone: mobile[1] } : { email: identifier }),
        is_active: true, deleted_at: null,
        OR: [{ organizations: { deleted_at: null } }, { organizations: null }]
      },
      take: 2
    });
    if (matches.length !== 1) {
      loginRecords.info("Sign-in failed | unknown or ambiguous account");
      return denied;
    }
    const currentUser = matches[0];
    const actor = {
      user_id: currentUser.id, email: currentUser.email, name: currentUser.name,
      role_id: currentUser.role_id, org_id: currentUser.org_id ?? 0,
      branch_id: currentUser.branch_id ?? undefined
    };
    const policy = (await currentSettings(PrismaDBClient)).values;
    const limit = await PrismaDBClient.login_limits.findUnique({where:{user_id:currentUser.id}});
    if (limit?.locked_until && limit.locked_until > new Date()) {
      await recordAuth(actor, "Sign-in failed", "Temporarily locked");
      return denied;
    }
    const method = mobile ? "Mobile and password" : "Email and password";
    if (bcryptCompareHash(password, currentUser.password)) {
      if (native && currentUser.role_id === CONSTANTS.ROLE_ID.SUPER_ID) {
        await recordAuth(actor, "Sign-in failed", "Super Admin requires web sign-in");
        return { ...denied, status: 403, message: "Super Admin accounts must sign in on the web." };
      }
      if (policy.maintenance && currentUser.role_id !== CONSTANTS.ROLE_ID.SUPER_ID)
        return { ...denied, status: 503, message: policy.maintenanceMessage };
      const expiry = currentUser.temporary_password_expires_at;
      if (currentUser.isFirstLogin && expiry && expiry.getTime() <= Date.now()) {
        await recordAuth(actor, "Sign-in failed", "Expired temporary password");
        return { status: STATUS_CODE.STATUS_400, message: "Temporary password expired. Contact your administrator." };
      }
      if (currentUser.org_id && currentUser.organizations?.renewal) {
        currentUser.organizations = await refreshTerms(PrismaDBClient, currentUser.org_id, currentUser.organizations.renewal.starts_on) ?? currentUser.organizations;
      }
      const expiresAt = Math.min(
        sessionExpiry(envVars.token.accessTokenExpiry),
        policy.sessionMinutes ? Date.now() + policy.sessionMinutes * 60000 : Infinity,
        currentUser.isFirstLogin ? expiry?.getTime() ?? Infinity : Infinity
      );
      const sessionId = createBrowserSession(currentUser.id, expiresAt);
      const session = await UserRepository.update(
        { access_token: hashSession(sessionId) },
        {
          id: currentUser.id,
          ...(mobile ? { phone: mobile[1] } : { email: identifier }),
          password: currentUser.password,
          deleted_at: null,
          is_active: true
        }
      );
      if (!session) {
        return { status: STATUS_CODE.STATUS_400, message: MESSAGES.ERROR.USER.USER_LOGIN };
      }
      await PrismaDBClient.login_limits.deleteMany({where:{user_id:currentUser.id}});
      await recordAuth(actor, "Signed in", method);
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
          features: assignedFeatures(currentUser.organizations),
          planTier: currentUser.organizations?.subscription_plans?.tier ?? null,
          subscriptionReadOnly: subscriptionReadOnly(currentUser.role_id, currentUser.organizations, undefined, policy.graceDays),
          org_name: currentUser.organizations?.name ?? null,
          logo: currentUser.organizations?.logo ?? ""
        },
        sessionId,
        expiresAt
      };
    } else {
      // Serialize concurrent failures for both identifiers on the same account.
      await PrismaDBClient.$executeRaw`
        INSERT INTO login_limits (user_id, failures) VALUES (${currentUser.id}, 1)
        ON DUPLICATE KEY UPDATE
          failures = CASE WHEN locked_until > UTC_TIMESTAMP(3) THEN failures
                          WHEN locked_until IS NOT NULL THEN 1 ELSE failures + 1 END,
          locked_until = CASE WHEN locked_until > UTC_TIMESTAMP(3) THEN locked_until
                              WHEN failures >= ${policy.loginAttempts} THEN TIMESTAMPADD(MINUTE, ${policy.lockMinutes}, UTC_TIMESTAMP(3))
                              ELSE NULL END`;
      await recordAuth(actor, "Sign-in failed", "Attempt against account via " + method);
      return denied;
    }
  } catch (err) {
    logger.info("Unable to sign in");
    return {
      status: STATUS_CODE.STATUS_400,
      message: MESSAGES.ERROR.USER.USER_LOGIN
    };
  }
};

export const logout = async (currentUser: AuthRequest["user"], sessionToken?: string) => {
  try {
    if (!currentUser?.user_id || !sessionToken) {
      return {
        status: STATUS_CODE.STATUS_401,
        message: MESSAGES.ERROR.USER.USER_NOT_FOUND
      };
    }

    const revoked = await PrismaDBClient.users.updateMany({
      where: { id: currentUser.user_id, access_token: sessionToken },
      data: { access_token: null }
    });
    if (revoked.count) await recordAuth(currentUser, "Signed out", "Session revoked");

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

export const remove = async (id: number, currentUser: AuthRequest["user"]): Promise<IStatus> => {
  if (!Number.isSafeInteger(id) || id <= 0) {
    return { status: STATUS_CODE.STATUS_400, message: "Invalid user ID." };
  }
  if (!currentUser) {
    return { status: STATUS_CODE.STATUS_403, message: "You can’t remove this user." };
  }

  try {
    return await PrismaDBClient.$transaction(async (db) => {
      const target = await db.users.findFirst({
        where: { id, deleted_at: null },
        select: { role_id: true, org_id: true, branch_id: true },
      });
      if (!target?.org_id || !canDeleteUser(currentUser, target)) {
        return { status: STATUS_CODE.STATUS_403, message: "You can’t remove this user." };
      }

      const hasUnfinishedLoan = await hasUnfinishedLoans(db, {
        org_id: target.org_id,
        assignee_user_id: id,
      });
      if (hasUnfinishedLoan) {
        return {
          status: STATUS_CODE.STATUS_409,
          message: "This user has assigned customers with unfinished loans. Complete those loans before deleting the user.",
        };
      }

      const { count } = await db.users.updateMany({
        where: { id, deleted_at: null, ...target },
        data: {
          deleted_at: new Date(),
          deleted_by: currentUser.email,
          is_active: false,
          access_token: null,
        },
      });
      return count
        ? { status: STATUS_CODE.STATUS_200, message: MESSAGES.SUCCESS.USER.USER_DELETE }
        : { status: STATUS_CODE.STATUS_409, message: "The account changed. Refresh and retry." };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return { status: STATUS_CODE.STATUS_409, message: "The account or loans changed. Refresh and retry." };
    }
    logger.error("Failed to remove user", error);
    return { status: STATUS_CODE.STATUS_500, message: "Unable to delete the user." };
  }
};

type UserDetails = {
  name?: string;
  phone?: string;
  email?: string;
  role_id?: number;
  org_id?: number;
  branch_id?: number | null;
  is_active?: boolean;
};

export const update = async (
  data: UserDetails,
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (!Number.isSafeInteger(id) || id <= 0) {
    return { status: STATUS_CODE.STATUS_400, message: "Invalid user ID." };
  }
  const target = await UserRepository.findByValue({ id, deleted_at: null });
  if (!currentUser || !target || !canManageUser(currentUser, target)) {
    return { status: STATUS_CODE.STATUS_403, message: "You can’t edit this user." };
  }

  const email = data.email?.trim().toLowerCase() ?? target.email;
  const phone = data.phone ?? target.phone;
  const orgId = data.org_id ?? target.org_id;
  const branchId = data.branch_id === undefined ? target.branch_id : data.branch_id;
  const roleId = data.role_id ?? target.role_id;
  if (!orgId || !canManageUser(currentUser, { org_id: orgId, branch_id: branchId, role_id: roleId })) {
    return { status: STATUS_CODE.STATUS_403, message: "You can’t assign this role or organization." };
  }
  if ((roleId !== ROLE_ID.ADMIN_ID && !branchId) || !(await validAssignment(orgId, branchId))) {
    return { status: STATUS_CODE.STATUS_400, message: "Select a valid organization and branch." };
  }
  if ((email !== target.email || phone !== target.phone) &&
    await checkIsExisting({ id, org_id: orgId, email, phone: phone ?? "" })) {
    return { status: STATUS_CODE.STATUS_409, message: MESSAGES.ERROR.USER.EXISTS };
  }

  const scope = { id, deleted_at: null, role_id: target.role_id, org_id: target.org_id, branch_id: target.branch_id };
  const payload = {
    name: data.name,
    email,
    phone,
    org_id: orgId,
    branch_id: branchId,
    role_id: roleId,
    is_active: data.is_active,
    ...(email !== target.email || orgId !== target.org_id || branchId !== target.branch_id ||
      roleId !== target.role_id || data.is_active === false ? { access_token: null } : {}),
    updated_by: currentUser.email
  };
  if (data.is_active === false) {
    return protectLoanHistory(async (db) => {
      if (await hasUnfinishedLoans(db, { org_id: orgId, assignee_user_id: id })) {
        return { status: 409, message: "Complete the assigned customers’ outstanding loans before making this user inactive." };
      }
      await db.users.update({ where: scope, data: payload });
      return { status: 200, message: MESSAGES.SUCCESS.USER.USER_UPDATE };
    });
  }
  if (orgId !== target.org_id || (!target.is_active && data.is_active === true)) {
    return protectLoanHistory(async tx => {
      if (data.is_active ?? target.is_active) {
        const limit = await capacityError(tx, orgId, "user");
        if (limit) return limit;
      }
      await tx.users.update({ where: { ...scope, is_active: target.is_active }, data: payload });
      return { status: 200, message: MESSAGES.SUCCESS.USER.USER_UPDATE };
    });
  }
  const updated = await UserRepository.update(payload, scope);
  return updated
    ? { status: STATUS_CODE.STATUS_200, message: MESSAGES.SUCCESS.USER.USER_UPDATE }
    : { status: STATUS_CODE.STATUS_409, message: "The account changed. Refresh and retry." };
};

export const getOwnProfile = async (currentUser: AuthRequest["user"]): Promise<IStatus> => {
  if (!currentUser) return { status: STATUS_CODE.STATUS_401, message: "Sign in to continue." };

  const profiles = await UserRepository.findMany({
    where: { id: currentUser.user_id, is_active: true, deleted_at: null },
    select: { name: true, email: true, phone: true, role_id: true },
    take: 1
  });
  if (!profiles) return { status: STATUS_CODE.STATUS_500, message: "Profile couldn’t load." };
  const profile = profiles[0];
  return profile
    ? { status: STATUS_CODE.STATUS_200, message: profile }
    : { status: STATUS_CODE.STATUS_404, message: "Profile not found." };
};

export const updateOwnProfile = async (
  currentUser: AuthRequest["user"],
  data: { name?: unknown; phone?: unknown }
): Promise<IStatus> => {
  if (!currentUser) return { status: STATUS_CODE.STATUS_401, message: "Sign in to continue." };
  if (typeof data.name !== "string" || !data.name.trim() || data.name.length > 120 ||
    typeof data.phone !== "string" || !/^\d{10}$/.test(data.phone)) {
    return { status: STATUS_CODE.STATUS_400, message: "Enter a name and a 10-digit phone number." };
  }
  const conflict = await UserRepository.findByValue({
    phone: data.phone,
    deleted_at: null,
    id: { not: currentUser.user_id }
  });
  if (conflict) return { status: STATUS_CODE.STATUS_409, message: MESSAGES.ERROR.USER.EXISTS };

  const updated = await UserRepository.update({
    name: data.name.trim(),
    phone: data.phone,
    updated_by: currentUser.email
  }, { id: currentUser.user_id, deleted_at: null, is_active: true });
  return updated
    ? { status: STATUS_CODE.STATUS_200, message: "Profile updated." }
    : { status: STATUS_CODE.STATUS_500, message: MESSAGES.ERROR.USER.USER_UPDATE };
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
  if (!currentUser || (currentUser.role_id !== ROLE_ID.SUPER_ID &&
    (!currentUser.org_id || (currentUser.role_id !== ROLE_ID.ADMIN_ID && !currentUser.branch_id))))
    return {status:403,message:"Access denied."};
  switch (currentUser.role_id) {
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
          OR: [{ branch_id: null }, { branches: { is: { org_id: currentUser.org_id } } }],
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
      message: getAll.map((user) => ({
        ...user,
        permissions: {
          canEdit: canManageUser(currentUser, user),
          canDelete: canDeleteUser(currentUser, user),
        },
      }))
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.USER.USER_FETCH_ALL
  };
};
