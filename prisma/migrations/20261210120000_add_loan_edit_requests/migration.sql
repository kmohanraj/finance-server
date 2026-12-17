CREATE TABLE `loan_edit_requests` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `org_id` INTEGER NOT NULL,
    `loan_id` INTEGER NOT NULL,
    `collection_id` INTEGER NOT NULL DEFAULT 0,
    `requested_by` INTEGER NOT NULL,
    `requester_email` VARCHAR(120) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'USED') NOT NULL DEFAULT 'PENDING',
    `requested_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `decided_by` INTEGER NULL,
    `decided_at` DATETIME(3) NULL,
    INDEX `loan_edit_requests_org_id_loan_id_idx`(`org_id`, `loan_id`),
    UNIQUE INDEX `loan_edit_requests_loan_id_collection_id_requested_by_key`(`loan_id`, `collection_id`, `requested_by`),
    PRIMARY KEY (`id`),
    CONSTRAINT `loan_edit_requests_loan_id_fkey` FOREIGN KEY (`loan_id`) REFERENCES `loans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
