import { Request } from "express";

export type IStatus = {
  status: number;
  message?: unknown;
  accessToken?: string;
};

export type IResetPasswordOnFirstLogin = {
  new_password: string;
  password: string;
};

export interface AuthRequest extends Request {
  user?: {
    user_id: number;
    email: string;
    org_id: number;
    role_id: number;
    branch_id?: number;
    isFirstLogin?: boolean;
  };
}
