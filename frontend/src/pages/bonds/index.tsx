import type { ProColumns } from '@ant-design/pro-components';
import { Tag } from 'antd';
import type { CrudFieldConfig } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  BOND_ACTUAL_FORM_OPTIONS,
  BOND_ACTUAL_FORM_VALUE_ENUM,
  BOND_PLAN_FORM_OPTIONS,
  BOND_PLAN_FORM_VALUE_ENUM,
  BOND_STATUS,
  BOND_STATUS_OPTIONS,
  BOND_STATUS_VALUE_ENUM,
  BOND_TYPE_OPTIONS,
  BOND_TYPE_VALUE_ENUM,
  enumColor,
  enumText,
} from '@/constants/enums';

interface BondRow {
  id: number;
  version: number;
  org_name?: string | null;
  main_contract_name?: string | null;
  sub_contract_name?: string | null;
  type: string;
  status: string;
  plan_amt: string;
  [key: string]: any;
}

const columns: ProColumns<BondRow>[] = [
  {
    title: '关键字',
    dataIndex: 'keyword',
    hideInTable: true,
    fieldProps: { placeholder: '开立机构 / 账户名' },
  },
  {
    title: '担保类型',
    dataIndex: 'type',
    width: 110,
    valueEnum: BOND_TYPE_VALUE_ENUM,
  },
  {
    title: '状态',
    dataIndex: 'status',
    width: 100,
    valueEnum: BOND_STATUS_VALUE_ENUM,
    render: (_, record) => (
      <Tag color={enumColor(BOND_STATUS, record.status)}>
        {enumText(BOND_STATUS, record.status, record.status)}
      </Tag>
    ),
  },
  {
    title: '约定金额',
    dataIndex: 'plan_amt',
    width: 130,
    search: false,
    align: 'right',
  },
  {
    title: '约定形式',
    dataIndex: 'plan_form',
    width: 100,
    search: false,
    valueEnum: BOND_PLAN_FORM_VALUE_ENUM,
  },
  {
    title: '实缴形式',
    dataIndex: 'actual_form',
    width: 100,
    search: false,
    valueEnum: BOND_ACTUAL_FORM_VALUE_ENUM,
    render: (_, record) => record.actual_form ?? '-',
  },
  {
    title: '实缴金额',
    dataIndex: 'actual_amt',
    width: 130,
    search: false,
    align: 'right',
    render: (_, record) => record.actual_amt ?? '-',
  },
  {
    title: '开立机构',
    dataIndex: 'issuer',
    width: 140,
    search: false,
    ellipsis: true,
    render: (_, record) => record.issuer || '-',
  },
  {
    title: '关联总包合同',
    dataIndex: 'main_contract_name',
    width: 200,
    search: false,
    ellipsis: true,
    render: (_, record) => record.main_contract_name || '-',
  },
  {
    title: '关联分包合同',
    dataIndex: 'sub_contract_name',
    width: 200,
    search: false,
    ellipsis: true,
    render: (_, record) => record.sub_contract_name || '-',
  },
  {
    title: '生效日期',
    dataIndex: 'start_date',
    width: 110,
    search: false,
    render: (_, record) => record.start_date ?? '-',
  },
  {
    title: '到期日期',
    dataIndex: 'end_date',
    width: 110,
    search: false,
    render: (_, record) => record.end_date ?? '-',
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
    name: 'type',
    label: '担保类型',
    type: 'select',
    required: true,
    options: BOND_TYPE_OPTIONS,
  },
  {
    name: 'plan_amt',
    label: '合同约定金额',
    type: 'decimal',
    required: true,
  },
  {
    name: 'plan_form',
    label: '合同约定形式',
    type: 'select',
    defaultValue: 'any',
    options: BOND_PLAN_FORM_OPTIONS,
  },
  {
    name: 'status',
    label: '状态',
    type: 'select',
    defaultValue: 'pending',
    options: BOND_STATUS_OPTIONS,
  },
  {
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    optionsUrl: '/api/options/main-contracts',
  },
  {
    name: 'sub_contract_id',
    label: '关联分包合同',
    type: 'select',
    optionsUrl: '/api/options/sub-contracts',
  },
  {
    name: 'actual_form',
    label: '实际缴纳形式',
    type: 'select',
    options: BOND_ACTUAL_FORM_OPTIONS,
  },
  { name: 'actual_amt', label: '实际缴纳金额', type: 'decimal' },
  { name: 'issuer', label: '开立机构', type: 'text', maxLength: 100 },
  {
    name: 'payee_acct_name',
    label: '收款方账户名',
    type: 'text',
    maxLength: 200,
  },
  { name: 'payee_acct_no', label: '收款方账号', type: 'text', maxLength: 30 },
  {
    name: 'payee_acct_bank',
    label: '收款方开户银行',
    type: 'text',
    maxLength: 200,
  },
  {
    name: 'payer_acct_name',
    label: '缴纳方账户名',
    type: 'text',
    maxLength: 200,
  },
  { name: 'payer_acct_no', label: '缴纳方账号', type: 'text', maxLength: 30 },
  {
    name: 'payer_acct_bank',
    label: '缴纳方开户银行',
    type: 'text',
    maxLength: 200,
  },
  { name: 'start_date', label: '生效日期', type: 'date' },
  { name: 'end_date', label: '到期日期', type: 'date' },
  { name: 'close_date', label: '实际终止日期', type: 'date' },
  { name: 'refund_amt', label: '实际退还金额', type: 'decimal' },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

const BondPage: React.FC = () => (
  <CrudPage<BondRow>
    title="担保"
    apiBase="/api/bond"
    columns={columns}
    fields={fields}
    scrollX={1900}
    modalWidth={760}
  />
);

export default BondPage;
