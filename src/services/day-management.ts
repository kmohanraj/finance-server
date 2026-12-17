import { premiumAccess, upgradeRequired } from "./plan-access";
import { changeRecovery, isRecovery, recoveryReport } from "./recoveries";
import { Prisma, work_days } from "@prisma/client";
import { audit, Actor, readReason, invalidReason } from "./audit";
import { protectLoanHistory } from "./loan-protection";
import { getTimeZone } from "../utils/util";
import moment from "moment-timezone";

type Tx = Prisma.TransactionClient;
const denied = { status: 403, message: "Access denied." };
const conflict = {
  status: 409,
  message: "Settlement has changed. Refresh and try again."
};
const ok = { status: 200, message: "Settlement updated." };
const cash = (v: unknown) =>
  (typeof v === "string" || typeof v === "number") &&
  /^\d{1,10}(\.\d{1,2})?$/.test(String(v))
    ? new Prisma.Decimal(v)
    : null;
const today = () => getTimeZone().format("YYYY-MM-DD");
const enabled = async (tx: Tx, org_id: number) =>
  !!(await tx.day_settings.findUnique({ where: { org_id } }))?.enabled;

async function openSettlement(
  tx: Tx,
  user: Actor,
  branch_id: number,
  date: string,
  checkIn = false
) {
  const org_id = user.org_id;
  const branch = await tx.branches.findFirstOrThrow({
    where: { id: branch_id, org_id }
  });
  const day = await tx.work_days.create({
    data: {
      org_id,
      branch_id,
      branch_name: branch.name,
      employee_id: user.user_id,
      employee_name: user.name || user.email,
      business_date: date,
      opening: 0
    }
  });
  await audit(tx, user, {
    action: checkIn ? "Day started" : "Settlement opened",
    reason: checkIn ? "Optional check-in" : "First collection",
    branchId: branch_id,
    before: {},
    after: record(day)
  });
  return day.id;
}

export async function paymentDay(tx: Tx, user: Actor, branch: number | null) {
  if (!(user.features?.settlement ?? (user.planTier !== "BASIC")) || user.role_id !== 4 || !(await enabled(tx, user.org_id))) return null;
  if (!branch || branch !== user.branch_id) return false;
  const date = today();
  const day = await tx.work_days.findFirst({
    where: {
      org_id: user.org_id,
      employee_id: user.user_id,
      business_date: date
    }
  });
  if (!day) return openSettlement(tx, user, branch, date);
  return day.branch_id === branch && day.status === "OPEN" ? day.id : false;
}

async function eligible(tx: Tx, d: work_days) {
  const start = moment.tz(d.business_date, "Asia/Kolkata");
  return tx.expenses.findMany({
    where: {
      org_id: d.org_id,
      branch_id: d.branch_id,
      user_id: d.employee_id,
      status: "APPROVED",
      deleted_at: null,
      expense_type_id: { not: 1 },
      work_day_id: null,
      expense_date: { gte: start.toDate(), lt: start.add(1, "day").toDate() }
    },
    select: { id: true, name: true, amount: true, expense_type_id: true }
  });
}

