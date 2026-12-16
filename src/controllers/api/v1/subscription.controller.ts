import express from "express";
import * as SubscriptionService from "../../../services/subscription.service";
import { AuthRequest } from "../../../types/type";

const getPayload = (body: AuthRequest["body"]) => body?.data ?? body;

export const create = async (req: AuthRequest, res: express.Response) => {
  const response = await SubscriptionService.create(getPayload(req.body));
  return res.status(response.status).json({ info: response.message });
};

export const update = async (req: AuthRequest, res: express.Response) => {
  const response = await SubscriptionService.update(
    getPayload(req.body),
    Number(req.params.id)
  );
  return res.status(response.status).json({ info: response.message });
};

export const getAll = async (_req: AuthRequest, res: express.Response) => {
  const response = await SubscriptionService.getAll();
  return res.status(response.status).json({ info: response.message });
};

export const getById = async (req: AuthRequest, res: express.Response) => {
  const response = await SubscriptionService.getById(Number(req.params.id));
  return res.status(response.status).json({ info: response.message });
};

export const remove = async (req: AuthRequest, res: express.Response) => {
  const response = await SubscriptionService.remove(Number(req.params.id));
  return res.status(response.status).json({ info: response.message });
};
