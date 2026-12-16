ALTER TABLE subscription_payments ADD COLUMN invoice_name VARCHAR(120) NULL;
UPDATE subscription_payments p JOIN organizations o ON o.id = p.org_id SET p.invoice_name = o.name WHERE p.invoice_name IS NULL;
CREATE TABLE subscription_refunds (
  id INT NOT NULL AUTO_INCREMENT,
  payment_id INT NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  request_id VARCHAR(32) NOT NULL,
  recorded_by VARCHAR(120) NOT NULL,
  refunded_on DATE NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE INDEX subscription_refunds_request_id_key (request_id),
  INDEX subscription_refunds_payment_id_idx (payment_id),
  INDEX subscription_refunds_refunded_on_idx (refunded_on),
  CONSTRAINT subscription_refunds_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES subscription_payments(id) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
