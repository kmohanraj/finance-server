import express from "express";
import * as DashboardService from "../../../services/dashboard.service";
import { AuthRequest } from "../../../types/type";

export const getAll = async (req: AuthRequest, res: express.Response) => {
  const currentUser = req.user;
  const response = await DashboardService.getAll(currentUser);
  return res.status(response.status).json({ info: response.message });
};
