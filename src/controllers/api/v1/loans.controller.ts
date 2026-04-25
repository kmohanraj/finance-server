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
    currentUser
  );
  return res.status(Number(update?.status)).json({ info: update?.message });
};

export const getAll = async (req: express.Request, res: express.Response) => {
  const customerId = req.params.customerId;
  const loans = await LoanService.findByValue(Number(customerId));
  return res.status(Number(loans?.status)).json({ info: loans?.message });
};

export const findByValue = async (
  req: express.Request,
  res: express.Response
) => {
  const loan = await LoanService.getByLoanId(Number(req.params.loanId));
  return res.status(Number(loan?.status)).json({ info: loan?.message });
};

export const updateStatus = async (
  req: express.Request,
  res: express.Response
) => {
  const updateStatus = await LoanService.updateStatus(
    Number(req.params.loanId),
    Number(req.params.customerId),
    req.body.status
  );
  return res.status(updateStatus.status).json({ info: updateStatus.message });
};

export const remove = async (req: express.Request, res: express.Response) => {
  // const remove = await LoanService.remove(Number(req.params.loanId));
  return res.status(200).json({ info: "Loan removed successfully" });
};

export const hardDelete = async (
  req: express.Request,
  res: express.Response
) => {
  // const remove = await LoanService.hardRemove(Number(req.params.loanId));
  return res.status(200).json({ info: "Loan hard deleted successfully" });
};
