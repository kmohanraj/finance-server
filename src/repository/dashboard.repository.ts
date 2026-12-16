/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable indent */
import {
  Prisma,
  customers,
  collections,
  ExpenseStatus,
  type loans
} from "@prisma/client";
import moment from "moment";
import { subscriptionOverview } from "./subscription-overview";
import { PrismaDBClient } from "../app";
import CONSTANTS from "../config/constants";
import {
  compareLoanDueStatus,
  getLoanDueStatus,
  getDateFormat,
  getTimeZone
} from "../utils/util";
import { AuthRequest } from "../types/type";

const { ROLE_ID } = CONSTANTS;

const getCustomers = async (condition: Prisma.customersWhereInput) => {
  return await PrismaDBClient.customers.findMany({
    where: condition,
    include: {
      loans: {
        where: { deleted_at: null },
        include: {
          collections: { where: { deleted_at: null } }
        }
      },
      branches: true
    },
    orderBy: [{ created_at: "desc" }]
  });
};

const getExpenseData = async (condition: Prisma.expensesWhereInput) => {
  return await PrismaDBClient.expenses.findMany({
    where: condition,
    include: {
      branches: true
    },
    orderBy: [{ created_at: "desc" }]
  });
};

const getInActiveCustomers = (customers: customers[]) => {
  let active = 0;
  let inActive = 0;
  for (const customer of customers) {
    if (customer.status === true) {
      active++;
    } else {
      inActive++;
    }
  }
  return { active, inActive };
};

const getTransformExpenses = (expenseData: any, portfolio: boolean) => {
  const expenses = new Map();
  expenseData?.forEach((expense: any) => {
    if (portfolio && expense.deleted_at) return;
    const branchId = expense.branch_id;
    const branchName = expense?.branches?.name;
    const amount = Number(expense.amount);
    const expenseTypeId = expense.expense_type_id;
    if (!expenses.has(branchId)) {
      expenses.set(branchId, {
        branchId: branchId,
        name: branchName,
        totalAmount: 0,
        expenseTypes: {} as Record<number, number>
      });
    }
    const data = expenses.get(branchId);
    data.expenseTypes[expenseTypeId] =
      (data.expenseTypes[expenseTypeId] || 0) + amount;
    data.totalAmount += amount;
    if (portfolio) {
      const day = moment(expense.expense_date).tz("Asia/Kolkata").format("YYYY-MM-DD");
      data.dailyTypes ??= {};
      const categories = data.dailyTypes[day] ??= {};
      categories[expenseTypeId] = Math.round(((categories[expenseTypeId] ?? 0) + amount) * 100) / 100;
    }
  });
  const branchExpenses = Array.from(expenses.values());
  return branchExpenses;
};

const getCustomerDues = (
  customers: (customers & {
    loans: (loans & { collections: collections[] })[];
  })[]
) => {
  const now = getTimeZone();
  const result = customers
    .map((customer) => {
      if (customer.deleted_at) return null;
      const due = customer.loans
        .filter((loan) => !loan.deleted_at)
        .map((loan) => ({
          loan,
          status: getLoanDueStatus(
            loan,
            loan.collections.filter((payment) => !payment.deleted_at).length,
            now
          )
        }))
        .filter(({ status }) => status === "Overdue" || status === "Late")
        .sort(
          (a, b) =>
            compareLoanDueStatus(a.status, b.status) ||
            a.loan.end_date.getTime() - b.loan.end_date.getTime() ||
            a.loan.id - b.loan.id
        )[0];
      if (!due) return null;
      const { loan, status } = due;
      const collectionAmount = loan.collection_amount || 0;
      // eslint-disable-next-line no-unused-vars, @typescript-eslint/no-unused-vars
      const { loans, ...filterCustomer } = customer;
      return {
        ...filterCustomer,
        status,
        loan_id: loan.id,
        loan_number: loan.loan_number,
        start_date: loan.start_date,
        end_date: loan.end_date,
        tenure: loan.tenure,
        collection_type_id: loan.collection_type_id,
        principal_amount: Number(loan.principal_amount || 0),
        interest_amount: Number(loan.interest_amount || 0),
        collection_amount: collectionAmount
      };
    })
    .filter((due): due is NonNullable<typeof due> => due !== null)
    .sort((a, b) => compareLoanDueStatus(a.status, b.status));

  return result;
};

type DashboardCustomer = Awaited<ReturnType<typeof getCustomers>>[number];
type RecentCollection = {
  id: number;
  customer_id: number;
  customer_name: string;
  branch_name: string | null;
  loan_id: number;
  loan_number: string | null;
  amount: number;
  payment_mode: collections["payment_mode"];
  created_at: Date;
};

