import { Router } from 'express';
import { query, queryOne } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { fail, parseId } from './http.mjs';
import {
  forbidden,
  isOrgInScope,
  requireModulePermission,
} from './permissions.mjs';

/**
 * 业务单据详情聚合路由工厂（收付款 / 发票共用）：
 * - GET /:id/detail 返回记录 + 按 lookups 顺序解析的关联数据
 * - GET /:id/logs 返回该记录的操作日志
 *
 * lookups: [{ key, sql, idOf(row, resolved) }]
 * - idOf 取关联主键，取不到或 sql 为空时该字段返回 null
 * - resolved 为已解析的关联数据（按 key 索引），供后续 lookup 链式取值
 */
export function createRecordDetailRouter({
  moduleKey,
  entityLabel,
  table,
  recordSql,
  lookups = [],
}) {
  const router = Router();
  const guard = [requireAuth, requireModulePermission(moduleKey)];

  router.get('/:id/detail', ...guard, async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, `${entityLabel}ID不合法`);
      return;
    }
    try {
      const row = await queryOne(recordSql, [id]);
      if (!row) {
        fail(res, `${entityLabel}不存在`, '404', 404);
        return;
      }
      if (!isOrgInScope(req.currentUser, row.org_id)) {
        forbidden(res, `无权访问该${entityLabel}数据`);
        return;
      }
      const resolved = {};
      for (const lookup of lookups) {
        const lookupId = lookup.idOf(row, resolved);
        const value =
          lookup.sql && lookupId
            ? await queryOne(lookup.sql, [lookupId])
            : null;
        resolved[lookup.key] = value ?? null;
      }
      res.send({ success: true, data: { ...row, ...resolved } });
    } catch (error) {
      console.error(`[${moduleKey}-detail] detail ${id} failed:`, error);
      fail(res, `获取${entityLabel}详情失败`, '500');
    }
  });

  router.get('/:id/logs', ...guard, async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, `${entityLabel}ID不合法`);
      return;
    }
    try {
      const record = await queryOne(
        `SELECT id, org_id FROM ${table} WHERE id = ? LIMIT 1`,
        [id],
      );
      if (!record) {
        fail(res, `${entityLabel}不存在`, '404', 404);
        return;
      }
      if (!isOrgInScope(req.currentUser, record.org_id)) {
        forbidden(res, `无权访问该${entityLabel}数据`);
        return;
      }
      const rows = await query(
        `SELECT l.id, l.org_id, l.module, l.record_id, l.record_label, l.action,
                l.operator_id, l.operator_name, l.changes, l.created_at
         FROM op_logs l
         WHERE l.module = ? AND l.record_id = ?
         ORDER BY l.id DESC
         LIMIT 200`,
        [moduleKey, id],
      );
      res.send({ success: true, data: rows });
    } catch (error) {
      console.error(`[${moduleKey}-detail] logs ${id} failed:`, error);
      fail(res, '获取操作日志失败', '500');
    }
  });

  return router;
}
