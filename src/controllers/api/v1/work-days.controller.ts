import { Response } from "express";
import { AuthRequest } from "../../../types/type";
import { workDays } from "../../../services/day-management";
export async function days(req: AuthRequest, res: Response) {
  const result = await workDays(
    req.user,
    req.query.date,
    req.method === "POST" ? (req.body ?? {}) : undefined,
    req.query.recovery
  );
  return res.status(result.status).json({ info: result.message });
}
