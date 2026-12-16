CREATE TABLE `announcements` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `org_id` INTEGER NULL,
  `title` VARCHAR(120) NOT NULL,
  `message` TEXT NOT NULL,
  `created_by` INTEGER NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `withdrawn_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  INDEX `announcements_org_id_withdrawn_at_id_idx` (`org_id`, `withdrawn_at`, `id`),
  CONSTRAINT `announcements_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
