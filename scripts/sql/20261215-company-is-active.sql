-- 单位状态统一为 is_active（0/1，与 orgs.is_active 对齐）
ALTER TABLE company
  ADD COLUMN is_active tinyint(1) NOT NULL DEFAULT 1 COMMENT '启用状态：1=启用, 0=停用' AFTER remarks;

UPDATE company
SET is_active = CASE WHEN status = 'active' THEN 1 ELSE 0 END;

ALTER TABLE company
  DROP COLUMN status;
