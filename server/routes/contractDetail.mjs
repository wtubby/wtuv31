import { Router } from 'express';
import { query } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  forbidden,
  isOrgInScope,
  requireModulePermission,
} from '../utils/permissions.mjs';

const router = Router();

router.use(requireAuth);

function parseContractId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** 校验总包合同存在且在数据范围内 */
async function checkContractAccess(req, res, contractId) {
  const rows = await query(
    'SELECT id, org_id FROM main_contracts WHERE id = ? LIMIT 1',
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

/** 总包合同详情关联数量 GET /api/main/:id/relation-counts */
router.get(
  '/:id/relation-counts',
  requireModulePermission('main'),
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
      const countOf = async (table) => {
        const rows = await query(
          `SELECT COUNT(*) AS total FROM \`${table}\` WHERE main_contract_id = ?`,
          [id],
        );
        return Number(rows[0]?.total ?? 0);
      };
      const [sub, receive, out, bond, file] = await Promise.all([
        countOf('sub_contracts'),
        countOf('receipts'),
        countOf('invoice_out'),
        countOf('bonds'),
        countOf('files'),
      ]);
      res.send({
        success: true,
        data: { sub, receive, out, bond, file },
      });
    } catch (error) {
      console.error(`[main-detail] relation-counts ${id} failed:`, error);
      res.send({
        success: false,
        data: null,
        errorCode: '500',
        errorMessage: '获取关联数量失败',
      });
    }
  },
);

/** 总包合同操作日志 GET /api/main/:id/logs */
router.get('/:id/logs', requireModulePermission('main'), async (req, res) => {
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
       WHERE l.module = 'main' AND l.record_id = ?
       ORDER BY l.id DESC
       LIMIT 200`,
      [id],
    );
    res.send({ success: true, data: rows });
  } catch (error) {
    console.error(`[main-detail] logs ${id} failed:`, error);
    res.send({
      success: false,
      data: null,
      errorCode: '500',
      errorMessage: '获取操作日志失败',
    });
  }
});

export default router;
