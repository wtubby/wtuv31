-- 收付款记录废弃 payee_name（收款方名称）：
-- 1) 收款方改由关联合同对手方派生：收款=总包合同承包单位（我方组织），付款=分包合同分包/供应单位；
-- 2) payee_name 列保留为历史只读兼容（改为可空，新记录不再写入，后续确认无依赖后再 DROP）；
-- 3) 仅对「已登记账户信息（账号或开户银行）但账户名为空」的历史记录回填 acct_name = payee_name；
--    无账户信息的记录（现金 / 批量代付班组等）不回填，避免把合同对方名误写成账户户名。

UPDATE receipts
SET acct_name = payee_name
WHERE (acct_name IS NULL OR acct_name = '')
  AND payee_name IS NOT NULL
  AND payee_name <> ''
  AND (
    (acct_no IS NOT NULL AND acct_no <> '')
    OR (acct_bank IS NOT NULL AND acct_bank <> '')
  );

UPDATE payments
SET acct_name = payee_name
WHERE (acct_name IS NULL OR acct_name = '')
  AND payee_name IS NOT NULL
  AND payee_name <> ''
  AND (
    (acct_no IS NOT NULL AND acct_no <> '')
    OR (acct_bank IS NOT NULL AND acct_bank <> '')
  );

ALTER TABLE receipts MODIFY COLUMN payee_name varchar(200) NULL;

ALTER TABLE payments MODIFY COLUMN payee_name varchar(200) NULL;