const getCollectionData = (
  customers: DashboardCustomer[],
  actor: AuthRequest["user"],
  portfolio: boolean
) => {
  const daily: Record<string, { amount: number; count: number }> = {};
  const byBranch = new Map<number | null, {
    branchId: number | null;
    name: string | null;
    daily: typeof daily;
  }>();
  const recent: RecentCollection[] = [];
  const collector = actor?.email?.trim().toLowerCase();
  const today = getTimeZone(); // returns Moment
  const lastWeekStart = today.clone().subtract(7, "days");
  const yesterday = today.clone().subtract(1, "day");

  const totals = customers.reduce(
    (acc, customer) => {
      // getCustomers already scopes the organization, branch and assignments.
      const visible =
        !customer.deleted_at &&
        customer.org_id === actor?.org_id &&
        (actor.role_id === ROLE_ID.ADMIN_ID ||
          (customer.branch_id === actor.branch_id &&
            (actor.role_id === ROLE_ID.MANAGER_ID ||
              (actor.role_id === ROLE_ID.EMPLOYEE_ID &&
                customer.assignee_user_id === actor.user_id))));
      customer.loans.forEach((loan) => {
        loan.collections.forEach((collection: collections) => {
          const collectionDate = moment(collection.created_at);
          const amount = Number(collection.amount);

          if (collectionDate.isSame(today, "day")) {
            acc.today += amount;
          }
          if (
            collectionDate.isSameOrAfter(lastWeekStart, "day") &&
            collectionDate.isSameOrBefore(yesterday, "day")
          ) {
            acc.lastWeek += amount;
          }
          acc.total += amount;

          // Keep the existing totals unchanged and retain at most seven payments.
          if (!visible || loan.deleted_at || collection.deleted_at) return;
          if (
            actor?.role_id === ROLE_ID.EMPLOYEE_ID &&
            (!collector ||
              collection.created_by?.trim().toLowerCase() !== collector)
          )
            return;
          if (portfolio) {
            const branchId = customer.branch_id;
            let branch = byBranch.get(branchId);
            if (!branch) {
              branch = { branchId, name: customer.branches?.name ?? null, daily: {} };
              byBranch.set(branchId, branch);
            }
            const day = collectionDate.tz("Asia/Kolkata").format("YYYY-MM-DD");
            for (const series of [daily, branch.daily]) {
              const bucket = series[day] ??= { amount: 0, count: 0 };
              bucket.amount = Math.round((bucket.amount + amount) * 100) / 100;
              bucket.count++;
            }
          }
          const index = recent.findIndex(
            (item) =>
              collection.created_at > item.created_at ||
              (collection.created_at.getTime() === item.created_at.getTime() &&
                collection.id > item.id)
          );
          if (index === -1 && recent.length === 7) return;
          recent.splice(index === -1 ? recent.length : index, 0, {
            id: collection.id,
            customer_id: customer.id,
            customer_name: customer.name,
            branch_name: customer.branches?.name ?? null,
            loan_id: loan.id,
            loan_number: loan.loan_number,
            amount,
            payment_mode: collection.payment_mode,
            created_at: collection.created_at
          });
          if (recent.length > 7) recent.pop();
        });
      });
      return acc;
    },
    { today: 0, lastWeek: 0, total: 0 }
  );
  return { ...totals, recent, daily, branches: Array.from(byBranch.values()) };
};

