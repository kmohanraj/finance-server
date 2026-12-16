-- CreateTable
CREATE TABLE `recovery_events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `day_id` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `actor_id` INTEGER NOT NULL,
    `actor_name` VARCHAR(180) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `recovery_events_day_id_revision_key`(`day_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `recovery_events` ADD CONSTRAINT `recovery_events_day_id_fkey` FOREIGN KEY (`day_id`) REFERENCES `work_days`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

