import { LoanStatus, Prisma, type loans } from "@prisma/client";
import moment from "moment";
import "moment-timezone";

export const getCurrentRoleFlags = (currentRole: number) => {
  return {
    isSuperAdmin: currentRole === 1,
    isAdmin: currentRole === 2,
    isManager: currentRole === 3,
    isEmployee: currentRole === 4
  };
};

/**
 * Generates a short business-friendly code
 * Example:
 *  C000123
 *  L000045
 *  G000078
 */
export const generateCode = (
  prefix: "C" | "L" | "G" | "M",
  id: number,
  length = 6
): string => {
  return `${prefix}${String(id).padStart(length, "0")}`;
};

export const getDateFormat = (date: Date | string, format?: string) => {
  return moment(date).format(format ? format : "DD/MM/YYYY");
};

export const getTimeZone = () => {
  return moment().tz("Asia/Kolkata");
};

export const getToday = () => {
  return moment().tz("Asia/Kolkata").toDate();
};

const calculateDuesShouldHavePaid = (
  through: moment.Moment,
  start: moment.Moment,
  duesCount: number,
  collectionType: number
): number => {
  let periodsPassed = 0;

  switch (collectionType) {
    case 1:
      periodsPassed = through.diff(start, "days") + 1;
      break;
    case 2:
      periodsPassed = through.diff(start, "weeks") + 1;
      break;
    case 3:
      periodsPassed = through.diff(start, "months") + 1;
      break;
  }

  return Math.min(periodsPassed, duesCount);
};

const loanDuePriority = {
  Overdue: 0,
  Late: 1,
  Defaulted: 2,
  Active: 3,
  Settled: 4,
  Closed: 5,
} as const;

type LoanDueStatus = keyof typeof loanDuePriority;

type LoanForStatus = Pick<loans,
  "status" | "start_date" | "end_date" | "tenure" | "collection_type_id" |
  "principal_amount" | "interest_amount" | "collection_amount"
>;

export const getLoanDueStatus = (
  loan: LoanForStatus,
  paymentCount: number,
  now = getTimeZone()
): LoanDueStatus => {
  if (loan.status === LoanStatus.CLOSED) return "Closed";
  if (loan.status === LoanStatus.DEFAULTED) return "Defaulted";
  if ((loan.collection_amount ?? new Prisma.Decimal(0)).gte(loan.principal_amount.plus(loan.interest_amount))) {
    return "Settled";
  }

  const today = now.clone().tz("Asia/Kolkata").startOf("day");
  const start = moment.tz(loan.start_date, "Asia/Kolkata").startOf("day");
  const end = moment.tz(loan.end_date, "Asia/Kolkata").startOf("day");
  if (end.isValid() && today.isAfter(end)) return "Overdue";
  // Today's installment remains payable throughout its India calendar day.
  const yesterday = today.clone().subtract(1, "day");
  if (yesterday.isBefore(start)) return "Active";
  const scheduledDues = calculateDuesShouldHavePaid(
    yesterday, start, loan.tenure, loan.collection_type_id
  );
  return scheduledDues > paymentCount ? "Late" : "Active";
};

export const compareLoanDueStatus = (a: LoanDueStatus, b: LoanDueStatus) =>
  loanDuePriority[a] - loanDuePriority[b];
