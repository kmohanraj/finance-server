import express from "express";
import * as DashboardService from "../../../services/dashboard.service";
import { AuthRequest } from "../../../types/type";

export const getAll = async (req: AuthRequest, res: express.Response) => {
  const currentUser = req.user;
  if (currentUser?.features?.portfolio === false && req.query.portfolio === "1")
    return res.status(403).json({ info: "Portfolio analytics are disabled for this plan." });
  const response = await DashboardService.getAll(currentUser, req.query.portfolio === "1");
  return res.status(response.status).json({ info: response.message });
};
