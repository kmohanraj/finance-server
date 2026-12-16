import { currentSettings } from "./application-settings";
import { Prisma, PrismaClient, type subscription_plans } from "@prisma/client";
import moment from "moment-timezone";
import { getTimeZone } from "../utils/util";
import { featuresFor, entitlementSelect } from "./plan-features";
import { SubscriptionConflict } from "./current-subscription";

const today = () => getTimeZone().format("YYYY-MM-DD");
const asDate = (value: string) => new Date(value + "T00:00:00Z");
const snapshot = (plan: subscription_plans) => ({
  plan_id: plan.id, name: plan.name, price: plan.price.toString(),
  yearly_price: plan.yearly_price?.toString() ?? null, customer_limit: plan.customer_limit,
  branch_limit: plan.branch_limit, user_limit: plan.user_limit, features: featuresFor(plan)
});

export async function applyRenewal(tx: Prisma.TransactionClient, org_id: number, day: string) {
  const queued = await tx.pending_renewals.findUnique({
    where: { org_id }, include: { payment: true, organization: true }
  });
  if (!queued || queued.starts_on > asDate(day)) return;
  const { payment, organization } = queued;
  const terms = queued.terms as ReturnType<typeof snapshot>;
  const period = {
    plan_start: payment.period_start, plan_end: payment.period_end, billing_cycle: payment.billing_cycle,
    status: organization.status === "INACTIVE" ? "INACTIVE" as const : "ACTIVE" as const
  };
  await tx.organizations.update({ where: { id: org_id }, data: {
    ...period, subscription_plan_id: queued.plan_id, updated_by: payment.recorded_by
  } });
  await tx.subscriptions.upsert({
    where: { org_id }, update: { ...terms, ...period }, create: { org_id, ...terms, ...period }
  });
  await tx.pending_renewals.delete({ where: { org_id } });
}

// Apply due terms before serving organization data, including the first sign-in after expiry.
export async function activateDue(db: PrismaClient, org_id?: number) {
  const day = today();
  const due = await db.pending_renewals.findMany({
    where: { org_id, starts_on: { lte: asDate(day) } }, select: { org_id: true }
  });
  for (const row of due) {
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${row.org_id} FOR UPDATE`;
      await applyRenewal(tx, row.org_id, day);
    }, { isolationLevel: "ReadCommitted" });
  }
}

export async function refreshTerms(db: PrismaClient, id: number, date: Date) {
  if (date > asDate(today())) return;
  await activateDue(db, id);
  return db.organizations.findUniqueOrThrow({
    where: { id }, select: { name: true, logo: true, ...entitlementSelect }
  });
}

export async function renew(tx: Prisma.TransactionClient, org_id: number, data: Record<string, unknown>, email: string) {
  const { request_id, billing_cycle, payment_mode, paid_on, plan_id, reference } = data;
  const day = today();
  if (!Number.isSafeInteger(org_id) || org_id <= 0 || typeof plan_id !== "number" || !Number.isSafeInteger(plan_id) ||
      typeof request_id !== "string" || !/^[a-f0-9]{32}$/.test(request_id) ||
      (billing_cycle !== "MONTHLY" && billing_cycle !== "YEARLY") ||
      (payment_mode !== "CASH" && payment_mode !== "BANK" && payment_mode !== "UPI") ||
      typeof reference !== "string" || reference.trim().length > 120 ||
      typeof paid_on !== "string" || !moment.utc(paid_on, "YYYY-MM-DD", true).isValid() || paid_on > day)
    return { status: 400, message: "Check the plan, payment date and method." };
  await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${org_id} FOR UPDATE`;
  const org = await tx.organizations.findFirst({ where: { id: org_id, deleted_at: null }, include: { renewal: true } });
  if (!org) return { status: 404, message: "Organization unavailable." };
  const prior = await tx.subscription_payments.findUnique({ where: { org_id_request_id: { org_id, request_id } } });
  if (prior) {
    if (prior.period_start.getTime() !== asDate(String(data.period_start)).getTime() ||
        prior.billing_cycle !== billing_cycle || prior.payment_mode !== payment_mode ||
        prior.paid_on.getTime() !== asDate(paid_on).getTime() || prior.reference !== (reference.trim() || null) ||
        prior.recorded_by !== email || prior.amount.toFixed(2) !== data.amount || prior.plan_name !== data.plan_name)
      throw new SubscriptionConflict("This payment request has already been used.");
    return { status: 200, message: { id: prior.id } };
  }
  if (org.status === "INACTIVE") throw new SubscriptionConflict("Activate the organization before renewing.");
  if (org.renewal || data.expected_org_update !== org.updated_at.toISOString())
    throw new SubscriptionConflict("Subscription changed or already renewed. Refresh Organizations.");
  const plan = await tx.subscription_plans.findUnique({ where: { id: plan_id } });
  if (!plan?.active || data.expected_plan_update !== plan.updated_at.toISOString() || data.plan_name !== plan.name)
    throw new SubscriptionConflict("Plan changed. Refresh and check the price.");
  const amount = billing_cycle === "YEARLY" ? plan.yearly_price : plan.price;
  if (!amount || amount.lte(0) || data.amount !== amount.toFixed(2))
    throw new SubscriptionConflict("Check the payment amount against the plan price.");
  const expiry = org.plan_end && moment(org.plan_end).tz("Asia/Kolkata").format("YYYY-MM-DD");
  if (expiry && expiry >= day && !(await currentSettings(tx)).values.earlyRenewal)
    throw new SubscriptionConflict("Early renewal is disabled. Renew after the current plan expires.");
  const start = expiry && expiry >= day ? moment.utc(expiry).add(1, "day") : moment.utc(day);
  const end = start.clone().add(1, billing_cycle === "YEARLY" ? "year" : "month").subtract(1, "day");
  if (start.format("YYYY-MM-DD") !== data.period_start || end.format("YYYY-MM-DD") !== data.period_end)
    throw new SubscriptionConflict("Billing dates changed. Refresh and review the period.");
  if (reference.trim() && await tx.subscription_payments.findFirst({ where: { org_id, reference: reference.trim() } }))
    throw new SubscriptionConflict("Payment reference already recorded.");
  const payment = await tx.subscription_payments.create({ data: {
    org_id, request_id, billing_cycle, payment_mode, amount, paid_on: asDate(paid_on),
    period_start: start.toDate(), period_end: end.toDate(), reference: reference.trim() || null,
    recorded_by: email, plan_name: plan.name, invoice_name: org.name
  } });
  await tx.pending_renewals.create({ data: {
    org_id, plan_id, payment_id: payment.id, starts_on: payment.period_start, terms: snapshot(plan)
  } });
  await applyRenewal(tx, org_id, day);
  return { status: 200, message: { id: payment.id } };
}
