-- 组织管理补充工商与联系信息字段（与单位管理 company 对齐）
ALTER TABLE orgs
  ADD COLUMN legal_person varchar(50) NULL COMMENT '法定代表人' AFTER credit_code,
  ADD COLUMN reg_capital decimal(15,2) NULL COMMENT '注册资金' AFTER legal_person,
  ADD COLUMN establish_date date NULL COMMENT '成立时间' AFTER reg_capital,
  ADD COLUMN address varchar(500) NULL COMMENT '地址' AFTER establish_date,
  ADD COLUMN remarks varchar(500) NULL COMMENT '备注' AFTER address;
