import { handleEditRequests, listPendingEditRequests } from "../../../services/loan-edit-requests";
import express from "express";
import * as LoanService from "../../../services/loan.service";
import { AuthRequest } from "../../../types/type";

export const create = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const create = await LoanService.create(
    data,
    Number(req.params.customerId),
    currentUser
  );
  return res.status(create.status).json({ info: create.message });
};

export const update = async (req: AuthRequest, res: express.Response) => {
  const { data } = req.body;
  const currentUser = req.user;
  const update = await LoanService.update(
    data,
    Number(req.params.loanId),
    Number(req.params.customerId),
    currentUser
  );
  return res.status(Number(update?.status)).json({ info: update?.message });
};

export const listForReport = async (req: AuthRequest, res: express.Response) => {
  const loans = await LoanService.listForReport(req.user, req.query.includeCollections !== "0");
  return res.status(loans.status).json({ info: loans.message });
};

export const getAll = async (req: AuthRequest, res: express.Response) => {
  const customerId = req.params.customerId;
  const loans = await LoanService.findByValue(Number(customerId), req.user);
  return res.status(Number(loans?.status)).json({ info: loans?.message });
};

export const findByValue = async (
  req: AuthRequest,
  res: express.Response
) => {
  const loan = await LoanService.getByLoanId(Number(req.params.loanId), Number(req.params.customerId), req.user);
  return res.status(Number(loan?.status)).json({ info: loan?.message });
};

export const updateStatus = async (
  req: AuthRequest,
  res: express.Response
) => {
  const updateStatus = await LoanService.updateStatus(
    Number(req.params.loanId),
    Number(req.params.customerId),
    req.body.status,
    req.user, req.body.reason
  );
  return res.status(updateStatus.status).json({ info: updateStatus.message });
};

export const listEditRequests = async (req: AuthRequest, res: express.Response) => {
  const result = await handleEditRequests(req.user, Number(req.params.loanId), { kind: "list" });
  return res.status(result.status).json({ info: result.message });
};

export const requestEdit = async (req: AuthRequest, res: express.Response) => {
  const result = await handleEditRequests(req.user, Number(req.params.loanId), {
    kind: "request", collectionId: Number(req.body?.collectionId ?? 0),
  });
  return res.status(result.status).json({ info: result.message });
};

export const decideEditRequest = async (req: AuthRequest, res: express.Response) => {
  const result = await handleEditRequests(req.user, Number(req.params.loanId), {
    kind: "decide", requestId: Number(req.params.requestId), decision: req.body?.decision,
  });
  return res.status(result.status).json({ info: result.message });
};


export const listPendingRequests = async (req: AuthRequest, res: express.Response) => {
  const result = await listPendingEditRequests(req.user);
  return res.status(result.status).json({ info: result.message });
};
