ALTER TABLE collections
  ADD COLUMN collector_id INT NULL,
  ADD COLUMN collection_branch_id INT NULL,
  ADD INDEX collections_collector_id_created_at_idx (collector_id, created_at),
  ADD INDEX collections_collection_branch_id_created_at_idx (collection_branch_id, created_at);

-- Settlement identity survives later employee and customer changes.
-- Include inactive and deleted users when detecting email reuse.
UPDATE collections c
JOIN loans l ON l.id = c.loan_id
JOIN customers cu ON cu.id = l.customer_id
LEFT JOIN work_days d ON d.id = c.work_day_id AND d.org_id = cu.org_id
LEFT JOIN (
  SELECT org_id, LOWER(TRIM(email)) AS address, MIN(id) AS employee
  FROM users WHERE org_id IS NOT NULL AND TRIM(email) <> ''
  GROUP BY org_id, LOWER(TRIM(email)) HAVING COUNT(*) = 1
) u ON u.org_id = cu.org_id AND u.address = LOWER(TRIM(c.created_by))
SET c.collector_id = COALESCE(d.employee_id, u.employee),
    c.collection_branch_id = COALESCE(d.branch_id, cu.branch_id)
WHERE c.collection_branch_id IS NULL;
