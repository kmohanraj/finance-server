import { Prisma, recovery_events, work_days } from "@prisma/client";
import { Actor, audit, invalidReason, readReason } from "./audit";

type Tx = Prisma.TransactionClient;
const names = {
  assign: "Recovery assigned",
  repay: "Repayment submitted",
  confirmReceipt: "Repayment confirmed",
  rejectReceipt: "Repayment rejected",
  writeOff: "Shortage written off"
} as const;
export function isRecovery(value: unknown): value is keyof typeof names {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(names, value)
  );
}

function balance(difference: Prisma.Decimal, events: recovery_events[]) {
  let recovered = new Prisma.Decimal(0);
  let writtenOff = new Prisma.Decimal(0);
  let authorized = false;
  let pending: Prisma.Decimal | null = null;
  for (const e of events) {
    switch (e.kind) {
      case "assign":
        authorized = true;
        break;
      case "repay":
        pending = e.amount;
        break;
      case "rejectReceipt":
        pending = null;
        break;
      case "confirmReceipt":
        recovered = recovered.plus(e.amount);
        pending = null;
        break;
      case "writeOff":
        writtenOff = writtenOff.plus(e.amount);
        break;
    }
  }
  const shortage = difference.negated();
  const outstanding = shortage.minus(recovered).minus(writtenOff);
  return { shortage, recovered, writtenOff, outstanding, authorized, pending };
}

export async function recoveryReport(
  tx: Tx,
  scope: Prisma.work_daysWhereInput,
  details: boolean
) {
  const days = await tx.work_days.findMany({
    where: { ...scope, status: "APPROVED", difference: { lt: 0 } },
    select: {
      id: true,
      revision: true,
      business_date: true,
      branch_name: true,
      employee_name: true,
      employee_id: true,
      note: true,
      difference: true,
      recovery_events: { orderBy: { revision: "asc" } }
    },
    orderBy: [{ business_date: "desc" }, { id: "desc" }]
  });
  const zero = new Prisma.Decimal(0);
  const totals = {
    shortage: zero,
    recovered: zero,
    writtenOff: zero,
    outstanding: zero,
    assigned: zero
  };
  const cases = [];
  for (const { difference, recovery_events, ...day } of days) {
    if (!difference) continue;
    const b = balance(difference, recovery_events);
    for (const key of [
      "shortage",
      "recovered",
      "writtenOff",
      "outstanding"
    ] as const)
      totals[key] = totals[key].plus(b[key]);
    if (b.authorized) totals.assigned = totals.assigned.plus(b.outstanding);
    if (details) cases.push({ ...day, ...b, events: recovery_events });
  }
  return { status: 200, message: { totals, cases } };
}

export async function changeRecovery(
  tx: Tx,
  user: Actor,
  d: work_days,
  action: keyof typeof names,
  body: Record<string, unknown>
) {
  const denied = { status: 403, message: "Access denied." };
  const conflict = {
    status: 409,
    message: "Recovery changed. Refresh and try again."
  };
  if (d.status !== "APPROVED" || !d.difference?.lt(0)) return conflict;
  const employee = user.role_id === 4;
  if (action === "repay") {
    if (!employee || user.user_id !== d.employee_id) return denied;
  } else if (
    employee ||
    user.user_id === d.employee_id ||
    (action === "writeOff" && user.role_id !== 2)
  )
    return denied;
  const events = await tx.recovery_events.findMany({
    where: { day_id: d.id },
    orderBy: { revision: "asc" }
  });
  const b = balance(d.difference, events);
  if (!b.outstanding.gt(0)) return conflict;
  const reason = readReason(body.reason);
  if (["assign", "writeOff", "rejectReceipt"].includes(action) && !reason)
    return invalidReason;
  let amount = b.outstanding;
  if (action === "confirmReceipt" || action === "rejectReceipt") {
    if (!b.pending) return conflict;
    amount = b.pending;
    if (
      action === "confirmReceipt" &&
      (!validAmount(body.received) || !amount.eq(body.received))
    )
      return {
        status: 400,
        message: "Enter the exact cash received or reject the repayment."
      };
  } else {
    if (b.pending) return conflict;
    if (action === "assign") {
      if (b.authorized) return conflict;
    } else {
      if (action === "repay" && !b.authorized) return denied;
      if (!validAmount(body.amount))
        return { status: 400, message: "Enter a valid amount." };
      amount = new Prisma.Decimal(body.amount);
      if (!amount.gt(0) || amount.gt(b.outstanding))
        return {
          status: 400,
          message: "Amount exceeds the outstanding balance or is zero."
        };
    }
  }
  const revision = d.revision + 1;
  const label = names[action];
  const event = await tx.recovery_events.create({
    data: {
      day_id: d.id,
      revision,
      kind: action,
      amount,
      reason: reason || label,
      actor_id: user.user_id,
      actor_name: user.name || user.email
    }
  });
  await tx.work_days.update({
    where: { id: d.id, revision: d.revision },
    data: { revision }
  });
  const after = balance(d.difference, [...events, event]);
  const state = (value: typeof b) => ({
    dayId: d.id,
    date: d.business_date,
    employee: d.employee_name,
    employeeId: d.employee_id,
    outstanding: value.outstanding.toFixed(2),
    pending: value.pending?.toFixed(2) ?? null,
    authorized: value.authorized
  });
  await audit(tx, user, {
    action: label,
    branchId: d.branch_id,
    reason: event.reason,
    before: state(b),
    after: { ...state(after), amount: amount.toFixed(2) }
  });
  return { status: 200, message: label };
}
function validAmount(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,12}(\.\d{1,2})?$/.test(value);
}
