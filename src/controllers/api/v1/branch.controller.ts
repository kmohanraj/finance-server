import express from "express";
import * as BranchService from "../../../services/branch.service";
import { AuthRequest } from "../../../types/type";

export const create = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const create = await BranchService.create(data, currentUser);
  return res.status(create.status).json({ info: create.message });
};

export const update = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const update = await BranchService.update(
    data,
    Number(req.params.branchId),
    currentUser
  );
  return res.status(update.status).json({ info: update.message });
};

export const remove = async (req: AuthRequest, res: express.Response) => {
  const remove = await BranchService.remove(Number(req.params.branchId), req.user);
  return res.status(remove?.status).json({ info: remove?.message });
};

export const getAll = async (req: AuthRequest, res: express.Response) => {
  const user = req.user;
  const branches = await BranchService.getAll(user, req.params.branchId === undefined ? undefined : Number(req.params.branchId));
  return res.status(branches.status).json({ info: branches.message });
};
