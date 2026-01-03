import express from "express";
import * as CustomerService from "../../../services/customers.service";

export const create = async (req: express.Request, res: express.Response) => {
  const data = req.body;
  const create = await CustomerService.create(data, Number(req.params.userId));
  return res.status(create.status).json({ info: create.message });
};

export const update = async (req: express.Request, res: express.Response) => {
  const { data } = req.body;
  const { userId, customerId } = req.params;
  const update = await CustomerService.update(
    Number(userId),
    Number(customerId),
    data
  );
  return res.status(update.status).json({ info: update.message });
};

export const findByValue = async (req: express.Request, res: express.Response) => {
  const { userId, customerId } = req.params;
  const customer = await CustomerService.findByValue(Number(userId), Number(customerId))
  return res.status(Number(customer?.status)).json({ info: customer?.message })
}

export const remove = async (req: express.Request, res: express.Response) => {
  const remove = await CustomerService.remove(Number(req.params.customerId));
  return res.status(remove?.status).json({ info: remove?.message });
};

export const getAll = async (req: express.Request, res: express.Response) => {
  const getAll = await CustomerService.getAll(Number(req.params.userId));
  return res.status(getAll.status).json({ info: getAll.message });
};
