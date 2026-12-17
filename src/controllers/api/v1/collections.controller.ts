import express from "express";
import * as CollectionService from "../../../services/collection.service";
import { AuthRequest } from "../../../types/type";

export const create = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const loanId = Number(req.params.loanId);
  const currentUser = req.user;
  const create = await CollectionService.create(data, loanId, currentUser);
  return res.status(create.status).json({ info: create.message });
};

export const update = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const update = await CollectionService.update(
    data,
    Number(req.params.loanId),
    Number(req.params.collectionId),
    currentUser
  );
  return res.status(update.status).json({ info: update.message });
};

export const getAll = async (req: AuthRequest, res: express.Response) => {
  const getAll = await CollectionService.getAllByCustomer(
    Number(req.params.customerId),
    Number(req.params.loanId),
    req.user,
    req.params.collectionId === undefined ? undefined : Number(req.params.collectionId)
  );
  return res.status(getAll.status).json({ info: getAll.message });
};

export const deleteCollection = async (
  req: AuthRequest,
  res: express.Response
) => {
  const currentUser = req.user;
  const deleteCollection = await CollectionService.deleteCollection(
    Number(req.params.loanId),
    Number(req.params.collectionId),
    currentUser, req.body?.reason
  );
  return res.status(deleteCollection.status).json({
    info: deleteCollection.message
  });
};
