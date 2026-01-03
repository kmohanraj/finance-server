import {
  Prisma,
  customers,
  collections,
  expenses,
  branches
} from "@prisma/client";
import { PrismaDBClient } from "../app";
import * as ExpenseRepository from "./expense.repository";
import CONSTANTS from "../config/constants";
import {
  getCustomerDueDetails,
  getDateFormat,
  getTimeZone
} from "../utils/util";
import moment from "moment";

const { ROLE_ID } = CONSTANTS;
type CustomerWithCollections = customers & { collections: collections[] };

const order: Record<string, number> = {
  Overdue: 0,
  Late: 1
};

const getCustomers = async (condition: Prisma.customersWhereInput) => {
  return await PrismaDBClient.customers.findMany({
    where: condition,
    include: {
      collections: true,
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
    if (customer.is_active) {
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
    // if (!data.expenseTypes[expenseType]) {
    //   data.expenseTypes[expenseType] = 0;
    // }
    data.expenseTypes[expenseTypeId] =
      (data.expenseTypes[expenseTypeId] || 0) + amount;
    data.totalAmount += amount;
  });
  const branchExpenses = Array.from(expenses.values());
  return branchExpenses;
};

const getCustomerDues = (customers: CustomerWithCollections[]) => {
  const result = customers?.map((customer: CustomerWithCollections) => {
    const status = getCustomerDueDetails({
      startDate: customer.start_date,
      endDate: customer.end_date,
      duesCount: customer.days_of_interest,
      collectionType: customer.collection_type_id,
      isActive: customer.is_active as boolean,
      collections: (customer as CustomerWithCollections).collections,
      totalAmount:
        Number(customer.principal_amount) + Number(customer.interest_amount),
      totalCollectedAmount: (
        customer as CustomerWithCollections
      ).collections.reduce(
        (acc: number, current: { amount: unknown }) =>
          acc + Number(current.amount),
        0
      )
    });
    return { ...customer, status: status };
  });
  return result
    .filter((customer: { status: string }) =>
      ["Overdue", "Late"].includes(customer.status)
    )
    .sort(
      (a: { status: string | number }, b: { status: string | number }) =>
        order[a.status] - order[b.status]
    );
};

const getCollectionData = (
  customers: (customers & { collections: collections[] })[]
) => {
  const today = getTimeZone(); // returns Moment
  const lastWeek = today.clone().subtract(7, "days");
  return customers.reduce(
    (acc, customer) => {
      customer.collections.forEach((collection: collections) => {
        const collectionDate = moment(collection.created_at);
        const amount = Number(collection.amount);

        if (collectionDate.isSame(today, "day")) {
          acc.today += amount;
        }
        if (
          collectionDate.isSameOrAfter(lastWeek, "day") &&
          collectionDate.isSameOrBefore(today, "day")
        ) {
          acc.lastWeek += amount;
        }
        acc.total += amount;
      });
      return acc;
    },
    { today: 0, lastWeek: 0, total: 0 }
  );
};

export const getAll = async (userId: number) => {
  console.log("----user-id", { userId });
  const currentUser = await PrismaDBClient.users.findFirst({
    where: { id: userId }
  });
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

  const getAdminData = async () => {
    const employeeCount = await PrismaDBClient.users.count({
      where: { org_id: currentUserOrgId }
    });
    const today = getTimeZone();
    const customers = await getCustomers({
      org_id: currentUserOrgId
    });
    const expenseData = await getExpenseData({ org_id: currentUserOrgId });
    const branchExpenses = getTransformExpenses(expenseData);
    // const expenses = new Map();
    // expenseData?.forEach((expense) => {
    //   const branchId = expense.branch_id;
    //   const branchName = expense?.branches?.name;
    //   const amount = Number(expense.amount);
    //   const expenseTypeId = expense.expense_type_id;
    //   if (!expenses.has(branchId)) {
    //     expenses.set(branchId, {
    //       branchId: branchId,
    //       name: branchName,
    //       totalAmount: 0,
    //       expenseTypes: {} as Record<number, number>
    //     });
    //   }
    //   const data = expenses.get(branchId);
    //   // if (!data.expenseTypes[expenseType]) {
    //   //   data.expenseTypes[expenseType] = 0;
    //   // }
    //   data.expenseTypes[expenseTypeId] =
    //     (data.expenseTypes[expenseTypeId] || 0) + amount;
    //   data.totalAmount += amount;
    // });
    // const branchExpenses = Array.from(expenses.values());

    const branchTotals = new Map();
    customers.forEach((customer) => {
      const branchId = customer.branch_id;
      const branchName = customer.branches.name;
      const principal =
        Number(customer.principal_amount) + Number(customer.interest_amount);
      const collection = customer.collections.reduce(
        (current, acc) => Number(current) + Number(acc.amount) || 0,
        0
      );
      if (!branchTotals.has(branchId)) {
        branchTotals.set(branchId, {
          branch_id: branchId,
          name: branchName,
          total: 0,
          collection: 0
        });
      }
      const branchData = branchTotals.get(branchId);
      branchData.total += principal;
      branchData.collection += collection;
    });
    const branchData = Array.from(branchTotals.values());
    const customerDues = getCustomerDues(customers);
    const limit = 10;
    const newCustomers = customers
      .filter(
        (customer) =>
          getDateFormat(customer.created_at) === getDateFormat(today.toDate())
      )
      .slice(0, limit);
    const totalAmount = customers.reduce(
      (acc, value) =>
        acc + Number(value.principal_amount) + Number(value.interest_amount),
      0
    );

    const collection = getCollectionData(customers);
    const totalCustomer = getInActiveCustomers(customers);
    return {
      totalBranch: branchData?.length,
      branchData,
      totalEmployee: employeeCount,
      totalCustomer,
      totalAmount: totalAmount,
      outstanding: totalAmount - collection.total,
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
    const totalAmount = customers.reduce(
      (acc, value) =>
        acc + Number(value.principal_amount) + Number(value.interest_amount),
      0
    );
    const totalCustomer = getInActiveCustomers(customers);
    const expenseData = await getExpenseData({
      org_id: currentUserOrgId,
      branch_id: Number(currentUser?.branch_id)
    });
    const branchExpenses = getTransformExpenses(expenseData);
    console.log("----expenseData", { expenseData });
    return {
      totalEmployee: employeeCount,
      totalCustomer,
      totalAmount: totalAmount,
      outstanding: totalAmount - collection.total,
      todayCollection: collection.today,
      lastWeekCollection: collection.lastWeek,
      totalCollection: collection.total,
      newCustomers: newCustomers,
      customerDues: customerDues,
      expenses: branchExpenses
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
      return getManagerData();
  }
};
