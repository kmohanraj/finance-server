import { audit } from "./audit";
import { listBatchSize } from "../utils/list-page";
import { ExpenseStatus, Prisma, type expenses } from "@prisma/client";
import { PrismaDBClient } from "../app";
import * as ExpenseRepository from "../repository/expense.repository";
import CONSTANTS from "../config/constants";
import { AuthRequest, IStatus } from "../types/type";
import { getCurrentRoleFlags } from "../utils/util";
import logger from "../utils/logger";

const { MESSAGES } = CONSTANTS;
type Actor = NonNullable<AuthRequest["user"]>;
type ExpenseInput = Pick<
  Prisma.expensesUncheckedCreateInput,
  | "name"
  | "expense_type_id"
  | "user_id"
  | "branch_id"
  | "expense_date"
  | "amount"
  | "note"
>;

const expenseScope = (
  actor: AuthRequest["user"]
): Prisma.expensesWhereInput | undefined => {
  if (!actor?.org_id) return;
  const { isAdmin, isManager, isEmployee } = getCurrentRoleFlags(actor.role_id);
  const scope = {
    org_id: actor.org_id,
    deleted_at: null,
    AND: [
      { OR: [{ branch_id: null }, { branches: { is: { org_id: actor.org_id } } }] },
      { OR: [{ user_id: null }, { users: { is: { org_id: actor.org_id } } }] }
    ]
  };
  if (isAdmin) return scope;
  if (!actor.branch_id) return;
  if (isManager) return { ...scope, branch_id: actor.branch_id };
  if (isEmployee)
    return {
      ...scope,
      branch_id: actor.branch_id,
      OR: [{ user_id: actor.user_id }, { created_by: actor.email }]
    };
};

const editableScope = (
  actor: Actor,
  scope: Prisma.expensesWhereInput
): Prisma.expensesWhereInput =>
  getCurrentRoleFlags(actor.role_id).isAdmin
    ? { ...scope, status: { not: ExpenseStatus.REJECTED } }
    : { ...scope, status: ExpenseStatus.PENDING, created_by: actor.email };

const expenseFields = ({
  name,
  expense_type_id,
  expense_date,
  amount,
  note
}: ExpenseInput) => ({ name, expense_type_id, expense_date, amount, note });

function expenseValidationError(data: ExpenseInput | undefined) {
  if (!data || typeof data !== "object") return "Provide expense details.";
  if (data.amount != null) {
    const amount = String(data.amount);
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      return "Enter a positive amount with up to two decimal places.";
    }
  }
  if (
    data.note != null &&
    (typeof data.note !== "string" || data.note.length > 120)
  ) {
    return "Note must be at most 120 characters.";
  }
}

async function expenseAssignment(data: ExpenseInput, actor: Actor) {
  const { isAdmin, isEmployee } = getCurrentRoleFlags(actor.role_id);
  const branch_id = isAdmin
    ? (data.branch_id ?? actor.branch_id)
    : actor.branch_id;
  const user_id = isEmployee ? actor.user_id : data.user_id;
  if (
    !branch_id || !Number.isSafeInteger(branch_id) ||
    (user_id != null && !Number.isSafeInteger(user_id)) ||
    !(await PrismaDBClient.branches.findFirst({
      where: { id: branch_id, org_id: actor.org_id },
      select: { id: true }
    }))
  )
    return;
  if (
    user_id != null &&
    !(await PrismaDBClient.users.findFirst({
      where: { id: user_id, org_id: actor.org_id, branch_id, deleted_at: null },
      select: { id: true }
    }))
  )
    return;
  return { branch_id, user_id };
}

