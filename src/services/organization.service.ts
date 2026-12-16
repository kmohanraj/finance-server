import moment from "moment-timezone";
import { getTimeZone } from "../utils/util";
import { PrismaDBClient } from "../app";
import { SubscriptionConflict, syncSubscription } from "./current-subscription";
import {
  hasLoanHistory,
  hasUnfinishedLoans,
  protectLoanHistory
} from "./loan-protection";
import { BillingCycle, OrganizationStatus, Prisma } from "@prisma/client";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";
import * as UserRepository from "../repository/users.repository";
import * as OrganizationRepository from "../repository/organization.repository";
import * as SubscriptionRepository from "../repository/subscription.repository";

const { STATUS_CODE, MESSAGES } = CONSTANTS;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const BILLING_CYCLES = Object.values(BillingCycle);

const toDateOrNull = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value;
  const raw = String(value).trim();
  if (!raw) return null;
  const iso = DATE_ONLY.test(raw) ? `${raw}T00:00:00.000Z` : raw;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const validStart = (value: unknown) => {
  if (typeof value !== "string" && !(value instanceof Date)) return false;
  const start = moment.utc(value, moment.ISO_8601, true).tz("Asia/Kolkata");
  return start.isValid() && start.isSameOrAfter(getTimeZone(), "day");
};

const invalidStart = { status: 400, message: "Choose today or a future start date." };

const toPlanId = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return undefined;
  return parsed;
};

const toBillingCycle = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const cycle = String(value)
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  const normalized =
    cycle === "HALFYEARLY" || cycle === "SEMI_YEARLY" || cycle === "SEMIYEARLY"
      ? BillingCycle.HALF_YEARLY
      : cycle;
  if (!BILLING_CYCLES.includes(normalized as BillingCycle)) return undefined;
  return normalized as BillingCycle;
};

const normalizeOrganizationPayload = (data: Record<string, unknown>) => {
  const payload: Prisma.organizationsUncheckedCreateInput = {
    name: String(data.name ?? ""),
    email: String(data.email ?? ""),
    phone: String(data.phone ?? ""),
    address: String(data.address ?? "")
  };

  if (data.org_code !== undefined) {
    payload.org_code = data.org_code ? String(data.org_code) : null;
  }
  if (data.logo !== undefined) {
    payload.logo = data.logo ? String(data.logo) : null;
  }
  if (data.status !== undefined) {
    payload.status = data.status as OrganizationStatus;
  }
  if ("plan_start" in data) payload.plan_start = toDateOrNull(data.plan_start);
  if ("plan_end" in data) payload.plan_end = toDateOrNull(data.plan_end);
  if (data.created_by) payload.created_by = String(data.created_by);
  if (data.updated_by) payload.updated_by = String(data.updated_by);

  if ("billing_cycle" in data) {
    const cycle = toBillingCycle(data.billing_cycle);
    if (cycle === undefined) return null;
    payload.billing_cycle = cycle;
  }

  if ("subscription_plan_id" in data) {
    const planId = toPlanId(data.subscription_plan_id);
    if (planId === undefined) return null;
    payload.subscription_plan_id = planId;
  }

  return payload;
};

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

const ensurePlanExists = async (planId?: number | null, orgId?: number, end?: Date | string | null, cycle?: BillingCycle | null) => {
  if (!planId) return true;
  const plan = await SubscriptionRepository.findById(planId);
  if (plan?.active) return true;
  if (!orgId || !plan) return false;
  const org = await PrismaDBClient.organizations.findUnique({ where: { id: orgId } });
  return !!org &&
    org.subscription_plan_id === planId && (cycle === undefined || cycle === org.billing_cycle) &&
    (!end || (!!org.plan_end && new Date(end) <= org.plan_end));
};

const invalidPayload = (data: Record<string, unknown>): IStatus => {
  const cycle = toBillingCycle(data.billing_cycle);
  return {
    status: STATUS_CODE.STATUS_400,
    message:
      "billing_cycle" in data && cycle === undefined
        ? MESSAGES.ERROR.ORGANIZATION.INVALID_BILLING_CYCLE
        : MESSAGES.ERROR.SUBSCRIPTION.INVALID
  };
};

