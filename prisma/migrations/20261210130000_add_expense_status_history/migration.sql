CREATE TABLE `expense_status_events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `expense_id` INTEGER NOT NULL,
    `status` ENUM('APPROVED', 'PENDING', 'REJECTED') NOT NULL,
    `actor` VARCHAR(120) NOT NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `expense_status_events_expense_id_id_idx`(`expense_id`, `id`),
    PRIMARY KEY (`id`),
    CONSTRAINT `expense_status_events_expense_id_fkey` FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
