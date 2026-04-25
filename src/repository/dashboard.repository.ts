/* eslint-disable indent */
import { Prisma, customers, collections } from "@prisma/client";
import { PrismaDBClient } from "../app";
// import * as ExpenseRepository from "../repository/expense.repository";
import CONSTANTS from "../config/constants";
import {
  getCustomerDueDetails,
  getDateFormat,
  getTimeZone
} from "../utils/util";
import moment from "moment";
import { AuthRequest } from "../types/type";

const { ROLE_ID } = CONSTANTS;

// type CustomerWithCollections = customers & {
//   collections: collections[];
//   start_date?: Date; // Add this line if start_date is optional, or remove ? if required
//   end_date?: Date;
//   days_of_interest?: number;
//   collection_type_id?: number;
//   is_active?: boolean;
//   principal_amount?: number | string;
//   interest_amount?: number | string;
// };

const order: Record<string, number> = {
  Overdue: 0,
  Late: 1
};

const getCustomers = async (condition: Prisma.customersWhereInput) => {
  return await PrismaDBClient.customers.findMany({
    where: condition,
    include: {
      loans: {
        include: {
          collections: true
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

const getTransformExpenses = (expenseData: any) => {
  const expenses = new Map();
  expenseData?.forEach((expense: any) => {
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
  });
  const branchExpenses = Array.from(expenses.values());
  return branchExpenses;
};

const getCustomerDues = (customers: any[]) => {
  const result = customers
    .map((customer: any) => {
      const loan = (customer?.loans || []).find((loan: any) => {
        const collections = loan.collections || [];

        const status = getCustomerDueDetails({
          startDate: loan.start_date ?? "",
          endDate: loan.end_date ?? "",
          duesCount: loan.tenure ?? 0,
          collectionType: loan.collection_type_id ?? 0,
          isActive: loan.status === "ACTIVE",
          collections,
          totalAmount:
            Number(loan.principal_amount || 0) +
            Number(loan.interest_amount || 0),
          totalCollectedAmount: collections.reduce(
            (acc: number, current: { amount: unknown }) =>
              acc + Number(current.amount || 0),
            0
          )
        });

        if (["Overdue", "Late"].includes(status)) {
          loan._status = status;
          return true;
        }

        return false;
      });

      if (!loan) return null;

      const collectionAmount = loan.collection_amount || 0;
      // eslint-disable-next-line no-unused-vars, @typescript-eslint/no-unused-vars
      const { loans, ...filterCustomer } = customer;
      return {
        ...filterCustomer,
        status: loan._status,
        principal_amount: Number(loan.principal_amount || 0),
        interest_amount: Number(loan.interest_amount || 0),
        collection_amount: collectionAmount
      };
    })
    .filter(Boolean)
    .sort((a, b) => order[a.status] - order[b.status]);

  return result;
};

const getCollectionData = (customers: any[]) => {
  const today = getTimeZone(); // returns Moment
  const lastWeekStart = today.clone().subtract(7, "days");
  const yesterday = today.clone().subtract(1, "day");

  return customers.reduce(
    (acc: { today: number; lastWeek: number; total: number }, customer) => {
      customer?.loans.forEach((loan: any) => {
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
        });
      });
      return acc;
    },
    { today: 0, lastWeek: 0, total: 0 }
  );
};

export const getAll = async (currentUser: AuthRequest["user"]) => {
  const currentUserOrgId = Number(currentUser?.org_id);

  const getSuperAdminData = async () => {
    const total = await PrismaDBClient.organizations.findMany({
      include: {
        users: {
          where: { role_id: { in: [2] } },
          select: { name: true }
        }
      }
    });
    return total.map((org) => {
      return {
        name: org.name,
        totalAdmin: org?.users?.length
      };
    });
  };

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
      customer_type: "LOAN"
    });
    const totals = calculateLoanTotals(customers);
    const expenseData = await getExpenseData({ org_id: currentUserOrgId });
    const branchExpenses = getTransformExpenses(expenseData);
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
    const customerDues = getCustomerDues(
      customers.map((customer) => ({
        ...customer,
        loans: customer.loans.map((loan) => ({
          ...loan,
          principal_amount:
            loan.principal_amount != null
              ? Number(loan.principal_amount)
              : undefined,
          interest_amount:
            loan.interest_amount != null
              ? Number(loan.interest_amount)
              : undefined,
          collection_amount:
            loan.collection_amount != null
              ? Number(loan.collection_amount)
              : undefined
        }))
      }))
    );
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
    const collection = getCollectionData(customers);
    const totalCustomer = getInActiveCustomers(customers);
    return {
      totalBranch: branchData?.length,
      branchData,
      totalEmployee: employeeCount,
      totalCustomer,
      totalAmount: totals.principal_amount + totals.interest_amount,
      outstanding:
        totals.principal_amount +
        totals.interest_amount -
        totals.collection_amount,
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
    const collection = getCollectionData(customers);
    const totalCustomer = getInActiveCustomers(customers);
    const expenseData = await getExpenseData({
      org_id: currentUserOrgId,
      branch_id: Number(currentUser?.branch_id)
    });
    const branchExpenses = getTransformExpenses(expenseData);
    const totals = calculateLoanTotals(customers);

    return {
      totalEmployee: employeeCount,
      totalCustomer,
      totalAmount: totals.principal_amount + totals.interest_amount,
      outstanding:
        totals.principal_amount +
        totals.interest_amount -
        totals.collection_amount,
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
      branch_id: Number(currentUser?.branch_id),
      assignee_user_id: currentUser?.user_id
    });
    const customerDues = getCustomerDues(customers);
    const collection = getCollectionData(customers);
    const totals = calculateLoanTotals(customers);

    return {
      totalAmount: totals.principal_amount + totals.interest_amount,
      outstanding:
        totals.principal_amount +
        totals.interest_amount -
        totals.collection_amount,
      todayCollection: collection.today,
      lastWeekCollection: collection.lastWeek,
      customerDues: customerDues
    };
  };

  switch (currentUser?.role_id) {
    case ROLE_ID.SUPER_ID:
      return getSuperAdminData();
    case ROLE_ID.ADMIN_ID:
      return getAdminData();
    case ROLE_ID.MANAGER_ID:
      return getManagerData();
    default:
      return getEmployeeData();
  }
};
