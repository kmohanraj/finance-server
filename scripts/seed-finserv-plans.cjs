// Run after prisma migrate deploy. An existing untiered Basic requires explicit adoption.
require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const plans = [
  ["Basic", 299, 2999, 1, 250, 2, "For individual owners. Customer and loan management, daily collections, expenses and basic reports."],
  ["Standard", 599, 5999, 2, 1000, 5, "For growing teams. Includes Customer Map, daily settlement, employee collection history and portfolio analytics."],
  ["Premium", 999, 9999, 5, 3000, 15, "All Standard features plus advanced reporting, shortage recovery, audit history and export."],
  ["Enterprise", 1999, 19999, 15, 10000, 50, "All Premium features with higher limits and dedicated support."]
];
async function seed() {
  const refresh = process.argv.includes("--refresh-dev-chits-to-basic");
  if (refresh) {
    const url = new URL(process.env.DATABASE_CONNECTION);
    if (process.env.NODE_ENV !== "dev" || url.hostname !== "localhost" || url.pathname !== "/finance-dev29")
      throw Error("Refresh is restricted to local development");
  }
  await db.$transaction(async tx => {
    for (const [name, price, yearly_price, branch_limit, customer_limit, user_limit, description] of plans) {
      const tier = name.toUpperCase();
      const data = { tier, name, price, yearly_price, branch_limit, customer_limit, user_limit, description };
      const rows = await tx.subscription_plans.findMany({ where: { OR: [{ tier }, { name }] } });
      if (rows.length > 1) throw Error("Plan naming conflict: " + name);
      const existing = rows[0];
      if (existing && existing.tier !== tier &&
          !(tier === "BASIC" && !existing.tier && process.argv.includes("--adopt-basic=" + existing.id)))
        throw Error("Existing custom plan requires review: " + name);
      if (existing?.tier === tier && !refresh) continue;
      existing
        ? await tx.subscription_plans.update({ where: { id: existing.id }, data })
        : await tx.subscription_plans.create({ data });
    }
  }, { isolationLevel: "Serializable" });
  const saved = await db.subscription_plans.findMany({ where:{tier:{not:null}}, orderBy:{price:"asc"},
    select:{ name:true,price:true,yearly_price:true,branch_limit:true,customer_limit:true,user_limit:true,_count:{select:{organizations:true}} } });
  console.table(saved.map(p=>({...p, price:Number(p.price), yearly_price:Number(p.yearly_price),_count:p._count.organizations})));
}
seed().catch(e=>{ console.error(e.message);process.exitCode=1; }).finally(()=>db.$disconnect());
