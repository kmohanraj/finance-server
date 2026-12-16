-- CreateTable
CREATE TABLE `audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `org_id` INTEGER NOT NULL,
    `branch_id` INTEGER NULL,
    `branch_name` VARCHAR(120) NULL,
    `customer_id` INTEGER NULL,
    `customer_name` VARCHAR(120) NULL,
    `customer_code` VARCHAR(120) NULL,
    `loan_id` INTEGER NULL,
    `loan_number` VARCHAR(120) NULL,
    `collection_id` INTEGER NULL,
    `expense_id` INTEGER NULL,
    `action` VARCHAR(48) NOT NULL,
    `actor_id` INTEGER NOT NULL,
    `actor_name` VARCHAR(180) NOT NULL,
    `actor_role` INTEGER NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `before_values` JSON NOT NULL,
    `after_values` JSON NOT NULL,
    `amount_delta` DECIMAL(16, 2) NULL,
    `approval_id` INTEGER NULL,
    `approved_by` INTEGER NULL,
    `approved_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_org_id_created_at_id_idx`(`org_id`, `created_at`, `id`),
    INDEX `audit_logs_org_id_branch_id_id_idx`(`org_id`, `branch_id`, `id`),
    INDEX `audit_logs_org_id_actor_id_id_idx`(`org_id`, `actor_id`, `id`),
    INDEX `audit_logs_org_id_loan_id_id_idx`(`org_id`, `loan_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `loan_cancellations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `org_id` INTEGER NOT NULL,
    `loan_id` INTEGER NOT NULL,
    `loan_version` DATETIME(3) NOT NULL,
    `requested_by` INTEGER NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `requested_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `decided_by` INTEGER NULL,
    `decided_at` DATETIME(3) NULL,

    INDEX `loan_cancellations_org_id_status_loan_id_idx`(`org_id`, `status`, `loan_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- Single statement triggers. No DELIMITER directives required.
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON audit_logs FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit entries are immutable';
CREATE TRIGGER audit_logs_no_delete BEFORE DELETE ON audit_logs FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit entries are immutable';
