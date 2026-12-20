import type { FC } from 'react';
import InvoiceListPage, { type InvoiceListConfig } from './InvoiceListPage';

/** 进项发票列表页配置（关联分包合同） */
const INVOICE_IN_CONFIG: InvoiceListConfig = {
  title: '进项发票',
  apiBase: '/api/in',
  variant: 'in',
  moduleKey: 'in',
  contractField: 'sub_contract_id',
  contractLabel: '关联分包合同',
  contractNameField: 'sub_contract_name',
  optionsUrl: '/api/options/sub-contracts',
  fillFromOption: { buyer_name: 'org_name', seller_name: 'vendor_name' },
  emptyText: {
    filtered: '没有符合条件的进项发票，试试调整筛选条件',
    empty: '还没有进项发票，请先有分包合同后再登记',
  },
};

/** 进项发票列表页 */
const InvoiceInPage: FC = () => <InvoiceListPage config={INVOICE_IN_CONFIG} />;

export default InvoiceInPage;
