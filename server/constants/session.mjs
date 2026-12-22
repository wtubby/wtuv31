/** 会话 Cookie 名称与基础选项（会话中间件与登出清理共用，避免清理时选项漂移） */
export const SESSION_COOKIE_NAME = 'wtu.sid';

const IS_PROD = process.env.NODE_ENV === 'production';

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  // 生产环境仅通过 HTTPS 发送会话 Cookie；本地开发/测试关闭
  secure: IS_PROD,
};

/** 空闲超时：每次响应滑动续期（连续 8 小时无操作才过期） */
export const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 8;

/** 绝对上限：无论是否活跃，登录满 24 小时必须重新登录 */
export const SESSION_ABSOLUTE_MAX_AGE_MS = 1000 * 60 * 60 * 24;
