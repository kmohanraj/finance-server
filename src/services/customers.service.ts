import { capacityError } from "./plan-access";
import { groupAccess } from "./group-access";
import { audit, invalidReason, readReason } from "./audit";
import { listBatchSize } from "../utils/list-page";
import { customerAccess } from "./customer-access";
import { hasUnfinishedLoans, protectLoanHistory } from "./loan-protection";
/* eslint-disable indent */
import {
  customers,
  Prisma,
  loans,
  LoanStatus,
  CustomerType
} from "@prisma/client";
import logger from "../utils/logger";
import * as CustomerRepository from "../repository/customers.repository";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";
import {
  compareLoanDueStatus,
  getLoanDueStatus,
  getTimeZone
} from "../utils/util";
import moment from "moment";
import { PrismaDBClient } from "../app";
import { generateSequence } from "./sequences.service";

const { MESSAGES, STATUS_CODE } = CONSTANTS;

async function validAssignment(
  tx: Prisma.TransactionClient,
  actor: NonNullable<AuthRequest["user"]>,
  branch: number,
  assignee: number
) {
  if (
    !Number.isSafeInteger(branch) ||
    branch < 1 ||
    !Number.isSafeInteger(assignee) ||
    assignee < 1 ||
    (actor.role_id === 3 && branch !== actor.branch_id)
  )
    return false;
  if (!actor.org_id || ![2, 3].includes(actor.role_id)) return false;
  const user = await tx.users.findFirst({
    where: {
      id: assignee,
      org_id: actor.org_id,
      is_active: true,
      deleted_at: null,
      role_id: { in: [2, 3, 4] }
    },
    select: { branch_id: true, role_id: true }
  });
  if (!user) return false;
  const organizationAdmin = actor.role_id === 2 && user.role_id === 2 && user.branch_id === null;
  if (!organizationAdmin && user.branch_id !== branch) return false;
  // Always scope the requested branch independently of the assignee.
  return !!(await tx.branches.findFirst({
    where: { id: branch, org_id: actor.org_id },
    select: { id: true }
  }));
}
const invalidAssignment = {
  status: 400,
  message: "Select a valid branch and an active user in that branch."
};

export const create = async (
  data: Prisma.customersUncheckedCreateInput & {
    group_id?: number;
    collection_type_id?: number;
  },
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (!currentUser?.org_id || ![2, 3].includes(currentUser.role_id))
    return { status: 403, message: "Access denied." };
  if (!data) return invalidAssignment;
  const branch_id = data.branch_id ?? currentUser.branch_id;
  const { group_id, collection_type_id, assignee_user_id } = data;
  return protectLoanHistory(async (tx) => {
    if (
      !branch_id ||
      !(await validAssignment(tx, currentUser, branch_id, assignee_user_id))
    )
      return invalidAssignment;
    if (group_id != null) {
      const scope = groupAccess(currentUser);
      if (
        !scope ||
        !Number.isSafeInteger(group_id) ||
        group_id < 1 ||
        !(await tx.groups.findFirst({
          where: {
            AND: [
              scope,
              { id: group_id, OR: [{ branch_id }, { branch_id: null }] }
            ]
          },
          select: { id: true }
        }))
      )
        return {
          status: 400,
          message: "Select a valid group for this branch."
        };
    }
    const limit = await capacityError(tx, currentUser.org_id, "customer");
    if (limit) return limit;
    const customerCode = await generateSequence(
      tx,
      currentUser?.org_id,
      "CUSTOMER",
      "C"
    );

    const payload = {
      name: data.name,
      mobile: data.mobile,
      address: data.address,
      reference_name: data.reference_name,
      reference_mobile: data.reference_mobile,
      latitude: data.latitude,
      longitude: data.longitude,
      customer_type: data.customer_type,
      status: data.status,
      branch_id,
      assignee_user_id,
      customer_code: customerCode,
      org_id: currentUser?.org_id,
      created_by: currentUser?.email
    };
    const newCustomer = await tx.customers.create({ data: payload });
    if (group_id) {
      const memberCode = await generateSequence(
        tx,
        currentUser?.org_id,
        "MEMBER",
        "M"
      );
      await tx.group_members.create({
        data: {
          member_code: memberCode,
          customer_id: newCustomer?.id,
          group_id: group_id,
          collection_type_id: Number(collection_type_id),
          created_by: currentUser.email
        }
      });
    }
    return { status: 200, message: MESSAGES.SUCCESS.CUSTOMER.CREATE };
  });
};

