-- 修正银行账户台账中账号与开户银行填反的记录（bank_accounts id=9、17），
-- 并同步修正由其所带出的付款单历史快照（payments id=4、10、12、13、14）。
-- 收款单（receipts）使用的组织账户 id=8、16 数据正确，无需处理。

-- 1) 银行账户台账：四川省启明电力工程有限公司（id=9）
UPDATE bank_accounts
SET acct_no = '4402213009000052122',
    acct_bank = '中国工商银行成都石灰街支行',
    version = version + 1,
    updated_at = NOW()
WHERE id = 9
  AND acct_no = '中国工商银行成都石灰街支行'
  AND acct_bank = '4402213009000052122';

-- 2) 银行账户台账：宜宾川电电力建设工程有限公司（id=17）
UPDATE bank_accounts
SET acct_no = '88150120060092361',
    acct_bank = '宜宾农村商业银行',
    version = version + 1,
    updated_at = NOW()
WHERE id = 17
  AND acct_no = '宜宾农村商业银行'
  AND acct_bank = '88150120060092361';

-- 3) 付款单历史快照：启明（id=4、13、14）
UPDATE payments
SET acct_no = '4402213009000052122',
    acct_bank = '中国工商银行成都石灰街支行',
    version = version + 1,
    updated_at = NOW()
WHERE id IN (4, 13, 14)
  AND acct_no = '中国工商银行成都石灰街支行'
  AND acct_bank = '4402213009000052122';

-- 4) 付款单历史快照：川电（id=10、12）
UPDATE payments
SET acct_no = '88150120060092361',
    acct_bank = '宜宾农村商业银行',
    version = version + 1,
    updated_at = NOW()
WHERE id IN (10, 12)
  AND acct_no = '宜宾农村商业银行'
  AND acct_bank = '88150120060092361';
