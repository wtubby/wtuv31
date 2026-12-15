-- 分包合同附件：补充 SUB 归属的文件模块字典
-- files 上传校验：host_scope=MAIN 模块不能指定分包合同，host_scope=SUB 模块必须指定分包合同
INSERT INTO file_modules (file_module, host_scope, host_table, dir_suffix, description)
SELECT 'sub_contract', 'SUB', 'sub_contracts', 'contract', '分包合同附件'
WHERE NOT EXISTS (
  SELECT 1 FROM file_modules WHERE file_module = 'sub_contract'
);
