import { Router } from 'express';
import { pool } from '../db.mjs';
import { requireAdmin, requireAuth } from '../middleware/auth.mjs';
import { escapeLikeKeyword } from '../utils/normalize.mjs';

const router = Router();

// 操作日志仅管理员可查看（只读，不提供修改/删除）
router.use(requireAuth, requireAdmin);

/** 操作日志列表 GET /api/logs */
router.get('/', async (req, res) => {
  try {
    const current = Math.max(Number.parseInt(req.query.current, 10) || 1, 1);
    const pageSize = Math.min(
      Math.max(Number.parseInt(req.query.pageSize, 10) || 10, 1),
      100,
    );
    const {
      module,
      action,
      keyword,
      start_date: startDate,
      end_date: endDate,
    } = req.query;

    const where = [];
    const params = [];
    if (module) {
      where.push('l.module = ?');
      params.push(String(module));
    }
    if (action) {
      where.push('l.action = ?');
      params.push(String(action));
    }
    if (keyword) {
      where.push(
        '(l.record_label LIKE ? OR l.operator_name LIKE ? OR l.record_id = ?)',
      );
      const kw = escapeLikeKeyword(keyword);
      params.push(kw, kw, Number(keyword) || 0);
    }
    if (startDate) {
      where.push('l.created_at >= ?');
      params.push(`${String(startDate)} 00:00:00`);
    }
    if (endDate) {
      where.push('l.created_at <= ?');
      params.push(`${String(endDate)} 23:59:59`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total FROM op_logs l ${whereSql}`,
      params,
    );
    const [rows] = await pool.query(
      `SELECT l.id, l.org_id, l.module, l.record_id, l.record_label, l.action,
              l.operator_id, l.operator_name, l.changes, l.created_at
       FROM op_logs l ${whereSql}
       ORDER BY l.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, (current - 1) * pageSize],
    );

    res.send({
      success: true,
      data: rows,
      total: Number(countRow?.total ?? 0),
    });
  } catch (error) {
    console.error('[log] list failed:', error);
    res.send({
      success: false,
      data: null,
      errorCode: '500',
      errorMessage: '查询操作日志失败',
    });
  }
});

export default router;
