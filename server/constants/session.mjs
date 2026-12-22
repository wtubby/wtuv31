/** 会话 Cookie 名称与基础选项（会话中间件与登出清理共用，避免清理时选项漂移） */
export const SESSION_COOKIE_NAME = 'wtu.sid';

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
};

export const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 8;
