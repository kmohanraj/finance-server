import type { Prisma, organizations } from "@prisma/client";
import { featuresFor } from "./plan-features";

export class SubscriptionConflict extends Error {}

export async function syncSubscription(tx: Prisma.TransactionClient, org: organizations, expectedUpdate?: string) {
  const org_id = org.id;
  const old = await tx.subscriptions.findUnique({ where: { org_id } });
  const plan_id = org.subscription_plan_id;
  if (!plan_id) {
    if (old) await tx.subscriptions.delete({ where: { org_id } });
    return;
  }
  const { billing_cycle, plan_start, plan_end, status } = org;
  const period = { billing_cycle, plan_start, plan_end, status };
  const extended = !!plan_end && (!old?.plan_end || plan_end > old.plan_end);
  if (old?.plan_id === plan_id && !extended && billing_cycle === old.billing_cycle) {
    if (old.plan_start?.getTime() !== plan_start?.getTime() ||
        old.plan_end?.getTime() !== plan_end?.getTime() || old.status !== status)
      await tx.subscriptions.update({ where: { org_id }, data: period });
    return;
  }
  const plan = await tx.subscription_plans.findUnique({ where: { id: plan_id } });
  if (!plan?.active || (expectedUpdate !== undefined && expectedUpdate !== plan.updated_at.toISOString()))
    throw new SubscriptionConflict("The plan changed. Reload and check the price before saving.");
  const { name, price, yearly_price, customer_limit, branch_limit, user_limit } = plan;
  const terms = { ...period, plan_id, name, price, yearly_price, customer_limit, branch_limit, user_limit, features: featuresFor(plan) };
  await tx.subscriptions.upsert({ where: { org_id }, create: { org_id, ...terms }, update: terms });
}
