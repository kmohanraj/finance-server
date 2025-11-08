import express from "express";
import * as CollectionService from "../../../services/collection.service";

export const create = async (req: express.Request, res: express.Response) => {
  const create = await CollectionService.create(
    req.body,
    Number(req.params.userId)
  );
  return res.status(create.status).json({ info: create.message });
};

export const update = async (req: express.Request, res: express.Response) => {
  const { data } = req.body;
  const update = await CollectionService.update(
    data,
    Number(req.params.collectionId),
    Number(req.params.userId)
  );
  return res.status(update.status).json({ info: update.message });
};

export const getAll = async (req: express.Request, res: express.Response) => {
  const getAll = await CollectionService.getAllByCustomer(
    Number(req.params.userId),
    Number(req.params.customerId)
  );
  return res.status(getAll.status).json({ info: getAll.message });
};
