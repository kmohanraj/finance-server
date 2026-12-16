-- AlterTable
ALTER TABLE `organizations` ADD COLUMN `billing_cycle` ENUM('MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY') NULL;
