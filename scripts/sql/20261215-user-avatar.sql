-- 用户个人设置：支持上传自定义头像
-- avatar 保存相对上传根目录（sys_settings.upload_root）的路径，前端经 /api/account/avatar 鉴权读取
ALTER TABLE users
  ADD COLUMN avatar varchar(500) DEFAULT NULL COMMENT '头像相对路径（上传根目录下）' AFTER full_name;
