import moment from "moment";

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

export const getDateFormat = (date: Date | string, format?: string) => {
  return moment(date).format(format ? format : "DD/MM/YYYY");
};

export const getTimeZone = () => {
  return moment().utcOffset("+05:30");
};

// export const getCustomerDueStatus = ({
//   startDate,
//   endDate,
//   duesCount,
//   collectionType,
//   isActive,
//   collections
// }: SimpleStatusParams): string => {
//   const today = moment().startOf("day");
//   const start = moment(startDate).startOf("day");
//   const end = moment(endDate).startOf("day");

//   const paidDues = collections.length;

//   if (today.isBefore(start)) {
//     return paidDues > 0 ? `Early` : "Waiting";
//   }

//   const elapsedDays = today.diff(start, "days");
//   let duesShouldHavePaid = 0;

//   switch (collectionType) {
//     case 1:
//       duesShouldHavePaid = Math.min(elapsedDays + 1, duesCount);
//       break;
//     case 2:
//       duesShouldHavePaid = Math.min(Math.floor(elapsedDays / 7) + 1, duesCount);
//       break;
//     case 3:
//       duesShouldHavePaid = Math.min(
//         Math.floor(today.diff(start, "months")) + 1,
//         duesCount
//       );
//       break;
//   }

//   const overdueDues = duesShouldHavePaid - paidDues;

//   // if (overdueDues <= 0) return `Up to Date (${paidDues}/${duesCount})`;
//   // if (today.isAfter(end)) return `Overdue (${paidDues}/${duesCount})`;
//   // return `Late (${paidDues}/${duesCount})`;
//   if (overdueDues <= 0) return `On Time`;
//   if (today.isAfter(end)) return `Overdue`;
//   if (!isActive) return "Closed";
//   return `Late`;
// };

// type CollectionType = "daily" | "weekly" | "monthly";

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
    // return {
    //   status: paidDues > 0 ? "Early" : "Waiting",
    //   paidDues,
    //   duesCount
    // };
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
    // return {
    //   status: overdueDues > 0 ? "Overdue" : "Good",
    //   paidDues,
    //   duesCount
    // };
    // if (overdueDues <= 0 && totalCollectedAmount >= Number(totalAmount)) {
    //   return "Closed";
    // }
    return "Overdue";
  }

  // If dues are up to date
  if (overdueDues <= 0 && isActive) {
    // return {
    //   status: "Paid",
    //   paidDues,
    //   duesCount
    // };
    return "Paid";
  } else if (!isActive) {
    return "Closed";
  }

  // If dues are pending but end date not passed
  return "Late";
  // return {
  //   status: "Late",
  //   paidDues,
  //   duesCount
  // };
};