export const update = async (
  data: Prisma.customersUncheckedUpdateInput,
  currentUser: AuthRequest["user"],
  id: number
) => {
  const allowed = customerAccess(currentUser);
  if (
    !currentUser ||
    ![2, 3].includes(currentUser.role_id) ||
    !allowed ||
    !Number.isSafeInteger(id) ||
    id < 1 ||
    !data ||
    data.deleted_at !== undefined
  ) {
    return {
      status: 403,
      message: "Use the customer archive action to remove this customer."
    };
  }
  const scope = { ...allowed, id };
  const {
    name,
    mobile,
    address,
    reference_name,
    reference_mobile,
    latitude,
    longitude,
    branch_id,
    assignee_user_id,
    status: nextStatus
  } = data;
  if (
    (branch_id !== undefined && typeof branch_id !== "number") ||
    (assignee_user_id !== undefined && typeof assignee_user_id !== "number")
  )
    return invalidAssignment;
  const payload = {
    name,
    mobile,
    address,
    reference_name,
    reference_mobile,
    latitude,
    longitude,
    branch_id,
    assignee_user_id,
    status: nextStatus,
    updated_by: currentUser.email
  };
  const status =
    typeof data.status === "object" ? data.status?.set : data.status;
  return protectLoanHistory(async (db) => {
    const existing = await db.customers.findFirst({
      where: scope,
      select: { branch_id: true, assignee_user_id: true }
    });
    if (!existing) return { status: 404, message: "Customer not found." };
    if (
      (branch_id !== undefined || assignee_user_id !== undefined) &&
      !(await validAssignment(
        db,
        currentUser,
        branch_id ?? existing.branch_id,
        assignee_user_id ?? existing.assignee_user_id
      ))
    )
      return invalidAssignment;
    if (status === false && (await hasUnfinishedLoans(db, scope)))
      return {
        status: 409,
        message:
          "Complete this customer’s outstanding loans before making the customer inactive."
      };
    await db.customers.update({ where: scope, data: payload });
    return { status: 200, message: MESSAGES.SUCCESS.CUSTOMER.UPDATE };
  });
};

export const findByValue = async (
  id: number,
  currentUser: AuthRequest["user"]
) => {
  const scope = customerAccess(currentUser);
  if (!scope || !Number.isSafeInteger(id) || id < 1)
    return { status: 404, message: "Customer not found." };
  try {
    const query: Prisma.customersFindFirstArgs = {
      where: {
        ...scope,
        id
      },
      include: {
        loans: { where: { deleted_at: null } }
      }
    };
    const customer = await CustomerRepository.findByValue(query);
    if (customer) {
      return {
        status: STATUS_CODE.STATUS_200,
        message: customer
      };
    }
    return {
      status: 404,
      message: "Customer not found."
    };
  } catch (err) {
    logger.info(`{cause: ${err}}`);
    return { status: 500, message: "Unable to load the customer." };
  }
};

const getCollectionTypeLabel = (collectionTypeId: number) => {
  switch (collectionTypeId) {
    case 1:
      return "Daily";
    case 2:
      return "Weekly";
    case 3:
      return "Monthly";
    default:
      return null;
  }
};

type LoanWithPaymentCount = loans & { _count: { collections: number } };

