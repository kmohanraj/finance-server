import { Response } from "express";
import moment from "moment-timezone";
import { Prisma } from "@prisma/client";
import { PrismaDBClient } from "../../../app";
import { AuthRequest } from "../../../types/type";

const date = (input: unknown) =>
  typeof input === "string" ? moment.tz(input, "YYYY-MM-DD", true, "Asia/Kolkata") : moment.invalid();
const positive = (id: unknown) => Number.isSafeInteger(id) && Number(id) > 0;

export async function collectionReport(req: AuthRequest, res: Response) {
  const actor = req.user;
  if (actor?.features?.employeeReports === false) return res.status(403).json({ info: "Employee reports are disabled for this plan." });
  if (!actor || !positive(actor.org_id) || !positive(actor.user_id) ||
      ![2, 3, 4].includes(actor.role_id) || (actor.role_id !== 2 && !positive(actor.branch_id))) {
    return res.status(403).json({ info: "Access denied." });
  }
  const from = date(req.query.from);
  const to = date(req.query.to);
  if (!from.isValid() || !to.isValid() || from.isAfter(to)) {
    return res.status(400).json({ info: "Invalid collection dates." });
  }
  const scope = actor.role_id === 4 ? Prisma.sql`AND c.collector_id = ${actor.user_id}`
    : actor.role_id === 3 ? Prisma.sql`AND b.id = ${actor.branch_id}` : Prisma.empty;
  try {
    const rows = await PrismaDBClient.$queryRaw(Prisma.sql`
      SELECT c.id, c.created_at, c.amount, c.payment_mode, c.payment_reference,
        c.collector_id, u.name AS collector_name, b.id AS branch_id, b.name AS branch,
        cu.id AS customer_id, cu.name, cu.customer_code, l.id AS loan_id, l.loan_number
      FROM collections c
      JOIN loans l ON l.id = c.loan_id
      JOIN customers cu ON cu.id = l.customer_id
      JOIN branches b ON b.id = c.collection_branch_id AND b.org_id = cu.org_id
      LEFT JOIN users u ON u.id = c.collector_id AND u.org_id = cu.org_id
      WHERE cu.org_id = ${actor.org_id} AND c.deleted_at IS NULL
        AND c.created_at >= ${from.toDate()} AND c.created_at < ${to.add(1, "day").toDate()}
        ${scope}
      ORDER BY c.created_at DESC, c.id DESC
    `);
    res.set("Cache-Control", "no-store");
    return res.json({ info: rows });
  } catch {
    return res.status(500).json({ info: "Could not load collections." });
  }
}
