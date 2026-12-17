import { Prisma } from "@prisma/client";
import { AuthRequest } from "../types/type";
import { getCurrentRoleFlags } from "../utils/util";

export function customerAccess(
  actor: AuthRequest["user"]
): Prisma.customersWhereInput | undefined {
  if (!actor?.org_id || !actor.user_id) return;
  const { isAdmin, isManager, isEmployee } = getCurrentRoleFlags(actor.role_id);
  const scope = {
    org_id: actor.org_id,
    branches: { is: { org_id: actor.org_id } },
    deleted_at: null
  };
  if (isAdmin) return scope;
  if (isManager && actor.branch_id)
    return { ...scope, branch_id: actor.branch_id };
  if (isEmployee && actor.branch_id)
    return {
      ...scope,
      branch_id: actor.branch_id,
      assignee_user_id: actor.user_id
    };
}
