-- 会话持久化表：替换 express-session 默认内存 store，支持多进程/重启后会话保持
CREATE TABLE IF NOT EXISTS sessions (
  sid VARCHAR(128) NOT NULL PRIMARY KEY,
  sess_json MEDIUMTEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  KEY idx_sessions_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
