import session from 'express-session';
import { query } from './db.mjs';

/** 写入时随机触发过期会话清理的概率，避免常驻定时器影响进程退出 */
const CLEANUP_PROBABILITY = 0.02;

/** 从会话 Cookie 计算过期时间戳（毫秒）；缺失时回退到默认 TTL */
function expiresAtOf(sess, fallbackTtlMs) {
  const expires = sess?.cookie?.expires;
  const time =
    expires instanceof Date ? expires.getTime() : new Date(expires).getTime();
  return Number.isFinite(time) ? time : Date.now() + fallbackTtlMs;
}

/**
 * 基于 MySQL 的 express-session 存储：
 * - 会话可跨进程 / 服务重启共享，登出与失效在 destroy 后立即生效
 * - expires_at 存毫秒时间戳，避免数据库时区差异
 */
export class MySqlSessionStore extends session.Store {
  constructor(options = {}) {
    super();
    this.fallbackTtlMs = options.fallbackTtlMs ?? 1000 * 60 * 60 * 8;
  }

  get(sid, callback) {
    query('SELECT sess_json, expires_at FROM sessions WHERE sid = ? LIMIT 1', [
      sid,
    ])
      .then((rows) => {
        const row = rows[0];
        if (!row) {
          callback(null, null);
          return;
        }
        if (Number(row.expires_at) <= Date.now()) {
          query('DELETE FROM sessions WHERE sid = ?', [sid]).catch(() => {});
          callback(null, null);
          return;
        }
        try {
          callback(null, JSON.parse(row.sess_json));
        } catch {
          callback(null, null);
        }
      })
      .catch((error) => callback(error));
  }

  set(sid, sess, callback) {
    const json = JSON.stringify(sess);
    const expiresAt = expiresAtOf(sess, this.fallbackTtlMs);
    query(
      `INSERT INTO sessions (sid, sess_json, expires_at)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE sess_json = ?, expires_at = ?`,
      [sid, json, expiresAt, json, expiresAt],
    )
      .then(() => {
        this.cleanupExpired();
        callback?.(null);
      })
      .catch((error) => callback?.(error));
  }

  destroy(sid, callback) {
    query('DELETE FROM sessions WHERE sid = ?', [sid])
      .then(() => callback?.(null))
      .catch((error) => callback?.(error));
  }

  touch(sid, sess, callback) {
    query('UPDATE sessions SET expires_at = ? WHERE sid = ?', [
      expiresAtOf(sess, this.fallbackTtlMs),
      sid,
    ])
      .then(() => callback?.(null))
      .catch((error) => callback?.(error));
  }

  cleanupExpired() {
    if (Math.random() > CLEANUP_PROBABILITY) {
      return;
    }
    query('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]).catch(
      (error) => {
        console.error(
          '[session-store] cleanup expired sessions failed:',
          error.message,
        );
      },
    );
  }
}
