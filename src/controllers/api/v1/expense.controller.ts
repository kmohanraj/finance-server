import express from "express";
import * as ExpenseService from "../../../services/expense.service";

export const create = async (req: express.Request, res: express.Response) => {
  const data = req.body
  const response = await ExpenseService.create(data, Number(req.params.userId))
  return res.status(response.status).json({info: response.message})
}

export const update = async (req: express.Request, res: express.Response) => {
  const { data } = req.body;
  const response = await ExpenseService.update(data, Number(req.params.expenseId), Number(req.params.userId))
  return res.status(response.status).json({info: response.message})
}

export const getAll = async (req: express.Request, res: express.Response) => {
  const response = await ExpenseService.getAll(Number(req.params.userId))
  return res.status(response.status).json({info: response.message})
}
