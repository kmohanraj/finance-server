// Integration check in a rollback-only transaction on local development.
require("dotenv").config();
require("ts-node/register/transpile-only");
const assert = require("node:assert/strict");
const { PrismaClient } = require("@prisma/client");
const { syncSubscription } = require("../src/services/current-subscription");
const { assignedFeatures, featuresFor, entitlementSelect } = require("../src/services/plan-features");
const { capacityError } = require("../src/services/plan-access");
const db = new PrismaClient();
const rollback = new Error("Verification complete");
async function run() {
  const url = new URL(process.env.DATABASE_CONNECTION);
  assert.equal(process.env.NODE_ENV, "dev");
  assert.equal(url.hostname, "localhost");
  assert.equal(url.pathname, "/finance-dev29");
  const before = await db.subscriptions.findMany({ orderBy: { org_id: "asc" } });
  await db.$transaction(async tx => {
    const org = await tx.organizations.findFirstOrThrow({ where: { deleted_at: null, subscription: { isNot: null } } });
    const plan = await tx.subscription_plans.findUniqueOrThrow({ where: { id: org.subscription_plan_id } });
    const read = () => tx.organizations.findUniqueOrThrow({ where: { id: org.id }, select: entitlementSelect });
    const old = assignedFeatures(await read());
    const next = await tx.subscription_plans.update({ where: { id: plan.id }, data: {
      price: 987, customer_limit: 1,
      features: { ...featuresFor(plan), map: !old.map }
    } });

    assert.deepEqual(assignedFeatures(await read()), old);
    await syncSubscription(tx, org);
    assert.deepEqual(assignedFeatures(await read()), old);
    const renewed = await tx.organizations.update({ where: { id: org.id },
      data: { plan_end: new Date((org.plan_end?.getTime() || Date.now()) + 86400000) } });
    await assert.rejects(syncSubscription(tx, renewed, "stale"), /plan changed/);
    await syncSubscription(tx, renewed, next.updated_at.toISOString());
    assert.equal(assignedFeatures(await read()).map, !old.map);
    const sub = await tx.subscriptions.findUniqueOrThrow({ where: { org_id: org.id } });
    assert.equal(+sub.price, 987);
    assert.equal(sub.customer_limit, 1);
    const count = await tx.customers.count({ where: { org_id: org.id, deleted_at: null } });
    assert.equal((await capacityError(tx, org.id, "customer"))?.status, count >= 1 ? 409 : undefined);
    throw rollback;
  }, { isolationLevel: "Serializable" }).catch(error => { if (error !== rollback) throw error; });
  assert.deepEqual(await db.subscriptions.findMany({ orderBy: { org_id: "asc" } }), before);
  console.log("Verified assigned features, renewal, stale-price protection, limits and rollback.");
}
run().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.$disconnect());