export const create = async (
  data: Prisma.organizationsCreateInput & { expected_plan_update?: string; initial_payment?: Record<string, unknown>; plan_duration?: number },
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (!validStart(data.plan_start)) return invalidStart;
  const isExisting = await checkIsExisting(data);
  if (isExisting) {
    return {
      status: STATUS_CODE.STATUS_403,
      message: MESSAGES.ERROR.ORGANIZATION.EXISTS
    };
  }
  if (currentUser) {
    const payload = normalizeOrganizationPayload({
      ...data,
      created_by: currentUser?.email as string,
      updated_by: currentUser?.email as string
    });
    if (!payload) {
      return invalidPayload({
        ...data,
        created_by: currentUser?.email as string,
        updated_by: currentUser?.email as string
      });
    }
    const planExists = await ensurePlanExists(payload.subscription_plan_id);
    if (!planExists) {
      return {
        status: STATUS_CODE.STATUS_404,
        message: MESSAGES.ERROR.SUBSCRIPTION.FIND_BY_ID
      };
    }
    return protectLoanHistory(async db => {
      const org = await db.organizations.create({ data: payload });
      await syncSubscription(db, org, data.expected_plan_update);
      if (data.initial_payment) {
        const { paid_on, request_id, payment_mode, reference, amount } = data.initial_payment;
        const sub = await db.subscriptions.findUnique({ where: { org_id: org.id } });
        const duration = Number(data.plan_duration);
        const price = org.billing_cycle === "YEARLY" ? sub?.yearly_price : sub?.price;
        if (!sub || !price || !price.gt(0) || !org.plan_start || !org.plan_end ||
          !Number.isSafeInteger(duration) || duration < 1 || !data.expected_plan_update ||
          price.times(duration).toFixed(2) !== amount ||
          (org.billing_cycle !== "MONTHLY" && org.billing_cycle !== "YEARLY") ||
          !moment.utc(org.plan_start).add(duration, org.billing_cycle === "YEARLY" ? "year" : "month")
            .subtract(1, "day").isSame(org.plan_end, "day") ||
          typeof paid_on !== "string" || !moment.utc(paid_on, "YYYY-MM-DD", true).isValid() ||
          paid_on > getTimeZone().format("YYYY-MM-DD") ||
          typeof request_id !== "string" || !/^[a-f0-9]{32}$/.test(request_id) ||
          typeof reference !== "string" || reference.trim().length > 120 ||
          (payment_mode !== "CASH" && payment_mode !== "UPI" && payment_mode !== "BANK"))
          throw new SubscriptionConflict("Check the first payment amount, period and payment details.");
        await db.subscription_payments.create({ data: {
          org_id: org.id, plan_name: sub.name, invoice_name: org.name, amount: price.times(duration),
          billing_cycle: org.billing_cycle, payment_mode, reference: reference.trim() || null,
          paid_on: new Date(paid_on), period_start: org.plan_start, period_end: org.plan_end,
          request_id, recorded_by: currentUser.email
        } });
      }
      return { status: 200, message: MESSAGES.SUCCESS.ORGANIZATION.CREATE };
    });
  }

  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.ORGANIZATION.CREATE
  };
};

export const update = async (
  data: Prisma.organizationsUncheckedUpdateInput & { expected_plan_update?: string },
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (["plan_start", "plan_end", "billing_cycle", "subscription_plan_id"].some(key => key in data))
    return { status: 400, message: "Use Renew subscription to change plan terms." };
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
  const payload = normalizeOrganizationPayload({
    ...data,
    updated_by: currentUser?.email as string
  });
  if (!payload) {
    return invalidPayload({
      ...data,
      updated_by: currentUser?.email as string
    });
  }
  return protectLoanHistory(async db => {
    if (payload.status && payload.status !== OrganizationStatus.ACTIVE && await hasUnfinishedLoans(db, { org_id: id }))
      return { status: 409, message: "Complete this organization’s outstanding loans before making it inactive." };
    const org = await db.organizations.update({ where: { id }, data: payload });
    await syncSubscription(db, org, data.expected_plan_update);
    return { status: 200, message: MESSAGES.SUCCESS.ORGANIZATION.UPDATE };
  });
};

export const remove = async (
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (currentUser?.role_id !== CONSTANTS.ROLE_ID.SUPER_ID) {
    return { status: 403, message: "You can’t delete this organization." };
  }
  return protectLoanHistory(async (db) => {
    if (await hasLoanHistory(db, { org_id: id })) {
      return {
        status: 409,
        message: "This organization has loan history and can’t be deleted."
      };
    }
    const org = await db.organizations.update({
      where: { id },
      data: {
        status: OrganizationStatus.INACTIVE,
        updated_by: currentUser.email
      }
    });
    await syncSubscription(db, org);
    return { status: 200, message: MESSAGES.SUCCESS.ORGANIZATION.STATUS };
  });
};

export const hardRemove = async (
  id: number,
  userId: number
): Promise<IStatus> => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  if (currentUser?.role_id !== CONSTANTS.ROLE_ID.SUPER_ID) {
    return { status: 403, message: "You can’t delete this organization." };
  }
  return protectLoanHistory(async (db) => {
    if (await hasLoanHistory(db, { org_id: id })) {
      return {
        status: 409,
        message:
          "This organization has loan history and can’t be permanently deleted."
      };
    }
    await db.organizations.delete({ where: { id } });
    return { status: 200, message: MESSAGES.SUCCESS.ORGANIZATION.DELETE };
  });
};

export const orgStatus = async (
  id: number,
  status: OrganizationStatus,
  userId: number
): Promise<IStatus> => {
  const currentUser = await UserRepository.findByValue({ id: userId });
  if (currentUser) {
    return protectLoanHistory(async db => {
      const org = await db.organizations.update({ where: { id }, data: { status, updated_by: currentUser.email } });
      await syncSubscription(db, org);
      return { status: 200, message: MESSAGES.SUCCESS.ORGANIZATION.STATUS };
    });
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.ORGANIZATION.STATUS
  };
};

export const getAll = async (actor: AuthRequest["user"], requestedId?: number) => {
  if (!actor || ![1, 2, 3].includes(actor.role_id) || (actor.role_id !== 1 && !actor.org_id))
    return { status: 403, message: "Access denied." };
  const id = actor.role_id === 1 ? requestedId : actor.org_id;
  if (requestedId !== undefined && (!Number.isSafeInteger(requestedId) || requestedId < 1 || requestedId !== id))
    return { status: 404, message: "Organization not found." };
  const selectQuery = {
    ...(actor.role_id === 1 && {
      renewal: { select: { starts_on: true, payment: { select: { plan_name: true, period_end: true, billing_cycle: true } } } },
      subscription: { select: {
      name: true, price: true, yearly_price: true, updated_at: true,
      customer_limit: true, branch_limit: true, user_limit: true
    } } }),
    id: true,
    name: true,
    email: true,
    logo: true,
    phone: true,
    address: true,
    status: true,
    created_by: true,
    updated_by: true,
    subscription_plan_id: true,
    billing_cycle: true,
    plan_start: true,
    plan_end: true,
    created_at: true,
    updated_at: true
  };
  const response = await OrganizationRepository.findMany({
    where: {
      id, deleted_at: null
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
