import express from "express";
import * as GroupService from "../../../services/groups.service";
import { AuthRequest } from "../../../types/type";

export const create = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const create = await GroupService.create(data, currentUser);
  return res.status(create.status).json({ info: create.message });
};

export const getAll = async (req: AuthRequest, res: express.Response) => {
  const currentUser = req.user;
  const getAll = await GroupService.getAll(currentUser);
  return res.status(getAll.status).json({ info: getAll.message });
};
