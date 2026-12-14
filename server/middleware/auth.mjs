import { queryOne } from '../db.mjs';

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
      'SELECT id, username, full_name, role, status, org_id, data_scope FROM users WHERE id = ? LIMIT 1',
      [userId],
    );
    if (!user || user.status !== 'active') {
      res.status(401).send({
        success: false,
        data: null,
        errorCode: '401',
        errorMessage: '账号不存在或已停用',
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
