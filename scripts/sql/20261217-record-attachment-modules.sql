-- 统一业务单据附件文件模块：
-- 1) contract 更名为 main_contract（总包合同新建/编辑表单附件复用）
-- 2) 新增收款 receipt / 付款 payment / 担保 bond 模块（担保上下游共用 BOTH）

UPDATE file_modules fm
LEFT JOIN files f ON f.file_module = 'contract'
SET fm.file_module = 'main_contract'
WHERE fm.file_module = 'contract' AND f.id IS NULL;

INSERT INTO file_modules (file_module, host_scope, host_table, dir_suffix, description)
VALUES
  ('receipt', 'MAIN', 'main_contracts', 'receipt', '收款附件'),
  ('payment', 'SUB', 'sub_contracts', 'payment', '付款附件'),
  ('bond', 'BOTH', 'bonds', 'bond', '担保附件')
ON DUPLICATE KEY UPDATE
  host_scope = VALUES(host_scope),
  host_table = VALUES(host_table),
  dir_suffix = VALUES(dir_suffix),
  description = VALUES(description);
