import type { ProColumns } from '@ant-design/pro-components';
import type { CrudFieldConfig } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';

interface InvoiceOutRow {
  id: number;
  version: number;
  inv_no: string;
  inv_code?: string | null;
  inv_amt: string;
  inv_date: string;
  buyer_name: string;
  seller_name: string;
  org_name?: string | null;
  main_contract_name?: string | null;
  [key: string]: any;
}

const columns: ProColumns<InvoiceOutRow>[] = [
  {
    title: '关键字',
    dataIndex: 'keyword',
    hideInTable: true,
    fieldProps: { placeholder: '发票号码 / 销售方 / 购买方' },
  },
  { title: '发票号码', dataIndex: 'inv_no', width: 140, search: false },
  {
    title: '发票代码',
    dataIndex: 'inv_code',
    width: 120,
    search: false,
    render: (_, record) => record.inv_code || '-',
  },
  {
    title: '发票金额',
    dataIndex: 'inv_amt',
    width: 130,
    search: false,
    align: 'right',
  },
  {
    title: '税率(%)',
    dataIndex: 'tax_rate',
    width: 90,
    search: false,
    align: 'right',
    render: (_, record) =>
      record.tax_rate === null || record.tax_rate === undefined
        ? '-'
        : `${record.tax_rate}%`,
  },
  {
    title: '开票日期',
    dataIndex: 'inv_date',
    width: 120,
    search: false,
    render: (_, record) => record.inv_date ?? '-',
  },
  {
    title: '购买方',
    dataIndex: 'buyer_name',
    width: 180,
    search: false,
    ellipsis: true,
  },
  {
    title: '销售方',
    dataIndex: 'seller_name',
    width: 180,
    search: false,
    ellipsis: true,
  },
  {
    title: '关联总包合同',
    dataIndex: 'main_contract_name',
    width: 200,
    search: false,
    ellipsis: true,
  },
  {
    title: '签约主体',
    dataIndex: 'org_name',
    width: 200,
    search: false,
    ellipsis: true,
  },
];

const fields: CrudFieldConfig[] = [
  {
    name: 'org_id',
    label: '签约主体',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/orgs',
  },
  {
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
  },
  { name: 'inv_date', label: '开票日期', type: 'date', required: true },
  {
    name: 'inv_no',
    label: '发票号码',
    type: 'text',
    required: true,
    maxLength: 50,
  },
  { name: 'inv_code', label: '发票代码', type: 'text', maxLength: 20 },
  { name: 'inv_amt', label: '发票金额', type: 'decimal', required: true },
  {
    name: 'buyer_name',
    label: '购买方名称',
    type: 'text',
    required: true,
    maxLength: 200,
  },
  {
    name: 'seller_name',
    label: '销售方名称',
    type: 'text',
    required: true,
    maxLength: 200,
  },
  { name: 'tax_rate', label: '税率(%)', type: 'decimal' },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

const InvoiceOutPage: React.FC = () => (
  <CrudPage<InvoiceOutRow>
    title="销项发票"
    apiBase="/api/out"
    columns={columns}
    fields={fields}
    scrollX={1600}
  />
);

export default InvoiceOutPage;
