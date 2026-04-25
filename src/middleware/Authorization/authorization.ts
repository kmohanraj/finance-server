import express from "express";
import CONSTANTS from "../../config/constants";
import { AuthRequest } from "../../types/type";

class Authorization {
  hasRole(...allowedRoles: number[]) {
    return (
      req: AuthRequest,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.user) return res.sendStatus(CONSTANTS.STATUS_CODE.STATUS_401);
      if (!allowedRoles.includes(req.user.role_id)) {
        return res.sendStatus(CONSTANTS.STATUS_CODE.STATUS_403);
      }
      return next();
    };
  }
}

export default new Authorization();
