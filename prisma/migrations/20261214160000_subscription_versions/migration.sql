RENAME TABLE organization_payments TO subscription_payments;
-- AlterTable
ALTER TABLE `subscription_payments` ADD COLUMN `version_id` INTEGER NULL;

-- AlterTable
ALTER TABLE `subscription_plans` ADD COLUMN `active` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `revision` INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE `plan_versions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(250) NULL,
    `active` BOOLEAN NOT NULL,
    `price` DECIMAL(10, 2) NOT NULL,
    `yearly_price` DECIMAL(10, 2) NULL,
    `published_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `published_by` VARCHAR(120) NOT NULL,

    UNIQUE INDEX `plan_versions_plan_id_revision_key`(`plan_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `features` (
    `code` VARCHAR(32) NOT NULL,
    `label` VARCHAR(80) NOT NULL,
    `kind` VARCHAR(12) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `plan_features` (
    `version_id` INTEGER NOT NULL,
    `feature_code` VARCHAR(32) NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `quota` INTEGER NULL,

    PRIMARY KEY (`version_id`, `feature_code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `subscriptions` (
    `org_id` INTEGER NOT NULL,
    `version_id` INTEGER NOT NULL,
    `billing_cycle` ENUM('MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY') NULL,
    `plan_start` DATETIME(3) NULL,
    `plan_end` DATETIME(3) NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'EXPIRED') NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`org_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `subscription_audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `org_id` INTEGER NULL,
    `action` VARCHAR(40) NOT NULL,
    `actor` VARCHAR(120) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `before_data` JSON NULL,
    `after_data` JSON NOT NULL,

    INDEX `subscription_audit_logs_plan_id_id_idx`(`plan_id`, `id`),
    INDEX `subscription_audit_logs_org_id_id_idx`(`org_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `subscription_payments` ADD CONSTRAINT `subscription_payments_version_id_fkey` FOREIGN KEY (`version_id`) REFERENCES `plan_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_versions` ADD CONSTRAINT `plan_versions_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `subscription_plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_features` ADD CONSTRAINT `plan_features_version_id_fkey` FOREIGN KEY (`version_id`) REFERENCES `plan_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_features` ADD CONSTRAINT `plan_features_feature_code_fkey` FOREIGN KEY (`feature_code`) REFERENCES `features`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_version_id_fkey` FOREIGN KEY (`version_id`) REFERENCES `plan_versions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_audit_logs` ADD CONSTRAINT `subscription_audit_logs_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `subscription_plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Snapshot the current catalog. Original payment versions cannot be inferred.
START TRANSACTION;
INSERT INTO features (code,label,kind) VALUES
('customers','Customer management','CORE'),('loans','Multiple loans','CORE'),
('roles','Role management','CORE'),('approvals','Admin approval workflow','CORE'),
('daily','Daily collections','FLAG'),('weekly','Weekly collections','FLAG'),
('monthly','Monthly collections','FLAG'),('expenses','Expense management','FLAG'),
('map','Customer map view','FLAG'),('reports','Standard reports','FLAG'),
('employeeReports','Employee collection reports','FLAG'),('branchReports','Consolidated branch reports','FLAG'),
('portfolio','Portfolio summary','FLAG'),('receipts','WhatsApp receipts','FLAG'),
('settlement','Daily settlement','FLAG'),('recovery','Shortage recovery','FLAG'),
('auditExport','Audit log export','FLAG'),('customer_limit','Maximum customers','LIMIT'),
('branch_limit','Maximum branches','LIMIT'),('user_limit','Maximum users','LIMIT');

INSERT INTO plan_versions (plan_id,revision,name,description,active,price,yearly_price,published_by)
SELECT id,revision,name,description,active,price,yearly_price,'migration' FROM subscription_plans;

INSERT INTO plan_features (version_id,feature_code,enabled,quota)
SELECT v.id, f.code,
CASE WHEN f.kind <> 'FLAG' THEN TRUE
 WHEN JSON_EXTRACT(p.features, CONCAT('$.',f.code)) IS NOT NULL
 THEN JSON_UNQUOTE(JSON_EXTRACT(p.features, CONCAT('$.',f.code)))='true'
 WHEN f.code IN ('map','portfolio','employeeReports','settlement') THEN COALESCE(p.tier <> 'BASIC',TRUE)
 WHEN f.code IN ('branchReports','recovery','auditExport') THEN COALESCE(p.tier IN ('PREMIUM','ENTERPRISE'),TRUE)
 ELSE TRUE END,
CASE f.code WHEN 'customer_limit' THEN p.customer_limit WHEN 'user_limit' THEN p.user_limit WHEN 'branch_limit' THEN p.branch_limit END
FROM plan_versions v JOIN subscription_plans p ON p.id=v.plan_id CROSS JOIN features f;

INSERT INTO subscriptions (org_id,version_id,billing_cycle,plan_start,plan_end,status,updated_at)
SELECT o.id,v.id,o.billing_cycle,o.plan_start,o.plan_end,o.status,o.updated_at
FROM organizations o JOIN plan_versions v ON v.plan_id=o.subscription_plan_id AND v.revision=1;

INSERT INTO subscription_audit_logs (plan_id,action,actor,after_data)
SELECT plan_id,'IMPORTED','migration',JSON_OBJECT('revision',revision,'version_id',id,'name',name,'price',price,'yearly_price',yearly_price)
FROM plan_versions;
COMMIT;