const getCustomerFinalStatus = (
  loans: LoanWithPaymentCount[],
  now: moment.Moment
) => {
  const rankedLoans = loans
    .map((loan) => ({
      loan,
      status: getLoanDueStatus(loan, loan._count.collections, now)
    }))
    .sort(
      (a, b) =>
        compareLoanDueStatus(a.status, b.status) ||
        a.loan.end_date.getTime() - b.loan.end_date.getTime() ||
        a.loan.id - b.loan.id
    );
  const priorityLoan = rankedLoans[0];
  const loan_status_counts = { Active: 0, Late: 0, Overdue: 0 };
  for (const { status } of rankedLoans) {
    if (status === "Active" || status === "Late" || status === "Overdue") {
      loan_status_counts[status]++;
    }
  }
  return {
    loan_status_counts,
    status: priorityLoan?.status ?? "No Loans",
    collection_type: priorityLoan
      ? getCollectionTypeLabel(priorityLoan.loan.collection_type_id)
      : null
  };
};

const matchingCustomer = (search: string): Prisma.customersWhereInput => ({
  OR: [
    { name: { contains: search } },
    { mobile: { contains: search } },
    { customer_code: { contains: search } }
  ]
});

export const search = async (
  actor: AuthRequest["user"],
  query: string
): Promise<IStatus> => {
  const scope = customerAccess(actor);
  if (!scope) return { status: 403, message: "Access denied." };
  const characters = new RegExp("[\\p{Mark}\\s]", "gu");
  if (Array.from(query.replace(characters, "")).length < 4) {
    return { status: 400, message: "Enter at least 4 characters to search." };
  }

  try {
    const customers = await PrismaDBClient.customers.findMany({
      where: {
        ...scope,
        customer_type: CustomerType.LOAN,
        ...matchingCustomer(query)
      },
      select: { id: true, customer_code: true, name: true, mobile: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: 9
    });
    return {
      status: 200,
      message: { rows: customers.slice(0, 8), hasMore: customers.length > 8 }
    };
  } catch (error) {
    logger.error(`Unable to search customers: ${error}`);
    return { status: 500, message: MESSAGES.ERROR.CUSTOMER.ALL };
  }
};

type CustomerPage = {
  offset: number;
  search: string;
  status: string;
  type: string;
};

export const getPage = (currentUser: AuthRequest["user"], page: CustomerPage) =>
  getAll(currentUser, page);

export const getAll = async (
  currentUser: AuthRequest["user"],
  page?: CustomerPage
) => {
  try {
    const scope = customerAccess(currentUser);
    if (!scope) return { status: 403, message: "Access denied." };
    const selectedQuery = {
      id: true,
      name: true,
      customer_code: true,
      mobile: true,
      address: true,
      reference_name: true,
      reference_mobile: true,
      status: true,
      branch_id: true,
      org_id: true,
      assignee_user_id: true,
      latitude: true,
      longitude: true,
      created_by: true,
      updated_by: true,
      loans: {
        where: { deleted_at: null },
        include: {
          _count: { select: { collections: { where: { deleted_at: null } } } }
        }
      }
    };
    const baseQuery = {
      select: selectedQuery,
      orderBy: [{ updated_at: "desc" as const }, { id: "desc" as const }],

      where: { ...scope, customer_type: CustomerType.LOAN }
    };
    const search = page?.search;
    const where: Prisma.customersWhereInput = page
      ? {
          ...scope,
          customer_type: CustomerType.LOAN,
          ...(search && matchingCustomer(search))
        }
      : baseQuery.where;
    // Loan-status and schedule filters share the existing priority-loan calculation.
    const hasDerivedFilter = Boolean(page?.status || page?.type);
    const databasePage = page && !hasDerivedFilter;
    const [records, count, totals, activeLoanCount] = databasePage
      ? await PrismaDBClient.$transaction([
          PrismaDBClient.customers.findMany({
            ...baseQuery,
            where,
            skip: page.offset,
            take: listBatchSize
          }),
          PrismaDBClient.customers.count({ where }),
          PrismaDBClient.loans.aggregate({
            where: { deleted_at: null, customers: where },
            _count: { _all: true },
            _sum: {
              principal_amount: true,
              interest_amount: true,
              collection_amount: true
            }
          }),
          PrismaDBClient.loans.count({
            where: { deleted_at: null, status: LoanStatus.ACTIVE, customers: where }
          })
        ])
      : ([
          await CustomerRepository.getAll({ ...baseQuery, where }),
          undefined,
          undefined,
          undefined
        ] as const);
    const customers = records as Array<
      customers & { loans: LoanWithPaymentCount[] }
    >;
    const now = getTimeZone();
    const temp = customers?.map((customer) => {
      const loansData = customer.loans;
      const activeLoans = loansData.filter(
        (loan) => loan.status === LoanStatus.ACTIVE
      );
      const principalAmount = loansData.reduce(
        (acc, loan) => acc + Number(loan.principal_amount),
        0
      );
      const interestAmount = loansData.reduce(
        (acc, loan) => acc + Number(loan.interest_amount),
        0
      );
      const totalAmount = principalAmount + interestAmount;
      const collectionAmount = loansData.reduce(
        (acc, loan) => acc + Number(loan.collection_amount),
        0
      );
      const {
        status: loan_status,
        collection_type,
        loan_status_counts
      } = getCustomerFinalStatus(loansData, now);
      // eslint-disable-next-line @typescript-eslint/no-unused-vars, no-unused-vars
      const { loans: _loans, ...customerWithoutLoans } = customer;
      return {
        ...customerWithoutLoans,
        loan_count: loansData.length,
        principal_amount: principalAmount,
        total_payable_amount: totalAmount,
        pending_amount: Number(totalAmount - collectionAmount),
        active_loans: activeLoans.length,
        loan_status,
        loan_status_counts,
        collection_type
      };
    });

    if (page && temp) {
      if (databasePage && totals && count !== undefined) {
        return {
          status: 200,
          message: {
            rows: temp,
            count,
            loanCount: totals._count._all,
            activeLoanCount,
            total:
              Number(totals._sum.principal_amount ?? 0) +
              Number(totals._sum.interest_amount ?? 0) -
              Number(totals._sum.collection_amount ?? 0)
          }
        };
      }
      const filtered = temp.filter(
        (row) =>
          (!page.status || row.loan_status === page.status) &&
          (!page.type || row.collection_type === page.type)
      );
      return {
        status: 200,
        message: {
          rows: filtered.slice(page.offset, page.offset + listBatchSize),
          count: filtered.length,
          loanCount: filtered.reduce((sum, row) => sum + row.loan_count, 0),
          activeLoanCount: filtered.reduce((sum, row) => sum + row.active_loans, 0),
          total: filtered.reduce((sum, row) => sum + row.pending_amount, 0)
        }
      };
    }
    if (temp) {
      return {
        status: CONSTANTS.STATUS_CODE.STATUS_200,
        message: temp
      };
    }
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_500,
      message: "No Customers"
    };
  } catch (err) {
    logger.info(`${MESSAGES.ERROR.CUSTOMER.ALL}, { cause: ${err}}}`);
    return {
      status: CONSTANTS.STATUS_CODE.STATUS_500,
      message: MESSAGES.ERROR.CUSTOMER.ALL
    };
  }
};

export const remove = async (
  customerId: number,
  actor: AuthRequest["user"],
  reasonInput?: unknown
) => {
  if (actor?.role_id !== CONSTANTS.ROLE_ID.ADMIN_ID || !actor.org_id) {
    return {
      status: 403,
      message: "Only an organization Admin can archive a customer."
    };
  }
  const reason = readReason(reasonInput);
  if (!reason) return invalidReason;
  const scope = { id: customerId, org_id: actor.org_id, deleted_at: null };
  return protectLoanHistory(async (db) => {
    const customer = await db.customers.findFirst({
      where: scope,
      select: { status: true }
    });
    if (!customer) {
      return { status: 404, message: "Customer not found." };
    }
    if (await hasUnfinishedLoans(db, scope)) {
      return {
        status: 409,
        message:
          "Complete this customer’s outstanding loans before archiving the customer."
      };
    }
    await db.customers.update({
      where: scope,
      data: { status: false, deleted_at: new Date(), deleted_by: actor.email }
    });
    await audit(db, actor, {
      action: "Customer archived",
      customerId,
      reason,
      before: { active: customer.status, archived: false },
      after: { active: false, archived: true }
    });
    return {
      status: 200,
      message: "Customer archived. Loan and payment history was kept."
    };
  });
};
