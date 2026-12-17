import { currentSettings } from "../../../services/application-settings";
import type { Response } from "express";
import moment from "moment-timezone";
import { PrismaDBClient as db } from "../../../app";
import CONSTANTS from "../../../config/constants";
import type { AuthRequest } from "../../../types/type";
import { activateDue } from "../../../services/renewal";

export async function list(req: AuthRequest, res: Response) {
  const user = req.user!;
  const superAdmin = user.role_id === CONSTANTS.ROLE_ID.SUPER_ID;
  const admin = user.role_id === CONSTANTS.ROLE_ID.ADMIN_ID;
  const visibility = superAdmin ? { team_only: false } : admin ? {
    OR: [{ org_id: user.org_id }, { org_id: null, team_only: false }]
  } : { org_id: user.org_id, team_only: true };
  if (!superAdmin && !user.org_id) return res.sendStatus(403);
  try {
    if (superAdmin) await activateDue(db);
    const { announcements, reminderDays, urgentDays, graceDays, retentionDays, cleanup, earlyRenewal } = (await currentSettings(db)).values;
    const [organizations, messages] = await Promise.all([
      superAdmin || admin ? db.organizations.findMany({
        where: { deleted_at: null, id: superAdmin ? undefined : user.org_id },
        select: { id: true, name: true, plan_end: true, status: true, renewal: { select: { starts_on: true } } },
        orderBy: { name: "asc" }
      }) : [],
      announcements ? db.announcements.findMany({
        where: { withdrawn_at: null, AND: [visibility, { OR: [{ expires_at: null }, { expires_at: { gt: new Date() } }] }] },
        select: { id: true, title: true, message: true, team_only: true, expires_at: true, created_at: true, org_id: true },
        orderBy: { id: "desc" }
      }) : []
    ]);
    const today = moment.tz("Asia/Kolkata").startOf("day");
    const reminders = organizations.flatMap(org => {
      if (org.status === "INACTIVE" || org.renewal || !org.plan_end) return [];
      const end = moment(org.plan_end).tz("Asia/Kolkata");
      const days = end.clone().startOf("day").diff(today, "days");
      if (days > reminderDays && org.status !== "EXPIRED") return [];
      return [{ id: org.id, name: org.name, end: end.format("YYYY-MM-DD"), days, expired: org.status === "EXPIRED" || days < 0, readOnly: org.status === "EXPIRED" || days < -graceDays }];
    }).sort((a,b) => a.days - b.days);
    return res.json({ info: { policy: { announcements, reminderDays, urgentDays, retentionDays, cleanup, earlyRenewal }, messages, reminders, organizations: superAdmin ? organizations.map(({id,name}) => ({id,name})) : [] } });
  } catch { return res.status(500).json({ info: "Could not load notifications." }); }
}

export async function publish(req: AuthRequest, res: Response) {
  const user = req.user!;
  const team_only = user.role_id === CONSTANTS.ROLE_ID.ADMIN_ID;
  const { title, message, audience, hours = 24 } = req.body ?? {};
  if (team_only && (!user.org_id || audience !== "team")) return res.sendStatus(403);
  if (![24, 72, 168].includes(hours)) return res.sendStatus(400);
  const expires_at = new Date(Date.now() + hours * 3600000);
  const org_id = team_only ? user.org_id : audience === "all" ? null : audience;
  if (typeof title !== "string" || !title.trim() || title.length > 120 ||
      typeof message !== "string" || !message.trim() || message.length > 2000 ||
      (org_id !== null && (!Number.isSafeInteger(org_id) || org_id <= 0)) || audience === null)
    return res.status(400).json({info: "Check the audience, title and message."});
  try {
    if (org_id && !await db.organizations.findFirst({ where: { id: org_id, deleted_at: null }, select: { id: true } }))
      return res.sendStatus(404);
    const policy = (await currentSettings(db)).values;
    if (!policy.announcements) return res.status(403).json({info:"Announcements are disabled."});
    const limit = team_only ? policy.teamLimit : policy.globalLimit;
    const created = await db.$transaction(async tx => {
      // One stable row per publishing scope, including the global Super Admin role.
      if (team_only) await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${org_id} FOR UPDATE`;
      else await tx.$queryRaw`SELECT id FROM roles WHERE id = ${CONSTANTS.ROLE_ID.SUPER_ID} FOR UPDATE`;
      const count = await tx.announcements.count({where:{ team_only, ...(team_only ? {org_id} : {}),
        withdrawn_at:null, OR:[{expires_at:null},{expires_at:{gt:new Date()}}] }});
      if (count >= limit) return false;
      await tx.announcements.create({data: { org_id, team_only, expires_at, title: title.trim(), message: message.trim(), created_by: user.user_id }});
      return true;
    }, {isolationLevel:"ReadCommitted"});
    if (!created) return res.status(409).json({info:"Active announcement limit reached. Withdraw a post or wait for one to expire."});
    return res.sendStatus(201);
  } catch { return res.sendStatus(500); }
}

export async function withdraw(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400);
  try {
    const user = req.user!;
    const team = user.role_id === CONSTANTS.ROLE_ID.ADMIN_ID;
    if (team && !user.org_id) return res.sendStatus(403);
    const result = await db.announcements.updateMany({
      where: { id, withdrawn_at: null, team_only: team, ...(team ? { org_id: user.org_id } : {}) },
      data: { withdrawn_at: new Date() }
    });
    if (!result.count) return res.sendStatus(404);
    return res.sendStatus(204);
  } catch { return res.sendStatus(500); }
}
