import { clearSessionCookie, isNativeSessionRequest, setSessionCookie } from "../../../utils/browser-session";
import express from "express";
import * as UserService from "../../../services/users.service";
import { AuthRequest } from "../../../types/type";

class UsersController {
  async login(
    req: express.Request,
    res: express.Response
  ): Promise<express.Response> {
    res.set("Cache-Control", "no-store");
    const { email, password } = req.body;
    if (isNativeSessionRequest(req)) return res.status(403).json({ info: "Use mobile sign-in." });
    const loginData = await UserService.login(email, password);
    if (loginData.sessionId && loginData.expiresAt) {
      setSessionCookie(res, loginData.sessionId, loginData.expiresAt);
    }
    return res.status(loginData.status).json({ info: loginData.message, expiresAt: loginData.expiresAt });
  }

  async mobileLogin(req: express.Request, res: express.Response) {
    if (!isNativeSessionRequest(req)) return res.status(403).json({ info: "Native sign-in required." });
    const { email, password } = req.body;
    res.set("Cache-Control", "no-store");
    const result = await UserService.login(email, password, true);
    return res.status(result.status).json({ info: result.message, expiresAt: result.expiresAt, token: result.sessionId });
  }

  async unlock(req: AuthRequest, res: express.Response) {
    if (!req.user || !isNativeSessionRequest(req)) return res.sendStatus(403);
    res.set("Cache-Control", "no-store");
    await UserService.recordAuth(req.user, "Mobile session unlocked", "Device-reported unlock, session validated");
    return res.json({ info: req.user, expiresAt: req.sessionExpiresAt });
  }

  session(req: AuthRequest, res: express.Response) {
    return res.json({ info: req.user, expiresAt: req.sessionExpiresAt });
  }

  async logout(req: AuthRequest, res: express.Response) {
    const currentUser = req.user;
    const logoutData = await UserService.logout(currentUser, req.sessionToken);
    if (logoutData.status === 200) clearSessionCookie(res);
    return res.status(logoutData.status).json({ info: logoutData.message });
  }

  async resetPasswordAtFirst(req: AuthRequest, res: express.Response) {
    const currentUser = req.user;
    const data = req.body;
    const resetPasswordStatus = await UserService.resetPasswordFirstLogin(
      currentUser,
      req.sessionToken,
      data ?? {}
    );
    if (resetPasswordStatus.status === 200) clearSessionCookie(res);
    return res
      .status(resetPasswordStatus.status)
      .json({ info: resetPasswordStatus.message });
  }

  async resetOrganizationAdminPassword(req: AuthRequest, res: express.Response) {
    const result = await UserService.resetOrganizationAdminPassword(Number(req.params.id), req.user);
    return res.set("Cache-Control", "no-store").status(result.status).json({ info: result.message });
  }

  async changePassword(req: AuthRequest, res: express.Response) {
    const result = await UserService.changePassword(req.user, req.sessionToken, req.body ?? {});
    if (result.status === 200) clearSessionCookie(res);
    return res.status(result.status).json({ info: result.message });
  }

  async getOwnProfile(req: AuthRequest, res: express.Response) {
    const result = await UserService.getOwnProfile(req.user);
    return res.set("Cache-Control", "no-store").status(result.status).json({ info: result.message });
  }

  async updateOwnProfile(req: AuthRequest, res: express.Response) {
    const result = await UserService.updateOwnProfile(req.user, req.body?.data ?? {});
    return res.status(result.status).json({ info: result.message });
  }

  async register(
    req: AuthRequest,
    res: express.Response
  ): Promise<express.Response> {
    const currentUser = req.user;
    const registerResult = await UserService.register(req.body, currentUser);
    return res
      .status(registerResult.status)
      .json({ info: registerResult.message });
  }

  async update(req: AuthRequest, res: express.Response) {
    const response = await UserService.update(req.body.data, Number(req.params.id), req.user);
    return res.status(response.status).json({ info: response.message });
  }

  async remove(req: AuthRequest, res: express.Response) {
    const removeData = await UserService.remove(Number(req.params.id ?? req.body?.id), req.user);
    return res.status(removeData.status).json({ info: removeData.message });
  }

  async getAll(req: AuthRequest, res: express.Response) {
    const currentUser = req.user;
    const users = await UserService.getAll(currentUser);
    return res.status(users.status).json({ info: users.message });
  }
}

export default new UsersController();