export const create = async (
  data: ExpenseInput,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  if (!currentUser || !expenseScope(currentUser))
    return { status: 403, message: "Access denied." };
  const validationError = expenseValidationError(data);
  if (validationError) return { status: 400, message: validationError };
  if (data.amount == null)
    return { status: 400, message: "Enter an expense amount." };
  const status = getCurrentRoleFlags(currentUser.role_id).isAdmin
    ? ExpenseStatus.APPROVED
    : ExpenseStatus.PENDING;
  const assignment = await expenseAssignment(data, currentUser);
  if (!assignment)
    return {
      status: 400,
      message: "Select a valid branch and user in that branch."
    };
  const response = await PrismaDBClient.$transaction(async (tx) => {
    const expense = await tx.expenses.create({
      data: {
        ...expenseFields(data),
        ...assignment,
        org_id: currentUser.org_id,
        created_by: currentUser.email,
        status,
        ...(status === ExpenseStatus.APPROVED
          ? { reviewed_by: currentUser.email, reviewed_at: new Date() }
          : {})
      }
    });
    if (status === ExpenseStatus.APPROVED)
      await audit(tx, currentUser, {
        action: "Expense approved",
        reason: "Approved on creation by admin",
        expenseId: expense.id,
        branchId: expense.branch_id,
        before: {},
        after: { status, amount: expense.amount.toFixed(2) }
      });
    return expense;
  }).catch((error) => {
    logger.error("Expense creation failed", error);
    return null;
  });
  return response
    ? { status: 200, message: MESSAGES.SUCCESS.EXPENSE.CREATE }
    : { status: 500, message: MESSAGES.ERROR.EXPENSE.CREATE };
};

const expenseSnapshot = (row: expenses) => ({
  amount: row.amount.toFixed(2),
  category: row.expense_type_id,
  name: row.name,
  branchId: row.branch_id,
  assignedUserId: row.user_id,
  expenseDate: row.expense_date.toISOString(),
  note: row.note,
  status: row.status
});

export const update = async (
  data: ExpenseInput,
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  const scope = expenseScope(currentUser);
  if (!currentUser || !scope) return { status: 403, message: "Access denied." };
  const validationError = expenseValidationError(data);
  if (validationError) return { status: 400, message: validationError };
  if ("status" in data)
    return {
      status: 400,
      message: "Use the expense review action to change its status."
    };
  const assignment = await expenseAssignment(data, currentUser);
  if (!assignment)
    return {
      status: 400,
      message: "Select a valid branch and user in that branch."
    };

  try {
    return await PrismaDBClient.$transaction(async (tx) => {
      const where = { ...editableScope(currentUser, scope), work_day_id: null, id };
      const before = await tx.expenses.findFirst({ where });
      const conflict = {
        status: 409,
        message: "This expense changed or is no longer editable. Reload and try again."
      };
      if (!before) return conflict;

      const result = await tx.expenses.updateMany({
        where: { ...where, updated_at: before.updated_at },
        data: {
          ...expenseFields(data),
          ...assignment,
          updated_by: currentUser.email
        }
      });
      if (!result.count) return conflict;
      const after = await tx.expenses.findUniqueOrThrow({ where: { id } });
      const previous = expenseSnapshot(before);
      const current = expenseSnapshot(after);
      const changed = (Object.keys(previous) as (keyof typeof previous)[]).filter(
        (key) => previous[key] !== current[key]
      );
      if (changed.length) {
        await audit(tx, currentUser, {
          action: "Expense modified",
          reason: "Changed fields: " + changed.join(", "),
          expenseId: id,
          branchId: after.branch_id,
          before: previous,
          after: current,
          delta: after.amount.minus(before.amount)
        });
      }
      return { status: 200, message: MESSAGES.SUCCESS.EXPENSE.UPDATE };
    });
  } catch (error) {
    logger.error("Could not update expense", error);
    return { status: 500, message: MESSAGES.ERROR.EXPENSE.UPDATE };
  }
};

