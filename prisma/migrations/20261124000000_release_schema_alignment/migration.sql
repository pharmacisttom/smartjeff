-- Complete the migration chain without changing authentication behavior or dropping data.
-- The schema has mapped these four models to lowercase names since the RBAC bridge.
-- Windows lower_case_table_names=1 already stores them that way; Linux case-sensitive
-- servers still have the original uppercase names from the sync-schema migration.
SET @smartop_case_sql = IF(
  @@lower_case_table_names = 0
  AND EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND CONVERT(TABLE_NAME USING utf8mb4) COLLATE utf8mb4_bin = 'Role'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND CONVERT(TABLE_NAME USING utf8mb4) COLLATE utf8mb4_bin = 'role'
  ),
  'RENAME TABLE `Role` TO `role`',
  'DO 0'
);
PREPARE smartop_case_stmt FROM @smartop_case_sql;
EXECUTE smartop_case_stmt;
DEALLOCATE PREPARE smartop_case_stmt;

SET @smartop_case_sql = IF(
  @@lower_case_table_names = 0
  AND EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND CONVERT(TABLE_NAME USING utf8mb4) COLLATE utf8mb4_bin = 'RolePermission'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND CONVERT(TABLE_NAME USING utf8mb4) COLLATE utf8mb4_bin = 'rolepermission'
  ),
  'RENAME TABLE `RolePermission` TO `rolepermission`',
  'DO 0'
);
PREPARE smartop_case_stmt FROM @smartop_case_sql;
EXECUTE smartop_case_stmt;
DEALLOCATE PREPARE smartop_case_stmt;

SET @smartop_case_sql = IF(
  @@lower_case_table_names = 0
  AND EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND CONVERT(TABLE_NAME USING utf8mb4) COLLATE utf8mb4_bin = 'ApprovalAuthority'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND CONVERT(TABLE_NAME USING utf8mb4) COLLATE utf8mb4_bin = 'approvalauthority'
  ),
  'RENAME TABLE `ApprovalAuthority` TO `approvalauthority`',
  'DO 0'
);
PREPARE smartop_case_stmt FROM @smartop_case_sql;
EXECUTE smartop_case_stmt;
DEALLOCATE PREPARE smartop_case_stmt;

SET @smartop_case_sql = IF(
  @@lower_case_table_names = 0
  AND EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND CONVERT(TABLE_NAME USING utf8mb4) COLLATE utf8mb4_bin = 'AccessRequest'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND CONVERT(TABLE_NAME USING utf8mb4) COLLATE utf8mb4_bin = 'accessrequest'
  ),
  'RENAME TABLE `AccessRequest` TO `accessrequest`',
  'DO 0'
);
PREPARE smartop_case_stmt FROM @smartop_case_sql;
EXECUTE smartop_case_stmt;
DEALLOCATE PREPARE smartop_case_stmt;

-- The legacy plaintext password storage column is not part of the approved
-- target schema. Migration 20261001000000_deprecate_plaintext_password runs
-- earlier in this chain and nullifies every value when the column exists.
-- This pending migration removes the empty column so fresh installations and
-- legacy databases without the column converge on the same structure.
--
-- Fail closed if a non-NULL value is found: never silently delete a password
-- value that somehow appeared after the deprecation migration. The deliberate
-- missing-table error below stops the migration BEFORE the DROP statement.
-- Resolve the physical table name: Linux lctn=0 must match `User` exactly,
-- while Windows lctn=1 stores the same table as `user`.
SET @smartop_password_table = (
  SELECT MAX(TABLE_NAME)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND LOWER(COLUMN_NAME) = 'password'
    AND (
      (@@lower_case_table_names = 0 AND BINARY TABLE_NAME = BINARY 'User')
      OR (@@lower_case_table_names <> 0 AND LOWER(TABLE_NAME) = 'user')
    )
);
SET @smartop_password_exists = IF(@smartop_password_table IS NULL, 0, 1);

SET @smartop_password_count_sql = IF(
  @smartop_password_exists > 0,
  CONCAT(
    'SELECT COUNT(*) INTO @smartop_password_nonnull FROM `',
    REPLACE(@smartop_password_table, '`', '``'),
    '` WHERE `password` IS NOT NULL'
  ),
  'SET @smartop_password_nonnull = 0'
);
PREPARE smartop_password_count_stmt FROM @smartop_password_count_sql;
EXECUTE smartop_password_count_stmt;
DEALLOCATE PREPARE smartop_password_count_stmt;

SET @smartop_password_sql = IF(
  @smartop_password_exists > 0 AND @smartop_password_nonnull > 0,
  'SELECT 1 FROM `__SMARTOP_ABORT_RC01_NONNULL_USER_PASSWORD__`',
  IF(
    @smartop_password_exists > 0,
    CONCAT(
      'ALTER TABLE `',
      REPLACE(@smartop_password_table, '`', '``'),
      '` DROP COLUMN `password`'
    ),
    'DO 0'
  )
);
PREPARE smartop_password_stmt FROM @smartop_password_sql;
EXECUTE smartop_password_stmt;
DEALLOCATE PREPARE smartop_password_stmt;

-- The model was present in application code but missing from the historical chain.
-- Existing reviewed baselines may already contain it. The post-migration schema gate
-- must reject an existing table with incompatible columns, indexes or foreign keys.
CREATE TABLE IF NOT EXISTS `PasswordHistory` (
  `id` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NOT NULL,
  `passwordHash` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `PasswordHistory_userId_createdAt_idx` (`userId`, `createdAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `PasswordHistory_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
