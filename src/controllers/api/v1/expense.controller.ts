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
