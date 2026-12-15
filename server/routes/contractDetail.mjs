import { Router } from 'express';
import { query } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  forbidden,
  isOrgInScope,
  requireModulePermission,
} from '../utils/permissions.mjs';

function parseContractId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * 合同详情聚合路由工厂（总包 / 分包共用）：
 * - GET /:id/relation-counts 统计关联业务数量
 * - GET /:id/logs 查询该合同操作日志（op_logs.module 与 moduleKey 一致）
 *
 * @param {object} options
 * @param {string} options.moduleKey 模块标识与权限 key（main / sub）
 * @param {string} options.table 合同表名
 * @param {Record<string, { table: string, column: string }>} options.counts 关联计数配置
 */
function createContractDetailRouter({ moduleKey, table, counts }) {
  const router = Router();
  router.use(requireAuth);

  /** 校验合同存在且在当前用户数据范围内 */
  async function checkContractAccess(req, res, contractId) {
    const rows = await query(
      `SELECT id, org_id FROM \`${table}\` WHERE id = ? LIMIT 1`,
      [contractId],
    );
    if (!rows.length) {
      res.status(404).send({
        success: false,
        data: null,
        errorCode: '404',
        errorMessage: '合同不存在',
      });
      return false;
    }
    if (!isOrgInScope(req.currentUser, rows[0].org_id)) {
      forbidden(res, '无权访问该合同数据');
      return false;
    }
    return true;
  }

  /** 合同详情关联数量 */
  router.get(
    '/:id/relation-counts',
    requireModulePermission(moduleKey),
    async (req, res) => {
      const id = parseContractId(req.params.id);
      if (!id) {
        res.send({
          success: false,
          data: null,
          errorCode: '400',
          errorMessage: '合同ID不合法',
        });
        return;
      }
      try {
        if (!(await checkContractAccess(req, res, id))) return;
        const entries = await Promise.all(
          Object.entries(counts).map(async ([alias, target]) => {
            const rows = await query(
              `SELECT COUNT(*) AS total FROM \`${target.table}\` WHERE \`${target.column}\` = ?`,
              [id],
            );
            return [alias, Number(rows[0]?.total ?? 0)];
          }),
        );
        res.send({
          success: true,
          data: Object.fromEntries(entries),
        });
      } catch (error) {
        console.error(`[${moduleKey}-detail] relation-counts ${id} failed:`, error);
        res.send({
          success: false,
          data: null,
          errorCode: '500',
          errorMessage: '获取关联数量失败',
        });
      }
    },
  );

  /** 合同操作日志 */
  router.get(
    '/:id/logs',
    requireModulePermission(moduleKey),
    async (req, res) => {
      const id = parseContractId(req.params.id);
      if (!id) {
        res.send({
          success: false,
          data: null,
          errorCode: '400',
          errorMessage: '合同ID不合法',
        });
        return;
      }
      try {
        if (!(await checkContractAccess(req, res, id))) return;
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
        res.send({
          success: false,
          data: null,
          errorCode: '500',
          errorMessage: '获取操作日志失败',
        });
      }
    },
  );

  return router;
}

/** 总包合同详情 /api/main */
const mainContractDetailRouter = createContractDetailRouter({
  moduleKey: 'main',
  table: 'main_contracts',
  counts: {
    sub: { table: 'sub_contracts', column: 'main_contract_id' },
    receive: { table: 'receipts', column: 'main_contract_id' },
    out: { table: 'invoice_out', column: 'main_contract_id' },
    bond: { table: 'bonds', column: 'main_contract_id' },
    file: { table: 'files', column: 'main_contract_id' },
  },
});

/** 分包合同详情 /api/sub */
const subContractDetailRouter = createContractDetailRouter({
  moduleKey: 'sub',
  table: 'sub_contracts',
  counts: {
    pay: { table: 'payments', column: 'sub_contract_id' },
    in: { table: 'invoice_in', column: 'sub_contract_id' },
    bond: { table: 'bonds', column: 'sub_contract_id' },
    file: { table: 'files', column: 'sub_contract_id' },
  },
});

export { mainContractDetailRouter, subContractDetailRouter };
export default mainContractDetailRouter;
