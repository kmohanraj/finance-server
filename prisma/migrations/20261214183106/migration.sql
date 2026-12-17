/*
  Warnings:

  - You are about to drop the column `version_id` on the `subscription_payments` table. All the data in the column will be lost.
  - You are about to drop the column `revision` on the `subscription_plans` table. All the data in the column will be lost.
  - You are about to drop the column `version_id` on the `subscriptions` table. All the data in the column will be lost.
  - You are about to drop the `plan_features` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `plan_versions` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `subscription_audit_logs` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE `plan_features` DROP FOREIGN KEY `plan_features_feature_code_fkey`;

-- DropForeignKey
ALTER TABLE `plan_features` DROP FOREIGN KEY `plan_features_version_id_fkey`;

-- DropForeignKey
ALTER TABLE `plan_versions` DROP FOREIGN KEY `plan_versions_plan_id_fkey`;

-- DropForeignKey
ALTER TABLE `subscription_audit_logs` DROP FOREIGN KEY `subscription_audit_logs_plan_id_fkey`;

-- DropForeignKey
ALTER TABLE `subscription_payments` DROP FOREIGN KEY `subscription_payments_version_id_fkey`;

-- DropForeignKey
ALTER TABLE `subscriptions` DROP FOREIGN KEY `subscriptions_version_id_fkey`;

-- DropIndex
DROP INDEX `subscription_payments_version_id_fkey` ON `subscription_payments`;

-- DropIndex
DROP INDEX `subscriptions_version_id_fkey` ON `subscriptions`;

-- AlterTable
ALTER TABLE `subscription_payments` DROP COLUMN `version_id`;

-- AlterTable
ALTER TABLE `subscription_plans` DROP COLUMN `revision`;

-- AlterTable
ALTER TABLE `subscriptions` DROP COLUMN `version_id`;

-- DropTable
DROP TABLE `plan_features`;

-- DropTable
DROP TABLE `plan_versions`;

-- DropTable
DROP TABLE `subscription_audit_logs`;
