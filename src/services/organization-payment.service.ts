import { Prisma } from "@prisma/client";
import { PrismaDBClient } from "../app";
import { getTimeZone } from "../utils/util";

const parseDate = (value: unknown) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1000) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date;
};

const organizationExists = (id: number) => PrismaDBClient.organizations.findFirst({
  where: { id, deleted_at: null },
  select: { id: true }
});

const paymentSelect = {
  id: true,
  billing_cycle: true,
  amount: true,
  paid_on: true,
  period_start: true,
  period_end: true,
  payment_mode: true,
  reference: true,
  recorded_by: true,
  renewal: { select: { starts_on: true } },
  invoice_name: true,
  plan_name: true,
  refunds: { orderBy: { id: "desc" }, select: {
    id: true, amount: true, reason: true, recorded_by: true, refunded_on: true, created_at: true
  } }
} satisfies Prisma.subscription_paymentsSelect;

export const list = async (orgId: number) => {
  if (!Number.isSafeInteger(orgId) || orgId <= 0) {
    return { status: 400, info: "Invalid organization." };
  }
  if (!(await organizationExists(orgId))) return { status: 404, info: "Organization not found." };
  const records = await PrismaDBClient.subscription_payments.findMany({
    where: { org_id: orgId },
    select: paymentSelect,
    orderBy: [{ paid_on: "desc" }, { id: "desc" }]
  });
  return { status: 200, info: records };
};

export const ledger = () => PrismaDBClient.subscription_payments.findMany({
  where: { organization: { deleted_at: null } },
  select: { ...paymentSelect, org_id: true, organization: { select: { name: true } } },
  orderBy: [{ paid_on: "desc" }, { id: "desc" }]
});

export async function saveRefund(tx: Prisma.TransactionClient, id: number, data: Record<string, unknown>, email: string) {
  const { amount, reason, request_id, expected_refunded } = data;
  const date = parseDate(data.refunded_on);
  if (!Number.isSafeInteger(id) || id < 1 || !date || String(data.refunded_on) > getTimeZone().format("YYYY-MM-DD") ||
    typeof amount !== "string" || !/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 ||
    typeof reason !== "string" || !reason.trim() || reason.length > 500 ||
    typeof request_id !== "string" || !/^[a-f0-9]{32}$/.test(request_id) ||
    typeof expected_refunded !== "number" || !Number.isSafeInteger(expected_refunded) || expected_refunded < 0)
    return { status: 400, info: "Enter a valid refund amount, date and reason." };

  // Serialize refunds for the same invoice, including requests from different admins.
  await tx.$queryRaw`SELECT id FROM subscription_payments WHERE id = ${id} FOR UPDATE`;
  const payment = await tx.subscription_payments.findFirst({
    where: { id, organization: { deleted_at: null } }, select: { paid_on: true, amount: true }
  });
  if (!payment) return { status: 404, info: "Payment unavailable." };
  if (date < payment.paid_on) return { status: 400, info: "Refund date precedes payment." };
  const prior = await tx.subscription_refunds.findUnique({ where: { request_id } });
  if (prior) {
    if (prior.payment_id === id && prior.amount.equals(amount) && prior.reason === reason.trim() &&
      prior.refunded_on.getTime() === date.getTime() && prior.recorded_by === email)
      return { status: 200, info: prior.id };
    return { status: 409, info: "Refund request already used." };
  }
  const sum = await tx.subscription_refunds.aggregate({ where: { payment_id: id }, _sum: { amount: true } });
  const refunded = sum._sum.amount ?? new Prisma.Decimal(0);
  if (!refunded.times(100).equals(expected_refunded))
    return { status: 409, info: "Refund balance changed. Refresh the ledger." };
  if (refunded.plus(amount).gt(payment.amount))
    return { status: 400, info: "Refund exceeds the outstanding payment balance." };
  if (refunded.plus(amount).equals(payment.amount)) {
    await tx.pending_renewals.deleteMany({ where: { payment_id: id } });
  }
  const entry = await tx.subscription_refunds.create({ data: {
    payment_id: id, request_id, amount, reason: reason.trim(), refunded_on: date, recorded_by: email
  } });
  return { status: 201, info: entry.id };
}

export const refund = (id: number, data: Record<string, unknown>, email: string) =>
  PrismaDBClient.$transaction(tx => saveRefund(tx, id, data, email), { isolationLevel: "ReadCommitted" });
