-- 删除收付款表中已废弃的 payee_name 列（收款方改由关联合同派生，账户户名由 acct_name 承载）：
-- 前置迁移：scripts/sql/20261219-deprecate-payee-name.sql

ALTER TABLE receipts DROP COLUMN payee_name;

ALTER TABLE payments DROP COLUMN payee_name;
