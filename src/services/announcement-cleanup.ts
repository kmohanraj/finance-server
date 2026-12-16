import { currentSettings } from "./application-settings";
import type { Prisma } from "@prisma/client";
import moment from "moment-timezone";
import logger from "../utils/logger";

export function cleanupWindow(now: Date, retentionDays = 7) {
  const run = moment.tz(now, "Asia/Kolkata").startOf("day").hour(2);
  if (run.isAfter(now)) run.subtract(1, "day");
  return {
    scheduled: run.toDate(),
    cutoff: run.clone().subtract(retentionDays, "days").toDate(),
    next: run.clone().add(1, "day").toDate()
  };
}

export function cleanAnnouncements(db: Pick<Prisma.TransactionClient, "announcements">, cutoff: Date) {
  // The first of expiry and withdrawal is when the announcement left inboxes.
  return db.announcements.deleteMany({
    where: { OR: [{ expires_at: { lte: cutoff } }, { withdrawn_at: { lte: cutoff } }] }
  });
}

export function startAnnouncementCleanup(db: Pick<Prisma.TransactionClient, "announcements" | "application_settings">) {
  async function run() {
    const { next } = cleanupWindow(new Date());
    let delay = next.getTime() - Date.now();
    try {
      const policy = (await currentSettings(db)).values;
      if (policy.cleanup) {
        const { scheduled, cutoff } = cleanupWindow(new Date(), policy.retentionDays);
        const { count } = await cleanAnnouncements(db, cutoff);
        logger.info("Announcement cleanup completed", { scheduled, cutoff, deleted: count });
      }
    } catch (error) {
      logger.error("Announcement cleanup failed", { cause: String(error) });
      delay = Math.min(delay, 15 * 60 * 1000);
    }
    setTimeout(run, Math.max(1000, Math.min(delay, next.getTime() - Date.now()))).unref();
  }
  // Catch up through the last 02:00 IST boundary after downtime.
  void run();
}
