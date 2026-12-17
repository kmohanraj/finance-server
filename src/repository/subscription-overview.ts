import { currentSettings } from "../services/application-settings";
import moment from "moment-timezone";
import { Prisma, PrismaClient } from "@prisma/client";
import { getTimeZone } from "../utils/util";

export async function subscriptionOverview(db: PrismaClient, now = getTimeZone()) {
  const {dashboardDays} = (await currentSettings(db)).values;
  const start = now.clone().startOf("day");
  const today = start.format("YYYY-MM-DD");
  // Payment dates are SQL DATEs. Organization terms are UTC timestamps.
  const months = Array.from({ length: 6 }, (_, index) =>
    start.clone().subtract(5 - index, "months").format("YYYY-MM")
  );
  const current: Prisma.organizationsWhereInput = {
    deleted_at: null, status: "ACTIVE", subscription: { isNot: null },
    plan_start: { lt: start.clone().add(1, "day").toDate() },
    plan_end: { gte: start.toDate() }
  };
  const statusCounts = db.organizations.groupBy({
      by: ["status"], where: { deleted_at: null }, _count: { _all: true }
  });
  const planCounts = db.subscriptions.groupBy({
      by: ["plan_id"], where: { organization: current }, _count: { _all: true }
    });
  const [statuses, groups, plans, renewals, paid, totals, refunds] = await db.$transaction([
    statusCounts, planCounts,
    db.subscription_plans.findMany({
      select: { id: true, name: true, price: true, active: true }, orderBy: { price: "asc" }
    }),
    db.organizations.findMany({
      where: { ...current, renewal: null, plan_end: { gte: start.toDate(), lt: start.clone().add(dashboardDays + 1, "days").toDate() } },
      select: { id: true, name: true, plan_end: true }, orderBy: { plan_end: "asc" }
    }),
    db.$queryRaw<{ paid: bigint }[]>`
      SELECT COUNT(DISTINCT p.org_id) AS paid FROM subscription_payments p
      JOIN organizations o ON o.id = p.org_id JOIN subscriptions s ON s.org_id = o.id
      WHERE o.deleted_at IS NULL AND o.status = 'ACTIVE'
        AND o.plan_start < ${start.clone().add(1, "day").toDate()} AND o.plan_end >= ${start.toDate()}
        AND p.period_start <= ${today} AND p.period_end >= ${today} AND p.paid_on <= ${today}
        AND p.amount > COALESCE((SELECT SUM(r.amount) FROM subscription_refunds r
          WHERE r.payment_id = p.id AND r.refunded_on <= ${today}), 0)`,
    db.$queryRaw<{ monthKey: string; amount: Prisma.Decimal }[]>`
      SELECT DATE_FORMAT(p.paid_on, '%Y-%m') AS monthKey, SUM(p.amount) AS amount
      FROM subscription_payments p JOIN organizations o ON o.id = p.org_id
      WHERE o.deleted_at IS NULL AND p.paid_on BETWEEN ${months[0] + "-01"} AND ${today}
      GROUP BY DATE_FORMAT(p.paid_on, '%Y-%m')`,
    db.$queryRaw<{ monthKey: string; amount: Prisma.Decimal }[]>`
      SELECT DATE_FORMAT(r.refunded_on, '%Y-%m') AS monthKey, SUM(r.amount) AS amount
      FROM subscription_refunds r JOIN subscription_payments p ON r.payment_id = p.id
      JOIN organizations o ON o.id = p.org_id
      WHERE o.deleted_at IS NULL AND r.refunded_on BETWEEN ${months[0] + "-01"} AND ${today}
      GROUP BY DATE_FORMAT(r.refunded_on, '%Y-%m')`
  ]);
  const counts = new Map(groups.map(group => [group.plan_id, group._count._all]));
  const returned = new Map(refunds.map(row => [row.monthKey, row.amount.times(100).toNumber()]));
  const amounts = new Map(totals.map(row => [row.monthKey, row.amount.times(100).toNumber()]));
  return {
    total: statuses.reduce((sum, row) => sum + row._count._all, 0),
    inactive: statuses.find(row => row.status === "INACTIVE")?._count._all ?? 0,
    active: groups.reduce((sum, row) => sum + row._count._all, 0),
    dashboardDays,
    expiring: renewals.map(row => ({
      id: row.id, name: row.name, end: moment(row.plan_end).tz("Asia/Kolkata").format("YYYY-MM-DD")
    })),
    distribution: plans.filter(plan => plan.active || counts.has(plan.id)).map(plan => ({
      name: plan.name, price: plan.active ? plan.price.toNumber() : null, count: counts.get(plan.id) ?? 0
    })),
    payments: { paid: Number(paid[0].paid), months: months.map(month => {
      const paise = amounts.get(month) ?? 0;
      const refundedPaise = returned.get(month) ?? 0;
      return { month, paise, refundedPaise, netPaise: paise - refundedPaise };
    }) }
  };
}
