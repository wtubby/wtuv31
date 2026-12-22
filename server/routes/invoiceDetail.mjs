import {
  mainContractCardSql,
  mainInvoicedAmtSql,
  subContractCardSql,
  subInvoicedAmtSql,
} from '../utils/contractSql.mjs';
import { createRecordDetailRouter } from '../utils/detailRouter.mjs';

export const outInvoiceDetailRouter = createRecordDetailRouter({
  moduleKey: 'out',
  entityLabel: '发票',
  table: 'invoice_out',
  recordSql: `SELECT io.*, mc.contract_name AS main_contract_name, o.name AS org_name
    FROM invoice_out io
    LEFT JOIN main_contracts mc ON mc.id = io.main_contract_id
    LEFT JOIN orgs o ON o.id = io.org_id
    WHERE io.id = ? LIMIT 1`,
  lookups: [
    {
      key: 'contract',
      sql: mainContractCardSql(mainInvoicedAmtSql('mc'), 'total_invoiced'),
      idOf: (row) => row.main_contract_id,
    },
  ],
});

export const inInvoiceDetailRouter = createRecordDetailRouter({
  moduleKey: 'in',
  entityLabel: '发票',
  table: 'invoice_in',
  recordSql: `SELECT ii.*, sc.contract_name AS sub_contract_name, o.name AS org_name
    FROM invoice_in ii
    LEFT JOIN sub_contracts sc ON sc.id = ii.sub_contract_id
    LEFT JOIN orgs o ON o.id = ii.org_id
    WHERE ii.id = ? LIMIT 1`,
  lookups: [
    {
      key: 'contract',
      sql: subContractCardSql(subInvoicedAmtSql('sc'), 'total_invoiced'),
      idOf: (row) => row.sub_contract_id,
    },
  ],
});
