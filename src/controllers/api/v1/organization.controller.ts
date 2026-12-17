import { renew } from "../../../services/renewal";
import { protectLoanHistory } from "../../../services/loan-protection";
import express from "express";
import * as OrganizationService from "../../../services/organization.service";
import * as PaymentService from "../../../services/organization-payment.service";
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

export const getAll = async (req: AuthRequest, res: express.Response) => {
  const getAllOrg = await OrganizationService.getAll(req.user, req.params.orgId === undefined ? undefined : Number(req.params.orgId));
  return res.status(getAllOrg.status).json({ info: getAllOrg.message });
};


export const listPayments = async (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
  try {
    const result = await PaymentService.list(Number(req.params.orgId));
    return res.status(result.status).json({ info: result.info });
  } catch (error) {
    return next(error);
  }
};

export const renewSubscription = async (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
  try {
    if (!req.user) return res.sendStatus(401);
    const email = req.user.email;
    const result = await protectLoanHistory(tx => renew(tx, Number(req.params.orgId), req.body?.data ?? {}, email));
    return res.status(result.status).json({ info: result.message });
  } catch (error) {
    return next(error);
  }
};

export const ledger = async (_req: AuthRequest, res: express.Response, next: express.NextFunction) => {
  try {
    return res.json({ info: await PaymentService.ledger() });
  } catch (error) { return next(error); }
};

export const refund = async (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
  try {
    if (!req.user) return res.sendStatus(401);
    const result = await PaymentService.refund(Number(req.params.id), req.body?.data ?? {}, req.user.email);
    return res.status(result.status).json({ info: result.info });
  } catch (error) { return next(error); }
};
