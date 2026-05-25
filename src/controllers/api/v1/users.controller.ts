import express from "express";
import * as UserService from "../../../services/users.service";
import { AuthRequest } from "../../../types/type";

class UsersController {
  async login(
    req: express.Request,
    res: express.Response
  ): Promise<express.Response> {
    const { email, password } = req.body;
    const loginData = await UserService.login(email, password);
    if (loginData.accessToken) {
      res.setHeader("authorization", loginData.accessToken as string);
    }
    return res.status(loginData.status).json({ info: loginData.message });
  }

  async logout(req: AuthRequest, res: express.Response) {
    const currentUser = req.user;
    const logoutData = await UserService.logout(currentUser);
    return res.status(logoutData.status).json({ info: logoutData.message });
  }

  async resetPasswordAtFirst(req: AuthRequest, res: express.Response) {
    const currentUser = req.user;
    const data = req.body;
    const resetPasswordStatus = await UserService.resetPasswordFirstLogin(
      currentUser,
      data
    );
    return res
      .status(resetPasswordStatus.status)
      .json({ info: resetPasswordStatus.message });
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

  async update(req: express.Request, res: express.Response) {
    const { data } = req.body;
    delete data.allowedRole;
    const response = await UserService.update(
      data,
      Number(req.params.id),
      Number(req.params.userId)
    );
    return res.status(response.status).json({ info: response.message });
  }

  async remove(req: express.Request, res: express.Response) {
    const { id } = req.body;
    const removeData = await UserService.remove(id, Number(req.params.userId));
    return res.status(removeData.status).json({ info: removeData.message });
  }

  async getAll(req: AuthRequest, res: express.Response) {
    const currentUser = req.user;
    const users = await UserService.getAll(currentUser);
    return res.status(users.status).json({ info: users.message });
  }
}

export default new UsersController();
