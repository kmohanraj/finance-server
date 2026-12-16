import express from "express";
import * as GroupMemberService from "../../../services/group_member.service";
import { AuthRequest } from "../../../types/type";

export const getById = async (req: AuthRequest, res: express.Response) => {
  const { groupId } = req.params;
  const getAll = await GroupMemberService.findByValue(Number(groupId), req.user);
  return res.status(Number(getAll?.status)).json({ info: getAll?.message });
};
