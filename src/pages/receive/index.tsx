import type { ProColumns } from '@ant-design/pro-components';
import { Tag } from 'antd';
import type { CrudFieldConfig } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';

interface ReceiptRow {
  id: number;
  version: number;
  org_name?: string | null;
  main_contract_name?: string | null;
  rec_amt: string;
  payer_name: string;
  payee_name: string;
  status: string;
  [key: string]: any;
}

const STATUS_OPTIONS = [
  { label: '已申请', value: 'applied' },
  { label: '已到账', value: 'received' },
];
const STATUS_VALUE_ENUM: Record<string, { text: string }> = Object.fromEntries(
  STATUS_OPTIONS.map((item) => [item.value, { text: item.label }]),
);

const STATUS_TAG_COLOR: Record<string, string> = {
  applied: 'processing',
  received: 'success',
};

const columns: ProColumns<ReceiptRow>[] = [
  {
    title: '关键字',
    dataIndex: 'keyword',
    hideInTable: true,
    fieldProps: { placeholder: '付款方 / 收款方 / 合同名称' },
  },
  {
    title: '关联总包合同',
    dataIndex: 'main_contract_name',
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
    title: '收款金额',
    dataIndex: 'rec_amt',
    width: 140,
    search: false,
    align: 'right',
  },
  {
    title: '请款日期',
    dataIndex: 'apply_date',
    width: 120,
    search: false,
    render: (_, record) => record.apply_date ?? '-',
  },
  {
    title: '到账日期',
    dataIndex: 'rec_date',
    width: 120,
    search: false,
    render: (_, record) => record.rec_date ?? '-',
  },
  {
    title: '收款状态',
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
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
    // 选择合同后带出默认付款方（发包单位）与收款方（我方签约主体），仍可修改
    fillFromOption: {
      payer_name: 'client_name',
      payee_name: 'org_name',
    },
    // 更换合同时清空已选的收款账号，重新从新组织的账号中选择
    clearOnChange: ['account_picker', 'acct_name', 'acct_no', 'acct_bank'],
  },
  {
    // 签约主体不用选择，选择总包合同后自动带出（不提交，由后端按合同带出）
    name: 'org_id',
    label: '签约主体',
    type: 'display',
    optionsUrl: '/api/options/main-contracts',
    displayFrom: { field: 'main_contract_id', textKey: 'org_name' },
  },
  { name: 'apply_date', label: '请款日期', type: 'date', required: true },
  { name: 'rec_date', label: '实际到账日期', type: 'date' },
  { name: 'rec_amt', label: '收款金额', type: 'decimal', required: true },
  {
    name: 'payer_name',
    label: '付款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
    placeholder: '选择合同后自动带出，可修改',
  },
  {
    name: 'payee_name',
    label: '收款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
    placeholder: '选择合同后自动带出，可修改',
  },
  {
    name: 'status',
    label: '收款状态',
    type: 'select',
    defaultValue: 'applied',
    options: STATUS_OPTIONS,
  },
  {
    // 仅辅助选择：加载我方签约主体（所选合同所属组织）的正常账号，选中后填充账户信息
    name: 'account_picker',
    label: '选择收款账号',
    type: 'select',
    optionsUrlTemplate: '/api/options/org-accounts/{main_contract_id}',
    placeholder: '选择我方签约主体账号自动填充',
    fillFromOption: {
      acct_name: 'acct_name',
      acct_no: 'acct_no',
      acct_bank: 'acct_bank',
    },
    notSubmit: true,
    span: 24,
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

const ReceivePage: React.FC = () => (
  <CrudPage<ReceiptRow>
    title="收款"
    apiBase="/api/receive"
    columns={columns}
    fields={fields}
    scrollX={1500}
  />
);

export default ReceivePage;
