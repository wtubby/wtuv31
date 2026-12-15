import { Router } from 'express';
import { query } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { visibleOrgId } from '../utils/permissions.mjs';

const router = Router();

router.use(requireAuth);

/** 各模块表单/筛选用的下拉选项 */
const OPTION_SQL = {
  orgs: "SELECT id AS value, name AS label FROM orgs WHERE is_active = 1 ORDER BY id ASC",
  companies:
    "SELECT id AS value, name AS label FROM company WHERE status = 'active' ORDER BY id ASC",
  'main-contracts':
    "SELECT mc.id AS value, mc.contract_name AS label, COALESCE(o.name, mc.org_name) AS org_name, COALESCE(mc.client_name, c.name) AS client_name FROM main_contracts mc LEFT JOIN orgs o ON o.id = mc.org_id LEFT JOIN company c ON c.id = mc.client_id ORDER BY mc.id DESC",
  'sub-contracts':
    'SELECT id AS value, contract_name AS label FROM sub_contracts ORDER BY id DESC',
  'file-modules':
    'SELECT file_module AS value, description AS label, host_scope FROM file_modules ORDER BY file_module ASC',
  'file-tags':
    'SELECT tag_key AS value, tag_name AS label FROM file_tags WHERE is_active = 1 ORDER BY sort_no ASC, tag_key ASC',
};

/** GET /api/options/org-accounts/:contractId —— 总包合同所属组织的正常状态收款账号 */
router.get('/org-accounts/:contractId', async (req, res) => {
  const contractId = Number(req.params.contractId);
  if (!Number.isInteger(contractId) || contractId <= 0) {
    res.send({
      success: false,
      data: null,
      errorCode: '400',
      errorMessage: '合同ID不合法',
    });
    return;
  }
  try {
    const scope = visibleOrgId(req.currentUser);
    const rows = await query(
      `SELECT ba.id AS value,
              CONCAT(ba.acct_name, ' ', ba.acct_no) AS label,
              ba.acct_name, ba.acct_no, ba.acct_bank
       FROM bank_accounts ba
       JOIN main_contracts mc ON mc.org_id = ba.org_id
       WHERE mc.id = ? AND ba.company_id IS NULL AND ba.status = 'active'
         ${scope !== null ? 'AND mc.org_id = ?' : ''}
       ORDER BY ba.is_default DESC, ba.id ASC`,
      scope !== null ? [contractId, scope] : [contractId],
    );
    res.send({ success: true, data: rows });
  } catch (error) {
    console.error(`[options] org-accounts ${contractId} failed:`, error);
    res.send({
      success: false,
      data: null,
      errorCode: '500',
      errorMessage: '获取组织收款账号失败',
    });
  }
});

/** GET /api/options/:key */
router.get('/:key', async (req, res) => {
  const sql = OPTION_SQL[req.params.key];
  if (!sql) {
    res.send({
      success: false,
      data: null,
      errorCode: '404',
      errorMessage: '未知的下拉选项类型',
    });
    return;
  }
  try {
    const scope = visibleOrgId(req.currentUser);
    let rows;
    if (req.params.key === 'main-contracts' && scope !== null) {
      rows = await query(
        `SELECT mc.id AS value, mc.contract_name AS label,
                COALESCE(o.name, mc.org_name) AS org_name,
                COALESCE(mc.client_name, c.name) AS client_name
         FROM main_contracts mc
         LEFT JOIN orgs o ON o.id = mc.org_id
         LEFT JOIN company c ON c.id = mc.client_id
         WHERE mc.org_id = ?
         ORDER BY mc.id DESC`,
        [scope],
      );
    } else if (req.params.key === 'sub-contracts' && scope !== null) {
      rows = await query(
        'SELECT id AS value, contract_name AS label FROM sub_contracts WHERE org_id = ? ORDER BY id DESC',
        [scope],
      );
    } else {
      rows = await query(sql);
    }
    res.send({ success: true, data: rows });
  } catch (error) {
    console.error(`[options] ${req.params.key} failed:`, error);
    res.send({
      success: false,
      data: null,
      errorCode: '500',
      errorMessage: '获取下拉选项失败',
    });
  }
});

export default router;
