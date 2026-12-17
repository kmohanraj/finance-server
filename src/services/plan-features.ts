import { premiumAccess } from "./plan-access";

export function defaults(tier?: string | null) {
  const standard = tier !== "BASIC";
  const premium = premiumAccess(tier);
  return {
    daily: true, weekly: true, monthly: true, expenses: true, reports: true,
    map: standard, portfolio: standard, employeeReports: standard, settlement: standard,
    branchReports: premium, recovery: premium, auditExport: premium, receipts: true
  };
}
export type Features = ReturnType<typeof defaults>;

export function validFeatures(value: unknown): value is Features {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(defaults());
  const flags = value as Features;
  return Object.keys(flags).length === keys.length &&
    keys.every(key => typeof flags[key as keyof Features] === "boolean") &&
    (flags.daily || flags.weekly || flags.monthly) &&
    (flags.settlement || !flags.recovery) &&
    (flags.reports || (!flags.employeeReports && !flags.branchReports));
}

export function featuresFor(plan?: { tier?: string | null; features?: unknown } | null): Features {
  return validFeatures(plan?.features) ? plan.features : defaults(plan?.tier);
}

export function scheduleAllowed(flags: Features | undefined, id: number) {
  if (!flags) return true;
  return [false, flags.daily, flags.weekly, flags.monthly][id] === true;
}

export const entitlementSelect = {
  status: true, plan_end: true,
  renewal: { select: { starts_on: true } },
  subscription_plans: { select: { tier: true, features: true } },
  subscription: { select: { features: true } }
} as const;

export function assignedFeatures(org?: {
  subscription_plans?: { tier?: string | null; features?: unknown } | null;
  subscription?: { features: unknown } | null;
} | null) {
  return featuresFor(org?.subscription ?? org?.subscription_plans);
}
