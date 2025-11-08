import express from "express";
import * as OrganizationService from "../../../services/organization.service";

export const create = async (req: express.Request, res: express.Response) => {
  const data = req.body;
  delete data.allowedRole;
  const OrgData = await OrganizationService.create(
    data,
    Number(req.params.userId)
  );
  return res.status(OrgData.status).json({ info: OrgData.message });
};

export const update = async (req: express.Request, res: express.Response) => {
  const { data } = req.body;
  delete data.allowedRole;
  delete data.created_by;
  const updateOrg = await OrganizationService.update(
    data,
    Number(req.params.orgId),
    Number(req.params.userId)
  );
  return res.status(updateOrg.status).json({ info: updateOrg.message });
};

export const remove = async (req: express.Request, res: express.Response) => {
  const { orgId, userId } = req.params;
  const remove = await OrganizationService.remove(
    Number(orgId),
    Number(userId)
  );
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
  const { userId: currentUserId } = req.params;
  const getAllOrg = await OrganizationService.getAll(Number(currentUserId));
  return res.status(getAllOrg.status).json({ info: getAllOrg.message });
};
