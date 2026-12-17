ALTER TABLE subscription_payments ADD COLUMN plan_name VARCHAR(120) NULL;
CREATE TABLE pending_renewals (
 org_id INT NOT NULL PRIMARY KEY,
 payment_id INT NOT NULL UNIQUE,
 plan_id INT NOT NULL,
 starts_on DATE NOT NULL,
 terms JSON NOT NULL,
 INDEX pending_renewals_starts_on_idx (starts_on),
 CONSTRAINT pending_renewals_org_id_fkey FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT pending_renewals_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES subscription_payments(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT pending_renewals_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
