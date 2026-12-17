import { Request } from "express";

export type IStatus = {
  status: number;
  message?: unknown;
  accessToken?: string;
};

export interface AuthRequest extends Request {
  sessionToken?: string;
  sessionExpiresAt?: number;
  user?: {
    user_id: number;
    name?: string;
    subscriptionReadOnly?: boolean;
    org_name?: string | null;
    logo?: string;
    features?: import("../services/plan-features").Features;
    planTier?: string | null;
    email: string;
    org_id: number;
    role_id: number;
    branch_id?: number;
    isFirstLogin?: boolean;
  };
}
