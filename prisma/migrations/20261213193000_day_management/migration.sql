-- AlterTable
ALTER TABLE `collections` ADD COLUMN `work_day_id` INTEGER NULL;

-- AlterTable
ALTER TABLE `expenses` ADD COLUMN `work_day_id` INTEGER NULL;

-- CreateTable
CREATE TABLE `day_settings` (
    `org_id` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`org_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_days` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `org_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `branch_name` VARCHAR(120) NOT NULL,
    `employee_id` INTEGER NOT NULL,
    `employee_name` VARCHAR(120) NOT NULL,
    `business_date` CHAR(10) NOT NULL,
    `status` ENUM('OPEN', 'SUBMITTED', 'APPROVED') NOT NULL DEFAULT 'OPEN',
    `open_employee` INTEGER NULL,
    `opening` DECIMAL(12, 2) NOT NULL,
    `submitted` DECIMAL(14, 2) NULL,
    `difference` DECIMAL(14, 2) NULL,
    `note` VARCHAR(500) NULL,
    `review_note` VARCHAR(500) NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ended_at` DATETIME(3) NULL,
    `approved_at` DATETIME(3) NULL,
    `approved_by` INTEGER NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `snapshot` JSON NULL,

    UNIQUE INDEX `work_days_open_employee_key`(`open_employee`),
    INDEX `work_days_org_id_branch_id_business_date_idx`(`org_id`, `branch_id`, `business_date`),
    INDEX `work_days_org_id_status_idx`(`org_id`, `status`),
    UNIQUE INDEX `work_days_org_id_employee_id_business_date_key`(`org_id`, `employee_id`, `business_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `collections_work_day_id_idx` ON `collections`(`work_day_id`);

-- CreateIndex
CREATE INDEX `expenses_work_day_id_idx` ON `expenses`(`work_day_id`);

