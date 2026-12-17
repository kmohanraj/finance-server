import { currentSettings } from "../../services/application-settings";
import { allowedWhileExpired, subscriptionReadOnly } from "../../services/subscription-access";
import { activateDue, refreshTerms } from "../../services/renewal";
import { assignedFeatures, entitlementSelect } from "../../services/plan-features";
import express from "express";
import { isNativeSessionRequest, readBrowserSession, sessionCookieName } from "../../utils/browser-session";
import { AuthRequest } from "../../types/type";
import CONSTANTS from "../../config/constants";
import { PrismaDBClient } from "../../app";

const authenticate = (allowPasswordSetup: boolean) => async (
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction
): Promise<void> => {
  const credential = isNativeSessionRequest(req)
    ? req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1]
    : req.cookies?.[sessionCookieName];
  const session = readBrowserSession(credential);
  const unauthorized = () => {
    res.status(401).json({ info: CONSTANTS.AUTHORIZATION_RESPONSES.TOKEN_NOT_FOUND });
  };
  if (!session) {
    unauthorized();
    return;
  }

  try {
    const user = await PrismaDBClient.users.findFirst({
      where: {
        id: session.userId,
        access_token: session.hash,
        is_active: true,
        deleted_at: null,
        OR: [{ org_id: null }, { organizations: { is: { deleted_at: null } } }]
      },
      select: {
        id: true,
        name: true,
        organizations: { select: { name: true, logo: true, ...entitlementSelect } },
        branches: { select: { org_id: true } },
        email: true,
        role_id: true,
        org_id: true,
        branch_id: true,
        isFirstLogin: true,
        temporary_password_expires_at: true
      }
    });

    if (!user || (user.isFirstLogin && user.temporary_password_expires_at &&
      user.temporary_password_expires_at.getTime() <= Date.now())) {
      unauthorized();
      return;
    }

    const { SUPER_ID, ADMIN_ID, MANAGER_ID, EMPLOYEE_ID } = CONSTANTS.ROLE_ID;
    if (user.role_id === SUPER_ID && isNativeSessionRequest(req)) {
      res.status(401).json({ info: "Super Admin accounts must sign in on the web." });
      return;
    }
    if (user.role_id !== SUPER_ID && (
      ![ADMIN_ID, MANAGER_ID, EMPLOYEE_ID].includes(user.role_id) ||
      !user.org_id || !user.organizations ||
      (user.role_id !== ADMIN_ID && !user.branch_id) ||
      (user.branch_id != null && user.branches?.org_id !== user.org_id)
    )) {
      res.status(403).json({ info: "A valid organization and branch assignment is required." });
      return;
    }

    if (user.isFirstLogin && !allowPasswordSetup) {
      res.status(403).json({
        code: "PASSWORD_CHANGE_REQUIRED",
        info: "Set your new password before continuing."
      });
      return;
    }

    if (user.org_id && user.organizations?.renewal) {
      user.organizations = await refreshTerms(PrismaDBClient, user.org_id, user.organizations.renewal.starts_on) ?? user.organizations;
    }
    if (user.role_id === SUPER_ID && /^\/(dashboard|organizations)(?:\/|$)/i.test(req.path)) {
      await activateDue(PrismaDBClient);
    }
    const policy = (await currentSettings(PrismaDBClient)).values;
    if (policy.maintenance && user.role_id !== SUPER_ID && !/^\/auth\/(logout|session)\/?$/i.test(req.path)) {
      res.status(503).json({code:"MAINTENANCE",info:policy.maintenanceMessage});
      return;
    }
    const readOnly = subscriptionReadOnly(user.role_id, user.organizations, undefined, policy.graceDays);
    res.setHeader("X-Subscription-Read-Only", String(readOnly));
    if (readOnly && !allowedWhileExpired(req.method, req.path)) {
      res.status(403).json({
        code: "SUBSCRIPTION_EXPIRED",
        info: "Subscription expired. You can view records only. Renew to make changes."
      });
      return;
    }
    req.sessionToken = session.hash;
    req.sessionExpiresAt = Math.min(session.expiresAt, user.isFirstLogin ? user.temporary_password_expires_at?.getTime() ?? Infinity : Infinity);
    req.user = {
      user_id: user.id,
      email: user.email,
      name: user.name,
      features: assignedFeatures(user.organizations),
      planTier: user.organizations?.subscription_plans?.tier ?? null,
      subscriptionReadOnly: readOnly,
      org_name: user.organizations?.name ?? null,
      logo: user.organizations?.logo ?? "",
      org_id: user.org_id ?? 0,
      role_id: user.role_id,
      branch_id: user.branch_id ?? undefined,
      isFirstLogin: user.isFirstLogin
    };
    const flags = req.user.features!;
    const path = req.path.toLowerCase();
    if ((!flags.expenses && /^\/expenses(?:\/|$)/.test(path)) ||
        (!flags.reports && path.startsWith("/reports/"))) {
      res.status(403).json({ info: "This feature is disabled for your plan." });
      return;
    }
    next();
  } catch {
    res.status(500).json({ info: "Authentication failed." });
  }
};

export const verifyPasswordSetupToken = authenticate(true);
export default authenticate(false);
