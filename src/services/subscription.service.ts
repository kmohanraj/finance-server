import { featuresFor, validFeatures } from "./plan-features";
import { Prisma } from "@prisma/client";
import * as SubscriptionRepository from "../repository/subscription.repository";
import CONSTANTS from "../config/constants";
import { IStatus } from "../types/type";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

export type SubscriptionPlanInput = {
  expected_updated_at?: string;
  active?: boolean;
  features?: unknown;
  name?: string;
  yearly_price?: number | string | null;
  branch_limit?: number | null;
  user_limit?: number | null;
  price?: number | string;
  customer_limit?: number | null;
  description?: string | null;
};

const invalid = (): IStatus => ({
  status: STATUS_CODE.STATUS_400,
  message: MESSAGES.ERROR.SUBSCRIPTION.INVALID
});

const optionalNumber = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return parsed;
};

function planFields(data: SubscriptionPlanInput) {
  if (data.features !== undefined && !validFeatures(data.features)) return;
  const fields: { features?: ReturnType<typeof featuresFor>; yearly_price?: number | null; branch_limit?: number | null; user_limit?: number | null } = {};
  if (data.features !== undefined) fields.features = data.features;
  for (const key of ["yearly_price", "branch_limit", "user_limit"] as const) {
    if (data[key] === undefined) continue;
    const n = optionalNumber(data[key]);
    if (n === undefined || (n !== null && (n <= 0 || (key === "yearly_price" ? n > 99999999.99 : !Number.isInteger(n) || n > 2147483647)))) return;
    fields[key] = n;
  }
  return fields;
}

const serialize = (plan: {
  tier?: string | null; features?: unknown;
  yearly_price?: Prisma.Decimal | null;
  price: Prisma.Decimal | number | string | null;
}) => ({
  ...plan,
  features: featuresFor(plan),
  yearly_price: plan.yearly_price == null ? null : Number(plan.yearly_price),
  price: plan.price == null ? 0 : Number(plan.price)
});

const isDuplicateName = async (name: string, id?: number) => {
  const existing = await SubscriptionRepository.findByValue({
    name,
    ...(id ? { id: { not: id } } : {})
  });
  return Boolean(existing);
};

export const create = async (data: SubscriptionPlanInput): Promise<IStatus> => {
  const name = data.name?.trim();
  const price = optionalNumber(data.price);
  const customerLimit = optionalNumber(data.customer_limit);

  if (!name || price === null || price === undefined) return invalid();
  if (customerLimit === undefined || (customerLimit != null && (!Number.isInteger(customerLimit) || customerLimit > 2147483647))) return invalid();

  if (await isDuplicateName(name)) {
    return {
      status: STATUS_CODE.STATUS_409,
      message: MESSAGES.ERROR.SUBSCRIPTION.EXISTS
    };
  }

  const fields = planFields(data);
  if (!fields) return invalid();
  const response = await SubscriptionRepository.create({
    ...fields,
    name,
    price,
    customer_limit: customerLimit,
    description: data.description?.trim() || null
  });

  if (response && "id" in response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: MESSAGES.SUCCESS.SUBSCRIPTION.CREATE
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.SUBSCRIPTION.CREATE
  };
};

export const update = async (
  data: SubscriptionPlanInput,
  id: number
): Promise<IStatus> => {
  const existing = await SubscriptionRepository.findById(id);
  if (!existing) {
    return {
      status: STATUS_CODE.STATUS_404,
      message: MESSAGES.ERROR.SUBSCRIPTION.FIND_BY_ID
    };
  }

  const fields = planFields(data);
  if (!fields) return invalid();
  if (existing.tier && (fields.branch_limit === null || fields.user_limit === null ||
      fields.yearly_price === null || (data.customer_limit !== undefined && !optionalNumber(data.customer_limit))))
    return invalid();
  const payload: Prisma.subscription_plansUncheckedUpdateInput = { ...fields };
  if (data.name !== undefined) {
    const name = data.name.trim();
    if (!name) return invalid();
    if (await isDuplicateName(name, id)) {
      return {
        status: STATUS_CODE.STATUS_409,
        message: MESSAGES.ERROR.SUBSCRIPTION.EXISTS
      };
    }
    payload.name = name;
  }
  if (data.price !== undefined) {
    const price = optionalNumber(data.price);
    if (price === null || price === undefined) return invalid();
    payload.price = price;
  }
  if (data.customer_limit !== undefined) {
    const customerLimit = optionalNumber(data.customer_limit);
    if (customerLimit === undefined || (customerLimit != null && (!Number.isInteger(customerLimit) || customerLimit > 2147483647))) return invalid();
    payload.customer_limit = customerLimit;
  }

  if (data.description !== undefined) {
    payload.description = data.description?.trim() || null;
  }

  if (data.active !== undefined) {
    if (typeof data.active !== "boolean") return invalid();
    payload.active = data.active;
  }
  if (data.expected_updated_at !== undefined && data.expected_updated_at !== existing.updated_at.toISOString())
    return { status: 409, message: "The plan changed. Reload before saving." };
  const response = await SubscriptionRepository.update(payload, id, existing.updated_at);
  if (!response) return { status: 409, message: "The plan changed. Reload before saving." };
  return { status: 200, message: MESSAGES.SUCCESS.SUBSCRIPTION.UPDATE };
};

export const getAll = async (): Promise<IStatus> => {
  const response = await SubscriptionRepository.getAll();
  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: response.map(serialize)
    };
  }
  return {
    status: STATUS_CODE.STATUS_500,
    message: MESSAGES.ERROR.SUBSCRIPTION.GET_ALL
  };
};

export const getById = async (id: number): Promise<IStatus> => {
  const response = await SubscriptionRepository.findById(id);
  if (response) {
    return {
      status: STATUS_CODE.STATUS_200,
      message: serialize(response)
    };
  }
  return {
    status: STATUS_CODE.STATUS_404,
    message: MESSAGES.ERROR.SUBSCRIPTION.FIND_BY_ID
  };
};

export const remove = (id: number) => update({ active: false }, id);
