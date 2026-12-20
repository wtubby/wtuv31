import type { FC } from 'react';
import InvoiceListPage, { type InvoiceListConfig } from './InvoiceListPage';

/** 销项发票列表页配置（关联总包合同） */
const INVOICE_OUT_CONFIG: InvoiceListConfig = {
  title: '销项发票',
  apiBase: '/api/out',
  variant: 'out',
  moduleKey: 'out',
  contractField: 'main_contract_id',
  contractLabel: '关联总包合同',
  contractNameField: 'main_contract_name',
  optionsUrl: '/api/options/main-contracts',
  fillFromOption: { buyer_name: 'client_name', seller_name: 'org_name' },
  emptyText: {
    filtered: '没有符合条件的销项发票，试试调整筛选条件',
    empty: '还没有销项发票，请先有总包合同后再登记',
  },
};

/** 销项发票列表页 */
const InvoiceOutPage: FC = () => (
  <InvoiceListPage config={INVOICE_OUT_CONFIG} />
);

export default InvoiceOutPage;
