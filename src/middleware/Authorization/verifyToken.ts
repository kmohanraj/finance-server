import express from "express";
import jwt from "jsonwebtoken";
import { AuthRequest } from "../../types/type";
import CONSTANTS from "../../config/constants";
import envVars from "../../utils/env-vars";
import { PrismaDBClient } from "../../app";

export default async (
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction
): Promise<void> => {
  let token = "";
  try {
    const authHeader = req.headers.authorization;

    // 1. Validate Authorization header
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res
        .status(CONSTANTS.STATUS_CODE.STATUS_401)
        .json({ info: CONSTANTS.AUTHORIZATION_RESPONSES.TOKEN_NOT_FOUND });
      return;
    }

    // 2. Extract token
    // const token = authHeader.split(" ")[1];

    // 3. Verify token (NON-BLOCKING)
    // 2. Extract token
    token = authHeader.split(" ")[1];

    // 3. Verify token (NON-BLOCKING)
    const payload = jwt.verify(
      token,
      envVars.token.jwtSecret
    ) as jwt.JwtPayload;

    // 4. Attach user info to request
    req.user = {
      user_id: payload.user_id,
      email: payload.email,
      org_id: payload.org_id,
      role_id: payload.role_id,
      ...(payload.isFirstLogin && { isFirstLogin: payload?.isFirstLogin }),
      ...(payload.branch_id && { branch_id: payload.branch_id })
    };

    // 5. Continue request
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError && token) {
      try {
        const decode = jwt.decode(token) as jwt.JwtPayload;

        if (decode.user_id) {
          await PrismaDBClient.users.update({
            where: { id: decode.user_id },
            data: { access_token: null }
          });
        }
      } catch (updateErr) {
        console.error("Error updating user login status:", updateErr);
      }
    }
    if (err instanceof jwt.JsonWebTokenError) {
      res
        .status(CONSTANTS.STATUS_CODE.STATUS_401)
        .json({ info: CONSTANTS.AUTHORIZATION_RESPONSES.TOKEN_NOT_FOUND });
      return;
    }

    res
      .status(CONSTANTS.STATUS_CODE.STATUS_500)
      .json({ info: "Authentication failed." });
  }
};
