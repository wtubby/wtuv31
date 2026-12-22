-- 担保（保函）续登记链路扩展：
-- 1) bonds.bond_no 保函/保单编号（仅保函，续保时随新单重新填写）
-- 2) bonds.renewed_from_id 续保来源记录（续开新单时指向被替换的原担保记录，原记录置为 replaced）
--    ON DELETE RESTRICT：被续保记录不允许被直接删除，保护续保链完整
ALTER TABLE bonds
  ADD COLUMN bond_no VARCHAR(64) NULL COMMENT '保函/保单编号（仅保函）' AFTER issuer,
  ADD COLUMN renewed_from_id INT NULL COMMENT '续保来源担保ID（续开新单时指向被替换的原担保记录）' AFTER status,
  ADD KEY idx_bond_renewed_from (renewed_from_id),
  ADD CONSTRAINT fk_bond_renewed_from FOREIGN KEY (renewed_from_id) REFERENCES bonds (id) ON DELETE RESTRICT ON UPDATE RESTRICT;
