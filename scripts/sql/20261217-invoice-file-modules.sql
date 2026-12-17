-- 发票附件文件模块：废弃旧 invoice 模块，拆分 invoice_out / invoice_in
-- invoice_out：销项发票附件，挂总包合同；invoice_in：进项发票附件，必须挂分包合同
-- files.file_module 外键引用 file_modules，旧 invoice 模块仅在无关联文件时删除

DELETE fm FROM file_modules fm
LEFT JOIN files f ON f.file_module = fm.file_module
WHERE fm.file_module = 'invoice' AND f.id IS NULL;

INSERT INTO file_modules (file_module, host_scope, host_table, dir_suffix, description)
VALUES
  ('invoice_out', 'MAIN', 'main_contracts', 'invoice_out', '销项发票附件'),
  ('invoice_in', 'SUB', 'sub_contracts', 'invoice_in', '进项发票附件')
ON DUPLICATE KEY UPDATE
  host_scope = VALUES(host_scope),
  host_table = VALUES(host_table),
  dir_suffix = VALUES(dir_suffix),
  description = VALUES(description);
