-- 移除文件备注功能：files.remarks 列已无业务使用（全表非空数据为 0），直接删除
ALTER TABLE files DROP COLUMN remarks;
