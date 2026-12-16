ALTER TABLE subscription_plans
  ADD COLUMN tier VARCHAR(24) NULL,
  ADD COLUMN yearly_price DECIMAL(10,2) NULL,
  ADD COLUMN branch_limit INT NULL,
  ADD COLUMN user_limit INT NULL,
  ADD UNIQUE INDEX subscription_plans_tier_key (tier);
