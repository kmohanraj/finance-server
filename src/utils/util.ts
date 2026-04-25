import moment from "moment";
import "moment-timezone";

export interface SimpleStatusParams {
  startDate: string | Date;
  endDate: string | Date;
  duesCount: number;
  collectionType: number;
  isActive: boolean;
  collections: unknown[];
}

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
  today: moment.Moment,
  start: moment.Moment,
  duesCount: number,
  collectionType: number
): number => {
  let periodsPassed = 0;

  switch (collectionType) {
    case 1:
      periodsPassed = today.diff(start, "days") + 1;
      break;
    case 2:
      periodsPassed = today.diff(start, "weeks") + 1;
      break;
    case 3:
      periodsPassed = today.diff(start, "months") + 1;
      break;
  }

  return Math.min(periodsPassed, duesCount);
};

export const getCustomerDueDetails = ({
  startDate,
  endDate,
  duesCount,
  collectionType,
  isActive,
  collections
}: SimpleStatusParams & {
  totalAmount: number;
  totalCollectedAmount: number;
}) => {
  const today = moment().startOf("day");
  const start = moment(startDate).startOf("day");
  const end = moment(endDate).startOf("day");
  const paidDues = collections.length;

  // If today is before start date
  if (today.isBefore(start)) {
    return paidDues > 0 ? "Early" : "Waiting";
  }

  const duesShouldHavePaid = calculateDuesShouldHavePaid(
    today,
    start,
    duesCount,
    collectionType
  );
  const overdueDues = duesShouldHavePaid - paidDues;

  // If end date is passed
  if (today.isAfter(end) && isActive) {
    return "Overdue";
  }

  // If dues are up to date
  if (overdueDues <= 0 && isActive) {
    return "Paid";
  } else if (!isActive) {
    return "Closed";
  }

  // If dues are pending but end date not passed
  return "Late";
};
