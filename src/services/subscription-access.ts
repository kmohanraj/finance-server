import { getTimeZone } from "../utils/util";
import CONSTANTS from "../config/constants";

export function subscriptionReadOnly(role: number, org?: { status: string; plan_end: Date | null } | null, now = getTimeZone(), graceDays = 0) {
  if (role === CONSTANTS.ROLE_ID.SUPER_ID || !org) return false;
  // The entire expiry date is paid for, including the last second in India.
  return org.status === "EXPIRED" || (!!org.plan_end && org.plan_end < now.clone().subtract(graceDays, "days").startOf("day").toDate());
}

const accountActions = new Set([
  "/auth/logout", "/auth/mobile/unlock", "/user/reset-password-first-login", "/user/change-password"
]);

export function allowedWhileExpired(method: string, path: string) {
  return ["GET", "HEAD", "OPTIONS"].includes(method) ||
    (method === "POST" && accountActions.has(path.toLowerCase().replace(/\/$/, "")));
}
