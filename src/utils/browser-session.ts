import { createHash, randomBytes } from "crypto";
import type { Request, Response } from "express";

const secure = !["dev", "test"].includes(process.env.NODE_ENV ?? "");
export const sessionCookieName = secure ? "__Host-finserv_session" : "finserv_session";
const cookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "strict" as const,
  path: "/",
};

export function sessionExpiry(duration: string) {
  const parts = /^(\d+)\s*(ms|s|m|h|d|w)?$/i.exec(duration.trim());
  if (!parts) throw new Error("Invalid session lifetime");
  const units: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
  const milliseconds = Number(parts[1]) * units[parts[2]?.toLowerCase() ?? "ms"];
  if (!Number.isSafeInteger(milliseconds) || milliseconds <= 0) throw new Error("Invalid session lifetime");
  return Date.now() + milliseconds;
}

export const hashSession = (session: string) =>
  createHash("sha256").update(session).digest("hex");

export const createBrowserSession = (userId: number, expiresAt: number) =>
  `${userId}.${expiresAt}.${randomBytes(32).toString("base64url")}`;

export function readBrowserSession(value: unknown) {
  if (typeof value !== "string") return;
  const match = /^(\d{1,10})\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!match || Number(match[2]) <= Date.now()) return;
  return { userId: Number(match[1]), expiresAt: Number(match[2]), hash: hashSession(value) };
}

export const setSessionCookie = (res: Response, session: string, expiresAt: number) =>
  res.cookie(sessionCookieName, session, { ...cookieOptions, expires: new Date(expiresAt) });

export const clearSessionCookie = (res: Response) => res.clearCookie(sessionCookieName, cookieOptions);

export const isNativeSessionRequest = (req: Request) =>
  !req.get("Origin") && !req.get("Sec-Fetch-Site") && req.get("X-Finserv-Client") === "native";
