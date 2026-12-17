ALTER TABLE `announcements`
  ADD COLUMN `team_only` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `expires_at` DATETIME(3) NULL;