async function summaries(tx: Tx, days: work_days[]) {
  const totals = new Map(
    days.map((d) => [
      d.id,
      {
        CASH: new Prisma.Decimal(0),
        UPI: new Prisma.Decimal(0),
        BANK: new Prisma.Decimal(0),
        customers: new Set<number>(),
        payments: 0
      }
    ])
  );
  if (days.length) {
    const rows = await tx.collections.findMany({
      where: { work_day_id: { in: [...totals.keys()] }, deleted_at: null },
      select: {
        work_day_id: true,
        payment_mode: true,
        amount: true,
        loans: { select: { customer_id: true } }
      }
    });
    for (const row of rows) {
      const t = totals.get(row.work_day_id ?? -1);
      if (!t) throw new Error("Unknown collection day");
      t[row.payment_mode] = t[row.payment_mode].plus(row.amount);
      if (row.loans) t.customers.add(row.loans.customer_id);
      t.payments++;
    }
  }
  return (
    d: work_days,
    expenses: Awaited<ReturnType<typeof eligible>> = []
  ) => {
    const t = totals.get(d.id);
    if (!t) throw new Error("Missing day totals");
    const spent = expenses.reduce(
      (s, e) => s.plus(e.amount),
      new Prisma.Decimal(0)
    );
    return {
      cash: t.CASH.toFixed(2),
      upi: t.UPI.toFixed(2),
      bank: t.BANK.toFixed(2),
      customers: t.customers.size,
      payments: t.payments,
      spent: spent.toFixed(2),
      expected: d.opening.plus(t.CASH).minus(spent).toFixed(2),
      expenses: expenses.map((e) => ({ ...e, amount: e.amount.toFixed(2) }))
    };
  };
}
function auditTotals(snapshot: Prisma.JsonValue) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot))
    return {};
  const { cash, upi, bank, spent, expected, customers, payments, expenses } =
    snapshot;
  const rows = Array.isArray(expenses) ? expenses : [];
  const labels = rows.map((e) => {
    const row = e as Prisma.JsonObject;
    return "#" + row.id + " (" + row.amount + ")";
  });
  return {
    cash,
    upi,
    bank,
    spent,
    expected,
    customers,
    payments,
    expenses: labels.join(", ")
  };
}
const record = (d: work_days) => ({
  dayId: d.id,
  employee: d.employee_name,
  employeeId: d.employee_id,
  date: d.business_date,
  status: d.status,
  opening: d.opening.toString(),
  submitted: d.submitted?.toString() ?? null,
  difference: d.difference?.toString() ?? null,
  revision: d.revision,
  ...auditTotals(d.snapshot)
});

