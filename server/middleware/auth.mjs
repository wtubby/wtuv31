import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '../constants/session.mjs';
import { queryOne } from '../db.mjs';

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

/** 校验登录会话，并把当前用户挂到 req.currentUser */
export async function requireAuth(req, res, next) {
  try {
    const userId = req.session?.userId;
    if (!userId) {
      res.status(401).send({
        success: false,
        data: null,
        errorCode: '401',
        errorMessage: '请先登录！',
      });
      return;
    }

    const user = await queryOne(
      'SELECT id, username, full_name, role, status, org_id, data_scope, token_version FROM users WHERE id = ? LIMIT 1',
      [userId],
    );
    if (user?.status !== 'active') {
      await destroySession(req, res);
      res.status(401).send({
        success: false,
        data: null,
        errorCode: '401',
        errorMessage: '账号不存在或已停用',
      });
      return;
    }
    // token_version 变更（改密/管理员重置密码）后，旧会话立即失效
    if (
      Number(req.session.tokenVersion ?? 0) !== Number(user.token_version ?? 0)
    ) {
      await destroySession(req, res);
      res.status(401).send({
        success: false,
        data: null,
        errorCode: '401',
        errorMessage: '登录状态已变更，请重新登录',
      });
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
  if (req.currentUser?.role !== 'admin') {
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
