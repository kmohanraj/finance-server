import { listFilter, listOffset } from "../../../utils/list-page";
import express from "express";
import * as CustomerService from "../../../services/customers.service";
import { AuthRequest } from "../../../types/type";

export const create = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const create = await CustomerService.create(data, currentUser);
  return res.status(create.status).json({ info: create.message });
};

export const update = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const { customerId } = req.params;
  const currentUser = req.user;
  const update = await CustomerService.update(
    data,
    currentUser,
    Number(customerId)
  );
  return res.status(update.status).json({ info: update.message });
};

export const findByValue = async (req: AuthRequest, res: express.Response) => {
  const { customerId } = req.params;
  const currentUser = req.user;
  const customer = await CustomerService.findByValue(
    Number(customerId),
    currentUser
  );
  return res.status(Number(customer?.status)).json({ info: customer?.message });
};

export const remove = async (req: AuthRequest, res: express.Response) => {
  const remove = await CustomerService.remove(Number(req.params.customerId), req.user, req.body?.reason);
  return res.status(remove?.status).json({ info: remove?.message });
};

export const search = async (req: AuthRequest, res: express.Response) => {
  const result = await CustomerService.search(req.user, listFilter(req.query.search));
  return res.status(result.status).json({ info: result.message });
};

export const getAll = async (req: AuthRequest, res: express.Response) => {
  if (req.query.offset !== undefined) {
    const offset = listOffset(req.query.offset);
    if (offset === undefined) return res.status(400).json({ info: "Invalid list offset." });
    const result = await CustomerService.getPage(req.user, {
      offset,
      search: listFilter(req.query.search),
      status: listFilter(req.query.status),
      type: listFilter(req.query.type),
    });
    return res.status(result.status).json({ info: result.message });
  }
  const currentUser = req.user;
  const getAll = await CustomerService.getAll(currentUser);
  return res.status(getAll.status).json({ info: getAll.message });
};
