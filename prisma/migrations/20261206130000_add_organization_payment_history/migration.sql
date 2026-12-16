CREATE TABLE `organization_payments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `org_id` INTEGER NOT NULL,
    `billing_cycle` ENUM('MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY') NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `paid_on` DATE NOT NULL,
    `period_start` DATE NOT NULL,
    `period_end` DATE NOT NULL,
    `payment_mode` ENUM('CASH', 'UPI', 'BANK') NOT NULL,
    `reference` VARCHAR(120) NULL,
    `request_id` VARCHAR(36) NOT NULL,
    `recorded_by` VARCHAR(120) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `organization_payments_org_id_request_id_key` (`org_id`, `request_id`),
    INDEX `organization_payments_org_id_paid_on_idx` (`org_id`, `paid_on`),
    PRIMARY KEY (`id`),
    CONSTRAINT `organization_payments_org_id_fkey`
      FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