export const review = async (
  id: number,
  decision: unknown,
  reason: unknown,
  expectedVersion: unknown,
  actor: AuthRequest["user"]
): Promise<IStatus> => {
  const scope = expenseScope(actor);
  if (!actor || !scope || !getCurrentRoleFlags(actor.role_id).isAdmin) {
    return { status: 403, message: "Only an admin can review expenses." };
  }
  if (
    decision !== ExpenseStatus.APPROVED &&
    decision !== ExpenseStatus.REJECTED
  ) {
    return { status: 400, message: "Select approve or reject." };
  }
  const note = typeof reason === "string" ? reason.trim() : "";
  if (decision === ExpenseStatus.REJECTED && (!note || note.length > 500)) {
    return {
      status: 400,
      message: "Enter a rejection reason of up to 500 characters."
    };
  }
  const updatedAt =
    typeof expectedVersion === "string" ? new Date(expectedVersion) : null;
  if (!updatedAt || Number.isNaN(updatedAt.getTime())) {
    return { status: 400, message: "Reload the expense before reviewing it." };
  }
  try {
    const updated = await PrismaDBClient.$transaction(async (tx) => {
      const result = await tx.expenses.updateMany({
        where: {
          ...scope,
          id,
          status: ExpenseStatus.PENDING,
          updated_at: updatedAt
        },
        data: {
          status: decision,
          updated_by: actor.email,
          reviewed_by: actor.email,
          reviewed_at: new Date(),
          rejection_reason: decision === ExpenseStatus.REJECTED ? note : null
        }
      });
      if (result.count) {
        const expense = await tx.expenses.findUniqueOrThrow({ where: { id } });
        await audit(tx, actor, {
          action:
            decision === "APPROVED" ? "Expense approved" : "Expense rejected",
          reason: note || "Expense approved",
          expenseId: id,
          branchId: expense.branch_id,
          before: { status: "PENDING", amount: expense.amount.toFixed(2) },
          after: { status: decision, amount: expense.amount.toFixed(2) }
        });
      }
      return result;
    });
    if (!updated.count) {
      return {
        status: 409,
        message:
          "This expense changed or was already reviewed. Reload and try again."
      };
    }
    return {
      status: 200,
      message:
        decision === ExpenseStatus.APPROVED
          ? "Expense approved."
          : "Expense rejected."
    };
  } catch (error) {
    logger.error("Could not review expense", error);
    return { status: 500, message: "Unable to review the expense." };
  }
};

export const getAll = async (
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  const scope = expenseScope(currentUser);
  if (!scope) return { status: 403, message: "Access denied." };
  const expenses = await ExpenseRepository.getAll({
    where: scope,
    include: {
      branches: { select: { name: true } },
      users: { select: { name: true } }
    },
    orderBy: { updated_at: "desc" }
  });
  return expenses
    ? { status: 200, message: expenses }
    : { status: 500, message: MESSAGES.ERROR.EXPENSE.ALL };
};

export const getPage = async (
  actor: AuthRequest["user"],
  {
    offset,
    search,
    status,
    type,
    searchTypes
  }: {
    offset: number;
    search: string;
    status: string;
    type: string;
    searchTypes: number[];
  }
): Promise<IStatus> => {
  const scope = expenseScope(actor);
  if (!scope) return { status: 403, message: "Access denied." };
  const expenseStatus = Object.values(ExpenseStatus).find(
    (value) => value === status
  );
  const where: Prisma.expensesWhereInput = {
    AND: [
      scope,
      {
        ...(expenseStatus && { status: expenseStatus }),
        ...(type && /^[1-4]$/.test(type) && { expense_type_id: Number(type) }),
        ...(search && {
          OR: [
            { name: { contains: search } },
            { note: { contains: search } },
            { created_by: { contains: search } },
            ...(searchTypes.length
              ? [{ expense_type_id: { in: searchTypes } }]
              : [])
          ]
        })
      }
    ]
  };
  try {
    const [rows, summary, approved] = await PrismaDBClient.$transaction([
      PrismaDBClient.expenses.findMany({
        where,
        include: {
          branches: { select: { name: true } },
          users: { select: { name: true } }
        },
        orderBy: [{ updated_at: "desc" }, { id: "desc" }],
        skip: offset,
        take: listBatchSize
      }),
      PrismaDBClient.expenses.aggregate({
        where,
        _count: { _all: true },
        _sum: { amount: true }
      }),
      PrismaDBClient.expenses.aggregate({
        where: { AND: [where, { status: ExpenseStatus.APPROVED }] },
        _sum: { amount: true }
      })
    ]);
    return {
      status: 200,
      message: {
        rows,
        count: summary._count._all,
        total: Number(summary._sum.amount ?? 0),
        approved: Number(approved._sum.amount ?? 0)
      }
    };
  } catch (error) {
    logger.error(`Unable to load expense page: ${error}`);
    return { status: 500, message: MESSAGES.ERROR.EXPENSE.ALL };
  }
};

export const hardRemove = async (
  id: number,
  currentUser: AuthRequest["user"]
): Promise<IStatus> => {
  const scope = expenseScope(currentUser);
  if (!scope || !getCurrentRoleFlags(Number(currentUser?.role_id)).isAdmin) {
    return { status: 403, message: "Only an admin can delete expenses." };
  }
  const response = await ExpenseRepository.remove({ ...scope, work_day_id: null, id });
  return response
    ? { status: 200, message: MESSAGES.SUCCESS.EXPENSE.DELETE }
    : { status: 404, message: MESSAGES.ERROR.EXPENSE.DELETE };
};
