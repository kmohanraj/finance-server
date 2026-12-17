CREATE TABLE `application_settings` (
  `revision` INTEGER NOT NULL PRIMARY KEY,
  `values_json` JSON NOT NULL,
  `changed_by` INTEGER NOT NULL,
  `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE TABLE `login_limits` (
  `user_id` INTEGER NOT NULL PRIMARY KEY,
  `failures` INTEGER NOT NULL DEFAULT 0,
  `locked_until` DATETIME(3) NULL
);
