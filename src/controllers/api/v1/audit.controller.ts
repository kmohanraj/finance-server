import { premiumAccess } from "../../../services/plan-access";
import { Response } from "express";
import { Prisma } from "@prisma/client";
import moment from "moment";
import { PrismaDBClient } from "../../../app";
import { AuthRequest } from "../../../types/type";
import { cancellation } from "../../../services/loan-cancellation";
import { getTimeZone } from "../../../utils/util";

export async function review(req: AuthRequest, res: Response) {
  const result = await cancellation(
    req.user,
    Number(req.params.loanId),
    req.body ?? {}
  );
  return res.status(result.status).json({ info: result.message });
}

export async function list(req: AuthRequest, res: Response) {
  const actor = req.user;
  const q = req.query;
  if (
    !actor?.org_id ||
    (q.export && !(actor.features?.auditExport ?? premiumAccess(actor.planTier))) ||
    !actor.user_id ||
    ![2, 3, 4].includes(actor.role_id) ||
    (actor.role_id === 3 && !actor.branch_id) ||
    ((q.export || q.summary || q.pending) && actor.role_id !== 2)
  )
    return res.status(403).json({ info: "Access denied." });
  const where: Prisma.audit_logsWhereInput = {
    org_id: actor.org_id,
    ...(actor.role_id === 3 ? { branch_id: actor.branch_id } : {}),
    ...(actor.role_id === 4 ? { actor_id: actor.user_id } : {})
  };
  try {
    if (q.summary) {
      const start = getTimeZone().startOf("day");
      const rows = await PrismaDBClient.audit_logs.groupBy({
        by: ["action"],
        where: {
          ...where,
          created_at: {
            gte: start.toDate(),
            lt: start.clone().add(1, "day").toDate()
          },
          action: {
            in: [
              "Customer archived",
              "Collection modified",
              "Collection reversed",
              "Loan modified",
              "Expense modified",
              "Recovery assigned",
              "Repayment submitted",
              "Repayment confirmed",
              "Repayment rejected",
              "Shortage written off",
              "Loan cancelled"
            ]
          }
        },
        _sum: { amount_delta: true },
        _count: { _all: true }
      });
      return res.json({
        info: rows.map((row) => ({
          action: row.action,
          count: row._count._all,
          delta: row._sum.amount_delta
        }))
      });
    }
    if (q.pending) {
      const requests = await PrismaDBClient.loan_cancellations.findMany({
        where: {
          org_id: actor.org_id,
          status: "PENDING",
          requested_by: { not: actor.user_id }
        },
        orderBy: { id: "asc" },
        take: 50
      });
      const rows = await PrismaDBClient.audit_logs.findMany({
        where: {
          ...where,
          action: "Cancellation requested",
          approval_id: { in: requests.map((r) => r.id) }
        },
        orderBy: { id: "asc" }
      });
      return res.json({ info: rows });
    }
    const text = (val: unknown) =>
      typeof val === "string" ? val.trim().slice(0, 120) : "";
    const search = text(q.search);
    if (search)
      where.OR = [
        { customer_name: { contains: search } },
        { customer_code: { contains: search } },
        { loan_number: { contains: search } },
        { actor_name: { contains: search } },
        { branch_name: { contains: search } }
      ];
    if (text(q.actor)) where.actor_name = { contains: text(q.actor) };
    if (text(q.branch)) where.branch_name = { contains: text(q.branch) };
    if (text(q.action)) where.action = text(q.action);
    if (q.from || q.to) {
      const from = moment.tz(text(q.from), "YYYY-MM-DD", true, "Asia/Kolkata");
      const to = moment.tz(text(q.to), "YYYY-MM-DD", true, "Asia/Kolkata");
      if (!from.isValid() || !to.isValid() || from.isAfter(to))
        return res.status(400).json({ info: "Invalid dates." });
      where.created_at = { gte: from.toDate(), lt: to.add(1, "day").toDate() };
    }
    if (q.before) {
      const before = Number(q.before);
      if (!Number.isSafeInteger(before) || before < 1)
        return res.status(400).json({ info: "Invalid cursor." });
      where.id = { lt: before };
    }
    const limit = q.export ? 250 : 25;
    const rows = await PrismaDBClient.audit_logs.findMany({
      where,
      orderBy: { id: "desc" },
      take: limit + 1
    });
    return res.json({
      info: { rows: rows.slice(0, limit), hasMore: rows.length > limit }
    });
  } catch {
    return res.status(500).json({ info: "Could not load audit history." });
  }
}
