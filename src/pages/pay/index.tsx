import type { ProColumns } from '@ant-design/pro-components';
import { Tag } from 'antd';
import type { CrudFieldConfig } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';

interface PaymentRow {
  id: number;
  version: number;
  org_name?: string | null;
  sub_contract_name?: string | null;
  pay_amt: string;
  payer_name: string;
  payee_name: string;
  status: string;
  [key: string]: any;
}

const STATUS_OPTIONS = [
  { label: '已申请', value: 'applied' },
  { label: '已付款', value: 'paid' },
];
const STATUS_VALUE_ENUM: Record<string, { text: string }> = Object.fromEntries(
  STATUS_OPTIONS.map((item) => [item.value, { text: item.label }]),
);

const STATUS_TAG_COLOR: Record<string, string> = {
  applied: 'processing',
  paid: 'success',
};

const columns: ProColumns<PaymentRow>[] = [
  {
    title: '关键字',
    dataIndex: 'keyword',
    hideInTable: true,
    fieldProps: { placeholder: '付款方 / 收款方 / 分包合同' },
  },
  {
    title: '关联分包合同',
    dataIndex: 'sub_contract_name',
    width: 220,
    search: false,
    ellipsis: true,
  },
  {
    title: '付款方名称',
    dataIndex: 'payer_name',
    width: 180,
    search: false,
    ellipsis: true,
  },
  {
    title: '收款方名称',
    dataIndex: 'payee_name',
    width: 180,
    search: false,
    ellipsis: true,
  },
  {
    title: '付款金额',
    dataIndex: 'pay_amt',
    width: 140,
    search: false,
    align: 'right',
  },
  {
    title: '申请日期',
    dataIndex: 'apply_date',
    width: 120,
    search: false,
    render: (_, record) => record.apply_date ?? '-',
  },
  {
    title: '付款日期',
    dataIndex: 'pay_date',
    width: 120,
    search: false,
    render: (_, record) => record.pay_date ?? '-',
  },
  {
    title: '付款状态',
    dataIndex: 'status',
    width: 100,
    valueEnum: STATUS_VALUE_ENUM,
    render: (_, record) => (
      <Tag color={STATUS_TAG_COLOR[record.status] ?? 'default'}>
        {STATUS_VALUE_ENUM[record.status]?.text ?? record.status}
      </Tag>
    ),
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
    name: 'sub_contract_id',
    label: '关联分包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/sub-contracts',
  },
  { name: 'pay_date', label: '实际付款日期', type: 'date' },
  { name: 'pay_amt', label: '付款金额', type: 'decimal', required: true },
  { name: 'apply_date', label: '付款申请日期', type: 'date' },
  {
    name: 'status',
    label: '付款状态',
    type: 'select',
    defaultValue: 'applied',
    options: STATUS_OPTIONS,
  },
  {
    name: 'payer_name',
    label: '付款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
  },
  {
    name: 'payee_name',
    label: '收款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
  },
  { name: 'acct_name', label: '收款账户名', type: 'text', maxLength: 200 },
  { name: 'acct_no', label: '收款账号', type: 'text', maxLength: 30 },
  { name: 'acct_bank', label: '开户银行', type: 'text', maxLength: 200 },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

const PayPage: React.FC = () => (
  <CrudPage<PaymentRow>
    title="付款"
    apiBase="/api/pay"
    columns={columns}
    fields={fields}
    scrollX={1500}
  />
);

export default PayPage;
