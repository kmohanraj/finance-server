// Read-only development check. Run after seed-finserv-plans.cjs.
require("dotenv").config();
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const source = fs.readFileSync("src/services/plan-access.ts", "utf8");
const access = {};
new Function("exports",ts.transpileModule(source, {compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS
}}).outputText)(access);
async function check() {
  const plans = await db.subscription_plans.findMany({
    where: { tier: { not: null } }, include: { _count: { select: { organizations: true } } },
    orderBy: { price: "asc" }
  });
  assert.deepEqual(plans.map(p=>p.tier).sort(), ["BASIC","ENTERPRISE","PREMIUM","STANDARD"]);
  const kinds = ["branch", "customer", "user"];
  for (const plan of plans) {
    assert.equal(plan.tier, plan.name.toUpperCase());
    assert.equal(access.premiumAccess(plan.tier), ["Premium", "Enterprise"].includes(plan.name));
    for (const kind of kinds) {
      const limit = plan[kind + "_limit"];
      const model = kind === "branch" ? "branches" : kind + "s";
      for (const used of [limit - 1, limit, limit + 1]) {
        const tx = {
          organizations: { findFirst: async () => ({ subscription_plans: plan }) },
          [model]: { count: async ({ where }) => {
            assert.equal(where.org_id, 4);
            if (kind === "user") assert.equal(where.is_active, true);
            if (kind !== "branch") assert.equal(where.deleted_at, null);
            return used;
          }}
        };
        const error = await access.capacityError(tx, 4, kind);
        assert.equal(error?.status, used < limit ? undefined : 409);
      }
    }
  }
  const orgs = await db.organizations.findMany({
    where: { deleted_at: null, subscription_plans: { tier: "BASIC" } }, select: { id: true }
  });
  for (const org of orgs) {
    for (const kind of kinds) await access.capacityError(db, org.id, kind);
  }
  console.log("Verified four plans and 36 quota boundaries. Basic organization count:", orgs.length);
}
check().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
