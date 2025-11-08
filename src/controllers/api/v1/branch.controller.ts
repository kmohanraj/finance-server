import express from "express";
import * as BranchService from "../../../services/branch.service";

export const create = async (req: express.Request, res: express.Response) => {
  const data = req.body;
  const create = await BranchService.create(data, Number(req.params.userId));
  return res.status(create.status).json({ info: create.message });
};

export const update = async (req: express.Request, res: express.Response) => {
  const { data } = req.body;
  const update = await BranchService.update(
    data,
    Number(req.params.branchId),
    Number(req.params.userId)
  );
  return res.status(update.status).json({ info: update.message });
};

export const remove = async (req: express.Request, res: express.Response) => {
  const remove = await BranchService.remove(
    Number(req.params.userId),
    Number(req.params.branchId)
  );
  return res.status(remove?.status).json({ info: remove?.message });
};

export const getAll = async (req: express.Request, res: express.Response) => {
  const branches = await BranchService.getAll(Number(req.params.userId));
  return res.status(branches.status).json({ info: branches.message });
};
