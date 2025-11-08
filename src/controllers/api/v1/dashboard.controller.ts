import express from "express";
import * as DashboardService from "../../../services/dashboard.service";

export const getAll = async (req: express.Request, res: express.Response) => {
  const { userId } = req.params;
  const response = await DashboardService.getAll(Number(userId));
  return res.status(response.status).json({ info: response.message });
};
