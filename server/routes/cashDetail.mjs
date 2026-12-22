import {
  mainContractCardSql,
  mainReceivedAmtSql,
  subContractCardSql,
  subPaidAmtSql,
} from '../utils/contractSql.mjs';
import { createRecordDetailRouter } from '../utils/detailRouter.mjs';

/** 总包合同详情卡片（收款记录所属总包 / 付款记录所属总包共用） */
const MAIN_CONTRACT_SQL = mainContractCardSql(
  mainReceivedAmtSql('mc'),
  'total_received',
);

export const receiptDetailRouter = createRecordDetailRouter({
  moduleKey: 'receive',
  entityLabel: '收款',
  table: 'receipts',
  recordSql: `SELECT t.*, mc.contract_name AS main_contract_name, o.name AS org_name
    FROM receipts t
    LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id
    LEFT JOIN orgs o ON o.id = t.org_id
    WHERE t.id = ? LIMIT 1`,
  lookups: [
    {
      key: 'contract',
      sql: MAIN_CONTRACT_SQL,
      idOf: (row) => row.main_contract_id,
    },
    // 收款无上级总包，保留字段为 null 以与付款详情结构一致
    { key: 'mainContract', sql: null, idOf: () => null },
  ],
});

export const paymentDetailRouter = createRecordDetailRouter({
  moduleKey: 'pay',
  entityLabel: '付款',
  table: 'payments',
  recordSql: `SELECT t.*, sc.contract_name AS sub_contract_name,
      mc.contract_name AS main_contract_name, o.name AS org_name,
      COALESCE(sc.vendor_name, c.name) AS vendor_name
    FROM payments t
    LEFT JOIN sub_contracts sc ON sc.id = t.sub_contract_id
    LEFT JOIN main_contracts mc ON mc.id = sc.main_contract_id
    LEFT JOIN company c ON c.id = sc.vendor_id
    LEFT JOIN orgs o ON o.id = t.org_id
    WHERE t.id = ? LIMIT 1`,
  lookups: [
    {
      key: 'contract',
      sql: subContractCardSql(subPaidAmtSql('sc'), 'total_paid'),
      idOf: (row) => row.sub_contract_id,
    },
    // 付款挂分包合同，再通过分包合同带出所属总包合同信息
    {
      key: 'mainContract',
      sql: MAIN_CONTRACT_SQL,
      idOf: (_row, resolved) => resolved.contract?.main_contract_id ?? null,
    },
  ],
});
