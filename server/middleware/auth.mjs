import {
  SESSION_ABSOLUTE_MAX_AGE_MS,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '../constants/session.mjs';
import { queryOne } from '../db.mjs';
import { isAdmin } from '../utils/permissions.mjs';

/** 会话校验默认取用的用户字段 */
const AUTH_USER_COLUMNS =
  'id, username, full_name, role, status, org_id, data_scope, token_version';

/** 销毁当前会话并清理会话 Cookie，供登录态失效场景统一收口 */
export function destroySession(req, res) {
  return new Promise((resolve) => {
    const clear = () => {
      res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
      resolve();
    };
    if (!req.session?.destroy) {
      clear();
      return;
    }
    req.session.destroy((error) => {
      if (error) {
        console.error('[auth] session destroy failed:', error);
      }
      clear();
    });
  });
}

/** 统一 401 响应信封 */
function sendUnauthorized(res, errorMessage) {
  res.status(401).send({
    success: false,
    data: { isLogin: false },
    errorCode: '401',
    errorMessage,
  });
}

/**
 * 校验当前会话并返回用户行；任一失效场景会销毁会话并直接响应 401，返回 null。
 * 供 requireAuth 与 /api/currentUser 共用，避免两处重复校验。
 */
export async function validateSession(req, res, columns = AUTH_USER_COLUMNS) {
  const userId = req.session?.userId;
  if (!userId) {
    sendUnauthorized(res, '请先登录！');
    return null;
  }

  const user = await queryOne(
    `SELECT ${columns} FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  if (user?.status !== 'active') {
    await destroySession(req, res);
    sendUnauthorized(res, '账号不存在或已停用');
    return null;
  }
  // token_version 变更（改密 / 管理员重置密码 / 账号状态变更）后，旧会话立即失效
  if (
    Number(req.session.tokenVersion ?? 0) !== Number(user.token_version ?? 0)
  ) {
    await destroySession(req, res);
    sendUnauthorized(res, '登录状态已变更，请重新登录');
    return null;
  }
  // 绝对登录时长上限：滚动续期只限制空闲时长，超过绝对上限仍需重新登录
  if (!req.session.loginAt) {
    req.session.loginAt = Date.now();
  }
  if (Date.now() - Number(req.session.loginAt) > SESSION_ABSOLUTE_MAX_AGE_MS) {
    await destroySession(req, res);
    sendUnauthorized(res, '登录已超时，请重新登录');
    return null;
  }
  return user;
}

/** 校验登录会话，并把当前用户挂到 req.currentUser */
export async function requireAuth(req, res, next) {
  try {
    const user = await validateSession(req, res);
    if (!user) {
      return;
    }
    req.currentUser = user;
    next();
  } catch (error) {
    next(error);
  }
}

/** 仅管理员可访问 */
export function requireAdmin(req, res, next) {
  if (!isAdmin(req.currentUser)) {
    res.status(403).send({
      success: false,
      data: null,
      errorCode: '403',
      errorMessage: '仅管理员可执行此操作',
    });
    return;
  }
  next();
}
