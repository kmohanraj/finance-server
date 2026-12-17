import type { Prisma } from "@prisma/client";

export const premiumAccess = (tier?: string | null) =>
  !tier || tier === "PREMIUM" || tier === "ENTERPRISE";

export const upgradeRequired = { status: 403, message: "This feature requires a higher subscription plan." };

// Always run within the same serializable transaction as the write.
export async function capacityError(tx: Prisma.TransactionClient, org_id: number,
  kind: "branch" | "customer" | "user") {
  const org = await tx.organizations.findFirst({
    where: { id: org_id, deleted_at: null },
    select: {
      subscription: { select: { name: true, branch_limit: true, customer_limit: true, user_limit: true } },
      subscription_plans: { select: {
      tier: true, name: true, branch_limit: true, customer_limit: true, user_limit: true
    } } }
  });
  if (!org) return { status: 403, message: "Organization unavailable." };
  const plan = org.subscription_plans;
  // Legacy plans did not enforce their informational customer limit.
  if (!plan || (!org.subscription && !plan.tier && plan.branch_limit == null && plan.user_limit == null)) return;
  const assigned = org.subscription;
  const limit = (assigned ?? plan)[`${kind}_limit`];
  if (limit == null) return;
  const used = kind === "branch" ? await tx.branches.count({ where: { org_id } })
    : kind === "customer" ? await tx.customers.count({ where: { org_id, deleted_at: null } })
    : await tx.users.count({ where: { org_id, is_active: true, deleted_at: null } });
  if (used >= limit) return { status: 409, message:
    `${assigned?.name ?? plan.name} plan limit reached (${limit} ${kind}${limit === 1 ? "" : "s"}). Contact your administrator to upgrade.` };
}
