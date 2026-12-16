import { capacityError } from "./plan-access";
import { hasLoanHistory, protectLoanHistory } from "./loan-protection";
import * as BranchRepository from "../repository/branch.repository";
import CONSTANTS from "../config/constants";
const { MESSAGES } = CONSTANTS;
import { AuthRequest } from "../types/type";

type BranchInput = { name?: string; branch_code?: string | null };
const forbidden = { status: 403, message: "Access denied." };
const missing = { status: 404, message: "Branch not found." };
function fields(data: BranchInput) {
  if (
    typeof data?.name !== "string" ||
    !data.name.trim() ||
    (data.branch_code != null && typeof data.branch_code !== "string")
  )
    return;
  return { name: data.name.trim(), branch_code: data.branch_code };
}

export const create = async (data: BranchInput, actor: AuthRequest["user"]) => {
  if (actor?.role_id !== 2 || !actor.org_id) return forbidden;
  const input = fields(data);
  if (!input)
    return { status: 400, message: "Enter a valid branch name and code." };
  return protectLoanHistory(async tx => {
    const limit = await capacityError(tx, actor.org_id, "branch");
    if (limit) return limit;
    await tx.branches.create({ data: { ...input, org_id: actor.org_id, created_by: actor.email } });
    return { status: 200, message: MESSAGES.SUCCESS.BRANCH.CREATE };
  });
};

export const update = async (
  data: BranchInput,
  id: number,
  actor: AuthRequest["user"]
) => {
  if (actor?.role_id !== 2 || !actor.org_id) return forbidden;
  if (!Number.isSafeInteger(id) || id < 1) return missing;
  const input = fields(data);
  if (!input)
    return { status: 400, message: "Enter a valid branch name and code." };
  return protectLoanHistory(async (db) => {
    const result = await db.branches.updateMany({
      where: { id, org_id: actor.org_id },
      data: { ...input, updated_by: actor.email }
    });
    return result.count
      ? { status: 200, message: MESSAGES.SUCCESS.BRANCH.UPDATE }
      : missing;
  });
};

export const remove = async (branchId: number, actor: AuthRequest["user"]) => {
  if (actor?.role_id !== CONSTANTS.ROLE_ID.ADMIN_ID || !actor.org_id) {
    return { status: 403, message: "You can’t delete this branch." };
  }
  const scope = { id: branchId, org_id: actor.org_id };
  return protectLoanHistory(async (db) => {
    if (
      !(await db.branches.findFirst({ where: scope, select: { id: true } }))
    ) {
      return { status: 404, message: "Branch not found." };
    }
    if (await hasLoanHistory(db, { branch_id: branchId })) {
      return {
        status: 409,
        message: "This branch has loan history and can’t be deleted."
      };
    }
    // Legacy rows may have inconsistent branch links. Never cascade into another tenant.
    const foreign = { branch_id: branchId, org_id: { not: actor.org_id } };
    const select = { id: true };
    if (
      (await db.customers.findFirst({ where: foreign, select })) ||
      (await db.users.findFirst({ where: foreign, select })) ||
      (await db.groups.findFirst({ where: foreign, select })) ||
      (await db.expenses.findFirst({ where: foreign, select }))
    ) {
      return {
        status: 409,
        message:
          "Resolve invalid branch assignments before deleting this branch."
      };
    }
    await db.branches.delete({ where: scope });
    return { status: 200, message: MESSAGES.SUCCESS.BRANCH.DELETE };
  });
};

export const getAll = async (
  actor: AuthRequest["user"],
  requestedId?: number
) => {
  if (
    !actor?.org_id ||
    ![2, 3, 4].includes(actor.role_id) ||
    (actor.role_id !== 2 && !actor.branch_id)
  )
    return forbidden;
  const id = actor.role_id === 2 ? requestedId : actor.branch_id;
  if (
    requestedId !== undefined &&
    (!Number.isSafeInteger(requestedId) ||
      requestedId < 1 ||
      requestedId !== id)
  )
    return missing;
  const rows = await BranchRepository.getAll({
    where: { org_id: actor.org_id, id },
    orderBy: { updated_at: "desc" }
  });
  if (!rows) return { status: 500, message: MESSAGES.ERROR.BRANCH.ALL };
  return requestedId !== undefined && !rows.length
    ? missing
    : { status: 200, message: rows };
};
