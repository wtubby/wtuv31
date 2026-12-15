-- 发票识别（百度智能云增值税发票识别 OCR）相关系统设置
-- 仅在发票上传识别时使用 API 凭据，is_public 保持 0，不对外暴露

INSERT INTO sys_settings
  (setting_key, setting_value, value_type, label, description, is_public, sort_order, version, creator_id, created_at, updated_at)
VALUES
  ('ocr_api_key', NULL, 'string', '识别 API Key', '百度智能云增值税发票识别的 API Key，仅发票上传识别时使用', 0, 35, 0, NULL, NOW(), NOW()),
  ('ocr_secret_key', NULL, 'string', '识别 Secret Key', '百度智能云增值税发票识别的 Secret Key，与 API Key 配对使用（仅发票上传识别时使用）', 0, 36, 0, NULL, NOW(), NOW())
ON DUPLICATE KEY UPDATE
  label = VALUES(label),
  description = VALUES(description),
  sort_order = VALUES(sort_order);

UPDATE sys_settings
SET label = '启用发票识别',
    description = '开启后仅在发票上传时调用百度智能云 OCR 增值税发票识别'
WHERE setting_key = 'is_ocr_enabled';
