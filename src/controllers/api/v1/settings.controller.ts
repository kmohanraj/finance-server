import type { Response, NextFunction } from "express";
import { PrismaDBClient as db } from "../../../app";
import type { AuthRequest } from "../../../types/type";
import {
  currentSettings,
  defaults,
  publicSettings,
  validSettings,
  type Settings,
} from "../../../services/application-settings";

export async function branding(
  _req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    res.json({ info: publicSettings((await currentSettings(db)).values) });
  } catch (error) {
    next(error);
  }
}

export async function settings(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    if (req.method === "PUT") {
      const { revision, values } = req.body ?? {};
      if (!Number.isSafeInteger(revision) || !validSettings(values))
        return res
          .status(400)
          .json({ info: "Check the settings and reminder intervals." });
      const current = await currentSettings(db);
      if (revision !== current.revision)
        return res
          .status(409)
          .json({ info: "Settings changed. Reload before saving." });
      if (
        (Object.keys(defaults) as (keyof Settings)[]).some(
          (k) => values[k] !== current.values[k],
        )
      ) {
        await db.application_settings.create({
          data: {
            revision: revision + 1,
            values_json: values,
            changed_by: req.user!.user_id,
          },
        });
      }
    }
    const rows = await db.application_settings.findMany({
      orderBy: { revision: "desc" },
      take: 11,
    });
    const users = await db.users.findMany({
      where: { id: { in: rows.map((r) => r.changed_by) } },
      select: { id: true, name: true },
    });
    const history = rows.slice(0, 10).map((row, i) => {
      const before = {
        ...defaults,
        ...(rows[i + 1]?.values_json as Partial<Settings>),
      };
      const after = { ...defaults, ...(row.values_json as Partial<Settings>) };
      const keys = Object.keys(defaults) as (keyof Settings)[];
      return {
        revision: row.revision,
        at: row.changed_at,
        actor:
          users.find((u) => u.id === row.changed_by)?.name ??
          "User #" + row.changed_by,
        changes: keys
          .filter((k) => before[k] !== after[k])
          .map((key) => ({
            key,
            ...(key === "logo"
              ? {}
              : { before: before[key], after: after[key] }),
          })),
      };
    });
    return res.json({
      info: {
        revision: rows[0]?.revision ?? 0,
        values: { ...defaults, ...(rows[0]?.values_json as Partial<Settings>) },
        history,
      },
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002")
      return res
        .status(409)
        .json({ info: "Settings changed. Reload before saving." });
    next(error);
  }
}
