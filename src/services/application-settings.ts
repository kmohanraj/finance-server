import type { Prisma } from "@prisma/client";

export const defaults = {
  appName: "Finserv",
  supportEmail: "",
  supportPhone: "",
  language: "en",
  logo: "",
  reminderDays: 14,
  dashboardDays: 7,
  urgentDays: 3,
  graceDays: 0,
  earlyRenewal: true,
  announcements: true,
  globalLimit: 10,
  teamLimit: 5,
  retentionDays: 7,
  cleanup: true,
  passwordLength: 8,
  loginAttempts: 5,
  lockMinutes: 15,
  sessionMinutes: 0,
  maintenance: false,
  maintenanceMessage:
    "Finserv is undergoing maintenance. Please try again shortly.",
};
export type Settings = typeof defaults;
type Client = Pick<Prisma.TransactionClient, "application_settings">;
export async function currentSettings(db: Client) {
  const latest = await db.application_settings.findFirst({
    orderBy: { revision: "desc" },
  });
  return {
    revision: latest?.revision ?? 0,
    values: { ...defaults, ...(latest?.values_json as Partial<Settings>) },
  };
}

export function validSettings(value: unknown): value is Settings {
  if (!value || typeof value !== "object") return false;
  const v = value as Settings;
  const keys = Object.keys(defaults) as (keyof Settings)[];
  if (
    Object.keys(v).length !== keys.length ||
    keys.some(
      (k) =>
        !Object.prototype.hasOwnProperty.call(v, k) ||
        typeof v[k] !== typeof defaults[k],
    )
  )
    return false;
  const integer = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max;
  return (
    !!v.appName.trim() &&
    v.appName.length <= 50 &&
    ["en", "ta"].includes(v.language) &&
    (!v.logo ||
      (v.logo.length <= 90000 &&
        /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(v.logo))) &&
    (!v.supportEmail ||
      (v.supportEmail.length <= 120 &&
        /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.supportEmail))) &&
    (!v.supportPhone || /^\+?[0-9]{7,15}$/.test(v.supportPhone)) &&
    integer(v.reminderDays, 3, 90) &&
    integer(v.dashboardDays, 2, v.reminderDays - 1) &&
    integer(v.urgentDays, 1, v.dashboardDays - 1) &&
    integer(v.graceDays, 0, 30) &&
    integer(v.globalLimit, 1, 100) &&
    integer(v.teamLimit, 1, 100) &&
    integer(v.retentionDays, 1, 365) &&
    integer(v.passwordLength, 8, 24) &&
    integer(v.loginAttempts, 3, 20) &&
    integer(v.lockMinutes, 1, 120) &&
    (v.sessionMinutes === 0 || integer(v.sessionMinutes, 5, 43200)) &&
    !!v.maintenanceMessage.trim() &&
    v.maintenanceMessage.length <= 300
  );
}

export function publicSettings(s: Settings) {
  const {
    appName,
    language,
    supportEmail,
    supportPhone,
    logo,
    maintenance,
    maintenanceMessage,
  } = s;
  return {
    appName,
    language,
    supportEmail,
    supportPhone,
    logo,
    maintenance,
    maintenanceMessage: maintenance ? maintenanceMessage : "",
  };
}
