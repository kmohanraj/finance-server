import express from "express";
import * as GroupCollectionService from "../../../services/group_collection.service";
import { AuthRequest } from "../../../types/type";

export const create = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const groupId = Number(req.params.groupId);
  const memberId = Number(req.params.memberId);
  const currentUser = req.user;
  const create = await GroupCollectionService.create(
    data,
    groupId,
    memberId,
    currentUser
  );
  return res.status(create.status).json({ info: create.message });
};

export const update = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const groupId = Number(req.params.groupId);
  const memberId = Number(req.params.memberId);
  const collectionId = Number(req.params.collectionId);
  const update = await GroupCollectionService.update(
    data,
    groupId,
    memberId,
    collectionId,
    currentUser
  );
  return res.status(update.status).json({ info: update.message });
};

export const getAll = async (req: AuthRequest, res: express.Response) => {
  const getAll = await GroupCollectionService.getAllByCustomer(
    Number(req.params.groupId),
    Number(req.params.memberId),
    req.user
  );
  return res.status(getAll.status).json({ info: getAll.message });
};

export const deleteCollection = async (
  req: AuthRequest,
  res: express.Response
) => {
  const currentUser = req.user;
  const groupId = Number(req.params.groupId);
  const memberId = Number(req.params.memberId);
  const collectionId = Number(req.params.collectionId);
  const deleteCollection = await GroupCollectionService.deleteCollection(
    groupId,
    memberId,
    collectionId,
    currentUser
  );
  return res.status(deleteCollection.status).json({
    info: deleteCollection.message
  });
};
