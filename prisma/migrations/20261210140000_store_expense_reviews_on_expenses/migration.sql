ALTER TABLE `expenses`
    ADD COLUMN `reviewed_by` VARCHAR(120) NULL,
    ADD COLUMN `reviewed_at` DATETIME(3) NULL,
    ADD COLUMN `rejection_reason` VARCHAR(500) NULL;

UPDATE `expenses` AS expense
INNER JOIN `expense_status_events` AS event
    ON event.id = (
        SELECT MAX(previous.id)
        FROM `expense_status_events` AS previous
        WHERE previous.expense_id = expense.id AND previous.status = expense.status
    )
SET expense.reviewed_by = event.actor,
    expense.reviewed_at = event.created_at,
    expense.rejection_reason = CASE WHEN event.status = 'REJECTED' THEN event.reason ELSE NULL END
WHERE expense.status IN ('APPROVED', 'REJECTED');
