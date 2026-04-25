import express from "express";
import * as OrganizationService from "../../../services/organization.service";
import { AuthRequest } from "../../../types/type";

export const create = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const OrgData = await OrganizationService.create(data, currentUser);
  return res.status(OrgData.status).json({ info: OrgData.message });
};

export const update = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const updateOrg = await OrganizationService.update(
    data,
    Number(req.params.orgId),
    currentUser
  );
  return res.status(updateOrg.status).json({ info: updateOrg.message });
};

export const remove = async (req: AuthRequest, res: express.Response) => {
  const { orgId } = req.params;
  const currentUser = req.user;
  const remove = await OrganizationService.remove(Number(orgId), currentUser);
  return res.status(remove.status).json({ info: remove.message });
};

export const hardDelete = async (
  req: express.Request,
  res: express.Response
) => {
  const { orgId, userId } = req.params;
  const remove = await OrganizationService.hardRemove(
    Number(orgId),
    Number(userId)
  );
  return res.status(remove.status).json({ info: remove.message });
};

export const status = async (req: express.Request, res: express.Response) => {
  const { id, status } = req.body;
  const response = await OrganizationService.orgStatus(
    id,
    status,
    Number(req.params.userId)
  );
  return res.status(response.status).json({ info: response.message });
};

export const getAll = async (req: express.Request, res: express.Response) => {
  const getAllOrg = await OrganizationService.getAll();
  return res.status(getAllOrg.status).json({ info: getAllOrg.message });
};
