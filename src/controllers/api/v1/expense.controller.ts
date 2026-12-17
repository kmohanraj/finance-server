import { listFilter, listOffset } from "../../../utils/list-page";
import express from "express";
import * as ExpenseService from "../../../services/expense.service";
import { AuthRequest } from "../../../types/type";

export const create = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const response = await ExpenseService.create(data, currentUser);
  return res.status(response.status).json({ info: response.message });
};

export const update = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const response = await ExpenseService.update(
    data,
    Number(req.params.expenseId),
    currentUser
  );
  return res.status(response.status).json({ info: response.message });
};

export const getAll = async (req: AuthRequest, res: express.Response) => {
  if (req.query.offset !== undefined) {
    const offset = listOffset(req.query.offset);
    if (offset === undefined) return res.status(400).json({ info: "Invalid list offset." });
    const result = await ExpenseService.getPage(req.user, {
      offset,
      search: listFilter(req.query.search),
      status: listFilter(req.query.status),
      type: listFilter(req.query.type),
      searchTypes: listFilter(req.query.searchTypes).split(",").map(Number).filter((id) => id >= 1 && id <= 4),
    });
    return res.status(result.status).json({ info: result.message });
  }
  const currentUser = req.user;
  const response = await ExpenseService.getAll(currentUser);
  return res.status(response.status).json({ info: response.message });
};

export const remove = async (req: AuthRequest, res: express.Response) => {
  const currentUser = req.user;
  const response = await ExpenseService.hardRemove(
    Number(req.params.expenseId),
    currentUser
  );
  return res.status(response.status).json({ info: response.message });
};

export const review = async (req: AuthRequest, res: express.Response) => {
  const { decision, reason, expectedVersion } = req.body ?? {};
  const response = await ExpenseService.review(
    Number(req.params.expenseId), decision, reason, expectedVersion, req.user,
  );
  return res.status(response.status).json({ info: response.message });
};
