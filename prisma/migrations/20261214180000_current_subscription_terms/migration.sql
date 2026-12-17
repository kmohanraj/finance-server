-- Keep only the terms currently assigned to each organization.
ALTER TABLE subscriptions ADD COLUMN plan_id INT, ADD COLUMN name VARCHAR(120),
  ADD COLUMN price DECIMAL(10,2), ADD COLUMN yearly_price DECIMAL(10,2),
  ADD COLUMN customer_limit INT, ADD COLUMN user_limit INT, ADD COLUMN branch_limit INT,
  ADD COLUMN features JSON;
UPDATE subscriptions s JOIN plan_versions v ON s.version_id=v.id
JOIN (SELECT version_id,
 MAX(CASE WHEN feature_code='customer_limit' THEN quota END) customers,
 MAX(CASE WHEN feature_code='branch_limit' THEN quota END) branches,
 MAX(CASE WHEN feature_code='user_limit' THEN quota END) users
 FROM plan_features GROUP BY version_id) lim ON lim.version_id=v.id
JOIN (SELECT pf.version_id, JSON_OBJECTAGG(pf.feature_code, JSON_EXTRACT(IF(pf.enabled,'true','false'),'$')) flags
 FROM plan_features pf JOIN features f ON f.code=pf.feature_code WHERE f.kind='FLAG'
 GROUP BY pf.version_id) settings ON settings.version_id=v.id
SET s.plan_id=v.plan_id, s.name=v.name, s.price=v.price, s.yearly_price=v.yearly_price,
 s.customer_limit=lim.customers, s.branch_limit=lim.branches, s.user_limit=lim.users, s.features=settings.flags;
ALTER TABLE subscriptions MODIFY plan_id INT NOT NULL, MODIFY name VARCHAR(120) NOT NULL,
 MODIFY price DECIMAL(10,2) NOT NULL, MODIFY features JSON NOT NULL,
 ADD CONSTRAINT subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE RESTRICT ON UPDATE CASCADE;