export function workDays(
  user: Actor | undefined,
  query?: unknown,
  body?: Record<string, unknown>,
  recovery?: unknown
) {
  if (
    !user?.org_id ||
    !user.user_id ||
    ![2, 3, 4].includes(user.role_id) ||
    (user.role_id === 3 && !user.branch_id)
  )
    return Promise.resolve(denied);
  if (!(user.features?.settlement ?? (user.planTier !== "BASIC")) ||
      (!(user.features?.recovery ?? premiumAccess(user.planTier)) && (recovery || isRecovery(body?.action)))) return upgradeRequired;
  const { org_id, user_id, branch_id } = user;
  const admin = user.role_id === 2,
    employee = user.role_id === 4;
  const scope = {
    org_id,
    ...(employee ? { employee_id: user_id } : admin ? {} : { branch_id })
  };
  return protectLoanHistory(async (tx) => {
    if (!body && (recovery === "details" || recovery === "summary"))
      return recoveryReport(tx, scope, recovery === "details");
    const active = await enabled(tx, org_id);
    const current = today();
    if (!body) {
      const date = query ?? current;
      if (
        typeof date !== "string" ||
        !moment(date, "YYYY-MM-DD", true).isValid()
      )
        return { status: 400, message: "Invalid date." };
      const days = await tx.work_days.findMany({
        include: { _count: { select: { recovery_events: true } } },
        where: {
          ...scope,
          OR: [
            { business_date: date },
            ...(date === current
              ? [{ status: { not: "APPROVED" as const } }]
              : [])
          ]
        },
        orderBy: [{ business_date: "desc" }, { id: "desc" }]
      });
      const summary = await summaries(
        tx,
        days.filter((d) => d.status === "OPEN")
      );
      const rows = await Promise.all(
        days.map(async ({ _count, ...d }) => ({
          ...d,
          recoveryStarted: _count.recovery_events > 0,
          eligible:
            employee && d.status === "OPEN" ? await eligible(tx, d) : [],
          summary: d.status === "OPEN" ? summary(d) : d.snapshot
        }))
      );
      return {
        status: 200,
        message: {
          enabled: active,
          today: current,
          date,
          // Keep older mobile clients usable during rollout.
          notStarted: [],
          eligible: rows.find((d) => d.status === "OPEN")?.eligible ?? [],
          days: rows
        }
      };
    }
    const { action, id, revision } = body;
    const reason = readReason(body.reason);
    if (action === "configure") {
      if (!admin || typeof body.enabled !== "boolean") return denied;
      if (
        !body.enabled &&
        (await tx.work_days.count({
          where: { org_id, status: { not: "APPROVED" } }
        }))
      )
        return {
          status: 409,
          message: "Approve all outstanding settlements first."
        };
      await tx.day_settings.upsert({
        where: { org_id },
        create: { org_id, enabled: body.enabled },
        update: { enabled: body.enabled }
      });
      await audit(tx, user, {
        action: "Day settings changed",
        reason: "Organization setting",
        before: { enabled: active },
        after: { enabled: body.enabled }
      });
      return ok;
    }
    if (!active && !isRecovery(action)) return conflict;
    if (action === "start") {
      if (!employee || !branch_id) return denied;
      // Older clients may still send zero. Never accept an estimated collection.
      if (body.opening != null && !cash(body.opening)?.isZero())
        return { status: 400, message: "Check in without an opening amount." };
      if (
        await tx.work_days.findFirst({
          where: { ...scope, business_date: current }
        })
      )
        return conflict;
      await openSettlement(tx, user, branch_id, current, true);
      return ok;
    }
    if (typeof id !== "number" || !Number.isSafeInteger(id)) return conflict;
    const d = await tx.work_days.findFirst({ where: { ...scope, id } });
    if (!d || revision !== d.revision) return conflict;
    if (isRecovery(action)) return changeRecovery(tx, user, d, action, body);
    if (
      action === "reopen" &&
      admin &&
      (await tx.recovery_events.count({ where: { day_id: id } }))
    )
      return {
        status: 409,
        message: "A settlement with recovery activity cannot be reopened."
      };
    const event = { branchId: d.branch_id, before: record(d) };
    const update = (data: Prisma.work_daysUpdateInput) =>
      tx.work_days.update({
        where: { id },
        data: { ...data, revision: { increment: 1 } }
      });
    if (action === "submit") {
      if (!employee || d.status !== "OPEN") return denied;
      const submitted = cash(body.submitted);
      if (!submitted) return { status: 400, message: "Enter cash submitted." };
      const ids = body.expenseIds ?? [];
      if (!Array.isArray(ids)) return conflict;
      const expenses = (await eligible(tx, d)).filter((e) =>
        ids.includes(e.id)
      );
      if (expenses.length !== ids.length) return conflict;
      const snapshot = (await summaries(tx, [d]))(d, expenses);
      if (ids.length && snapshot.spent !== body.spent) return conflict;
      const difference = submitted.minus(snapshot.expected);
      if (!difference.isZero() && !reason) return invalidReason;
      if (ids.length)
        await tx.expenses.updateMany({
          where: { id: { in: ids } },
          data: { work_day_id: id }
        });
      const after = await update({
        status: "SUBMITTED",
        open_employee: null,
        submitted,
        difference,
        note: reason || null,
        ended_at: new Date(),
        snapshot
      });
      await audit(tx, user, {
        ...event,
        action: "Day submitted",
        reason: reason || "Cash reconciled",
        after: record(after)
      });
      return ok;
    }
    if (employee || d.employee_id === user_id) return denied;
    if (action === "approve" && d.status === "SUBMITTED") {
      if (!d.submitted || !cash(body.received)?.equals(d.submitted))
        return {
          status: 400,
          message:
            "Received cash differs. Return the settlement for correction."
        };
      const after = await update({
        status: "APPROVED",
        approved_at: new Date(),
        approved_by: user_id
      });
      await audit(tx, user, {
        ...event,
        action: "Day approved",
        reason: "Cash verified",
        after: record(after)
      });
      return ok;
    }
    if (
      (action === "return" && d.status === "SUBMITTED") ||
      (admin && action === "reopen" && d.status === "APPROVED")
    ) {
      if (!reason) return invalidReason;
      await tx.expenses.updateMany({
        where: { work_day_id: id },
        data: { work_day_id: null }
      });
      const after = await update({
        status: "OPEN",
        open_employee: null,
        review_note: reason,
        ended_at: null,
        approved_at: null,
        approved_by: null
      });
      await audit(tx, user, {
        ...event,
        action: action === "return" ? "Day returned" : "Day reopened",
        reason,
        after: record(after)
      });
      return ok;
    }
    return denied;
  });
}
