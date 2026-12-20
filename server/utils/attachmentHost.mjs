import { query } from '../db.mjs';
import { getModulePermissions, MODULE_LABELS } from './permissions.mjs';

/** 业务错误（与 files.mjs 的 bizError 结构保持一致） */
export function attachmentError(
  errorMessage,
  errorCode = '400',
  httpStatus = 200,
) {
  const error = new Error(errorMessage);
  error.isBiz = true;
  error.errorCode = errorCode;
  error.httpStatus = httpStatus;
  return error;
}

/**
 * 业务单据附件配置：biz 与 CRUD moduleKey 一致，
 * fileModule 对应 file_modules.file_module。
 */
export const RECORD_BIZ_CONFIG = {
  main: {
    moduleKey: 'main',
    fileModule: 'main_contract',
    table: 'main_contracts',
    label: '总包合同',
  },
  sub: {
    moduleKey: 'sub',
    fileModule: 'sub_contract',
    table: 'sub_contracts',
    label: '分包合同',
  },
  receive: {
    moduleKey: 'receive',
    fileModule: 'receipt',
    table: 'receipts',
    label: '收款',
  },
  pay: {
    moduleKey: 'pay',
    fileModule: 'payment',
    table: 'payments',
    label: '付款',
  },
  bond: {
    moduleKey: 'bond',
    fileModule: 'bond',
    table: 'bonds',
    label: '担保',
  },
  in: {
    moduleKey: 'in',
    fileModule: 'invoice_in',
    table: 'invoice_in',
    label: '进项发票',
  },
  out: {
    moduleKey: 'out',
    fileModule: 'invoice_out',
    table: 'invoice_out',
    label: '销项发票',
  },
};

/** file_module → biz（用于按文件反查业务模块权限） */
export const FILE_MODULE_TO_BIZ = Object.fromEntries(
  Object.entries(RECORD_BIZ_CONFIG).map(([biz, config]) => [
    config.fileModule,
    biz,
  ]),
);

async function execRows(executor, sql, params = []) {
  if (executor && typeof executor.query === 'function') {
    const [rows] = await executor.query(sql, params);
    return rows;
  }
  return query(sql, params);
}

/**
 * 解析业务记录对应的附件宿主字段：
 * - main_contract_id / sub_contract_id / org_id 均以合同表为准（满足 files 外键）
 * - 进项发票、付款、下游担保由子合同反查总包合同
 */
export async function resolveAttachmentHost(
  biz,
  recordId,
  { executor = null, record = null } = {},
) {
  const config = RECORD_BIZ_CONFIG[biz];
  if (!config) {
    throw attachmentError(`未知的业务类型：${biz}`);
  }
  const rows = record
    ? [record]
    : await execRows(
        executor,
        `SELECT * FROM \`${config.table}\` WHERE id = ? LIMIT 1`,
        [recordId],
      );
  const row = rows[0];
  if (!row) {
    throw attachmentError(`${config.label}不存在或已被删除`, '404', 404);
  }

  let mainContractId = null;
  let subContractId = null;
  switch (biz) {
    case 'main':
      mainContractId = Number(row.id);
      break;
    case 'sub':
      mainContractId =
        row.main_contract_id !== null && row.main_contract_id !== undefined
          ? Number(row.main_contract_id)
          : null;
      subContractId = Number(row.id);
      break;
    case 'receive':
    case 'out':
      mainContractId =
        row.main_contract_id !== null && row.main_contract_id !== undefined
          ? Number(row.main_contract_id)
          : null;
      break;
    case 'pay':
    case 'in':
      subContractId =
        row.sub_contract_id !== null && row.sub_contract_id !== undefined
          ? Number(row.sub_contract_id)
          : null;
      break;
    case 'bond':
      if (row.main_contract_id !== null && row.main_contract_id !== undefined) {
        mainContractId = Number(row.main_contract_id);
        subContractId =
          row.sub_contract_id !== null && row.sub_contract_id !== undefined
            ? Number(row.sub_contract_id)
            : null;
      } else if (
        row.sub_contract_id !== null &&
        row.sub_contract_id !== undefined
      ) {
        subContractId = Number(row.sub_contract_id);
      }
      break;
    default:
      break;
  }

  if (subContractId !== null) {
    const subRows = await execRows(
      executor,
      'SELECT id, org_id, main_contract_id FROM sub_contracts WHERE id = ? LIMIT 1',
      [subContractId],
    );
    const sub = subRows[0];
    if (!sub) throw attachmentError('关联分包合同不存在');
    if (
      mainContractId !== null &&
      Number(sub.main_contract_id) !== mainContractId
    ) {
      throw attachmentError('分包合同不属于所选总包合同');
    }
    if (mainContractId === null) {
      mainContractId = Number(sub.main_contract_id);
    }
  }

  if (mainContractId === null) {
    throw attachmentError(`${config.label}未关联合同，无法关联附件`);
  }
  const mainRows = await execRows(
    executor,
    'SELECT id, org_id FROM main_contracts WHERE id = ? LIMIT 1',
    [mainContractId],
  );
  const main = mainRows[0];
  if (!main) throw attachmentError('关联总包合同不存在');

  if (subContractId !== null) {
    const subRows = await execRows(
      executor,
      'SELECT id, org_id FROM sub_contracts WHERE id = ? LIMIT 1',
      [subContractId],
    );
    const sub = subRows[0];
    if (!sub || Number(sub.org_id) !== Number(main.org_id)) {
      throw attachmentError('关联分包合同不属于该总包合同');
    }
  }

  return {
    record: row,
    biz,
    moduleKey: config.moduleKey,
    fileModule: config.fileModule,
    label: config.label,
    mainContractId,
    subContractId,
    orgId: Number(main.org_id),
  };
}

/** 校验当前用户对某业务模块的查看/编辑权限 */
export async function assertBizPermission(user, biz, action) {
  const config = RECORD_BIZ_CONFIG[biz];
  if (!config) {
    throw attachmentError(`未知的业务类型：${biz}`);
  }
  const perms = await getModulePermissions(user, config.moduleKey);
  const allowed = action === 'view' ? perms.canView : perms.canEdit;
  if (!allowed) {
    const label = MODULE_LABELS.get(config.moduleKey) || config.moduleKey;
    throw attachmentError(
      `没有「${label}」的${action === 'view' ? '查看' : '编辑'}权限`,
      '403',
      403,
    );
  }
  return perms;
}
