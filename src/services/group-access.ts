import { Prisma } from "@prisma/client";
import { AuthRequest } from "../types/type";
import { customerAccess } from "./customer-access";
import { getCurrentRoleFlags } from "../utils/util";

export function groupAccess(
  actor: AuthRequest["user"]
): Prisma.groupsWhereInput | undefined {
  if (!actor?.org_id || !actor.user_id) return;
  const { isAdmin, isManager, isEmployee } = getCurrentRoleFlags(actor.role_id);
  if (isAdmin) return { org_id: actor.org_id };
  if (isManager && actor.branch_id)
    return {
      org_id: actor.org_id,
      OR: [
        { branch_id: actor.branch_id },
        { branch_id: null, created_by: actor.email }
      ]
    };
  if (isEmployee && actor.branch_id)
    return { org_id: actor.org_id, branch_id: actor.branch_id };
}

export function groupMemberAccess(
  actor: AuthRequest["user"],
  groupId: number
): Prisma.group_membersWhereInput {
  const groups = groupAccess(actor);
  const customers = customerAccess(actor);
  return groups && customers && Number.isSafeInteger(groupId) && groupId > 0
    ? { group_id: groupId, groups, customers }
    : { id: 0 };
}
