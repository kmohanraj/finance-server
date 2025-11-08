import { Prisma, customers, collections } from "@prisma/client";
import { PrismaDBClient } from "../app";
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
    const branchCount = await PrismaDBClient.branches.count({
      where: { org_id: currentUserOrgId }
    });
    const employeeCount = await PrismaDBClient.users.count({
      where: { org_id: currentUserOrgId }
    });
    const today = getTimeZone();
    const customers = await getCustomers({ org_id: currentUserOrgId });
    const result = customers.map((customer) => {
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

    const customerDues = result
      .filter((customer) => ["Overdue", "Late"].includes(customer.status))
      .sort((a, b) => order[a.status] - order[b.status]);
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
    return {
      totalBranch: branchCount,
      totalEmployee: employeeCount,
      totalCustomer: customers.length,
      totalAmount: totalAmount,
      outstanding: totalAmount - collection.total,
      todayCollection: collection.today,
      lastWeekCollection: collection.lastWeek,
      totalCollection: collection.total,
      newCustomers: newCustomers,
      customerDues: customerDues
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
    const result = customers.map((customer) => {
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
    const customerDues = result
      .filter((customer) => ["Overdue", "Late"].includes(customer.status))
      .sort((a, b) => order[a.status] - order[b.status]);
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
    return {
      totalEmployee: employeeCount,
      totalCustomer: customers.length,
      totalAmount: totalAmount,
      outstanding: totalAmount - collection.total,
      todayCollection: collection.today,
      lastWeekCollection: collection.lastWeek,
      totalCollection: collection.total,
      totalCustomers: customers.length,
      newCustomers: newCustomers,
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
      return getManagerData();
  }
};
