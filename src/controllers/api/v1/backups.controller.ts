import { Response } from "express";
import { promises as fs } from "node:fs";
import path from "node:path";
import { AuthRequest } from "../../../types/type";

const allowed = (val: unknown, values: string[]) =>
  typeof val === "string" && values.includes(val) ? val : "Unknown";
const timestamp = (v: unknown) =>
  typeof v === "string" && Number.isFinite(Date.parse(v))
    ? new Date(v).toISOString()
    : null;

export async function backups(req: AuthRequest, res: Response) {
  if (req.user?.role_id !== 1)
    return res.status(403).json({ info: "Access denied." });
  const dir = process.env.BACKUP_STATE_DIR;
  const enabled = process.env.BACKUP_ENABLED === "true";
  if (!dir && !enabled)
    return res.json({ info: { status: "Disabled", runs: [] } });
  if (!dir || !path.isAbsolute(dir))
    return res.status(503).json({ info: "Backup history unavailable." });
  try {
    const names = (await fs.readdir(dir))
      .filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f))
      .sort()
      .reverse()
      .slice(0, 30);
    const runs = await Promise.all(
      names.map(async (name) => {
        const row = JSON.parse(await fs.readFile(path.join(dir, name), "utf8"));
        return {
          started: timestamp(row.started),
          finished: timestamp(row.finished),
          status: allowed(row.status, ["Verified", "Failed", "Running"]),
          stage: allowed(row.stage, ["Archive", "Upload", "Complete"]),
          notice: allowed(row.notice, ["Sent", "Failed", "Pending"]),
          bytes: Number.isSafeInteger(row.bytes) ? row.bytes : null
        };
      })
    );
    const meta = enabled
      ? JSON.parse(await fs.readFile(path.join(dir, "worker.json"), "utf8"))
      : {};
    const seen = timestamp(meta.seen);
    const online = seen && Math.abs(Date.now() - Date.parse(seen)) < 180000;
    return res.json({
      info: {
        status: enabled ? (online ? "Active" : "Offline") : "Disabled",
        runs
      }
    });
  } catch {
    return res.status(503).json({ info: "Backup history unavailable." });
  }
}