export const getAll = async (currentUser: AuthRequest["user"], portfolio = false) => {
  const currentUserOrgId = Number(currentUser?.org_id);

  const calculateLoanTotals = (customers: any) => {
    const totalAmount = {
      principal_amount: 0,
      interest_amount: 0,
      collection_amount: 0
    };

    for (const customer of customers) {
      const loanTotals = customer.loans.reduce(
        (acc: any, loan: any) => {
          acc.principal_amount += Number(loan.principal_amount || 0);
          acc.interest_amount += Number(loan.interest_amount || 0);
          acc.collection_amount += Number(loan.collection_amount || 0);
          return acc;
        },
        {
          principal_amount: 0,
          interest_amount: 0,
          collection_amount: 0
        }
      );

      totalAmount.principal_amount += loanTotals.principal_amount;
      totalAmount.interest_amount += loanTotals.interest_amount;
      totalAmount.collection_amount += loanTotals.collection_amount;
    }

    return totalAmount;
  };

  const getAdminData = async () => {
    const employeeCount = await PrismaDBClient.users.count({
      where: { org_id: currentUserOrgId }
    });
    const today = getTimeZone();
    const customers = await getCustomers({
      org_id: currentUserOrgId,
      branches: { is: { org_id: currentUserOrgId } },
      customer_type: "LOAN"
    });
    const totals = calculateLoanTotals(customers);
    const expenseData = await getExpenseData({
      org_id: currentUserOrgId,
      OR: [{ branch_id: null }, { branches: { is: { org_id: currentUserOrgId } } }],
      status: ExpenseStatus.APPROVED
    });
    const branchExpenses = getTransformExpenses(expenseData, portfolio);
    const branchTotals = new Map();
    customers.forEach((customer) => {
      const branchId = customer.branch_id;
      const branchName = customer?.branches?.name;
      if (!branchTotals.has(branchId)) {
        branchTotals.set(branchId, {
          branch_id: branchId,
          name: branchName,
          total: 0,
          collection: 0
        });
      }
      const branchData = branchTotals.get(branchId);
      customer.loans.forEach((loan) => {
        const principal =
          Number(loan.principal_amount || 0) +
          Number(loan?.interest_amount || 0);
        const collection = Number(loan.collection_amount) || 0;
        branchData.total += principal;
        branchData.collection += collection;
      });
    });
    const branchData = Array.from(branchTotals.values());
    const customerDues = getCustomerDues(customers);
    const limit = 10;
    const newCustomers = customers
      .map((customer) => {
        if (
          customer.loans.length &&
          getDateFormat(customer.created_at) === getDateFormat(today.toDate())
        ) {
          const loan = customer.loans.find(
            (l) => l.status === "ACTIVE" && l.principal_amount
          );

          return loan
            ? {
                ...customer,
                principal_amount: loan.principal_amount,
                collection_type_id: loan.collection_type_id
              }
            : null;
        }
        return null;
      })
      .filter(Boolean)
      .slice(0, limit);
    const collection = getCollectionData(customers, currentUser, portfolio);
    const totalCustomer = getInActiveCustomers(customers);
    return {
      totalBranch: branchData?.length,
      branchData,
      totalEmployee: employeeCount,
      totalCustomer,
      ...(portfolio && {
        portfolioTotals: {
          ...calculateLoanTotals(customers.filter(customer => !customer.deleted_at).map(customer => ({
            ...customer, loans: customer.loans.filter(loan => !loan.deleted_at)
          }))),
          approvedExpenses: expenseData.reduce((sum, expense) =>
            expense.deleted_at ? sum : sum + Number(expense.amount), 0)
        }
      }),
      principalAmount: totals.principal_amount,
      interestAmount: totals.interest_amount,
      totalAmount: totals.principal_amount + totals.interest_amount,
      outstanding:
        totals.principal_amount +
        totals.interest_amount -
        totals.collection_amount,
      ...(portfolio && { dailyCollections: collection.daily, branchCollections: collection.branches }),
      recentCollections: collection.recent,
      todayCollection: collection.today,
      lastWeekCollection: collection.lastWeek,
      totalCollection: collection.total,
      newCustomers: newCustomers,
      customerDues: customerDues,
      expenses: branchExpenses
    };
  };

  const getManagerData = async () => {
    const customers = await getCustomers({
      org_id: currentUserOrgId,
      branches: { is: { org_id: currentUserOrgId } },
      branch_id: Number(currentUser?.branch_id)
    });
    const employeeCount = await PrismaDBClient.users.count({
      where: {
        org_id: currentUserOrgId,
        branch_id: Number(currentUser?.branch_id)
      }
    });
    const customerDues = getCustomerDues(customers);
    const today = getTimeZone();
    const limit = 10;
    const newCustomers = customers
      .filter(
        (customer) =>
          getDateFormat(customer.created_at) === getDateFormat(today.toDate())
      )
      .slice(0, limit);
    const collection = getCollectionData(customers, currentUser, portfolio);
    const totalCustomer = getInActiveCustomers(customers);
    const expenseData = await getExpenseData({
      org_id: currentUserOrgId,
      OR: [{ branch_id: null }, { branches: { is: { org_id: currentUserOrgId } } }],
      branch_id: Number(currentUser?.branch_id),
      status: ExpenseStatus.APPROVED
    });
    const branchExpenses = getTransformExpenses(expenseData, portfolio);
    const totals = calculateLoanTotals(customers);

    return {
      totalEmployee: employeeCount,
      totalCustomer,
      totalAmount: totals.principal_amount + totals.interest_amount,
      outstanding:
        totals.principal_amount +
        totals.interest_amount -
        totals.collection_amount,
      ...(portfolio && { dailyCollections: collection.daily, branchCollections: collection.branches }),
      recentCollections: collection.recent,
      todayCollection: collection.today,
      lastWeekCollection: collection.lastWeek,
      totalCollection: collection.total,
      newCustomers: newCustomers,
      customerDues: customerDues,
      expenses: branchExpenses
    };
  };

  const getEmployeeData = async () => {
    const customers = await getCustomers({
      org_id: currentUserOrgId,
      branches: { is: { org_id: currentUserOrgId } },
      branch_id: Number(currentUser?.branch_id),
      assignee_user_id: currentUser?.user_id
    });
    const customerDues = getCustomerDues(customers);
    const collection = getCollectionData(customers, currentUser, portfolio);
    const totals = calculateLoanTotals(customers);

    return {
      totalAmount: totals.principal_amount + totals.interest_amount,
      outstanding:
        totals.principal_amount +
        totals.interest_amount -
        totals.collection_amount,
      ...(portfolio && { dailyCollections: collection.daily, branchCollections: collection.branches }),
      recentCollections: collection.recent,
      todayCollection: collection.today,
      lastWeekCollection: collection.lastWeek,
      customerDues: customerDues
    };
  };

  switch (currentUser?.role_id) {
    case ROLE_ID.SUPER_ID:
      return subscriptionOverview(PrismaDBClient);
    case ROLE_ID.ADMIN_ID:
      return getAdminData();
    case ROLE_ID.MANAGER_ID:
      return getManagerData();
    default:
      return getEmployeeData();
  }
};
