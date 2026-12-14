import type { ProColumns } from '@ant-design/pro-components';
import { Button, Tag } from 'antd';
import { useState } from 'react';
import BankAccountDrawer from '@/components/BankAccountDrawer';
import type { CrudFieldConfig } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';

interface CompanyRow {
  id: number;
  version: number;
  name: string;
  credit_code: string;
  status: string;
  [key: string]: any;
}

const STATUS_OPTIONS = [
  { label: '正常', value: 'active' },
  { label: '禁用', value: 'disabled' },
];
const STATUS_VALUE_ENUM = {
  active: { text: '正常', status: 'Success' as const },
  disabled: { text: '禁用', status: 'Default' as const },
};

const STATUS_TAG_COLOR: Record<string, string> = {
  active: 'success',
  disabled: 'default',
};

const columns: ProColumns<CompanyRow>[] = [
  {
    title: '关键字',
    dataIndex: 'keyword',
    hideInTable: true,
    fieldProps: { placeholder: '公司名称 / 统一社会信用代码' },
  },
  {
    title: '公司名称',
    dataIndex: 'name',
    width: 240,
    search: false,
    ellipsis: true,
  },
  {
    title: '统一社会信用代码',
    dataIndex: 'credit_code',
    width: 190,
    search: false,
  },
  {
    title: '法定代表人',
    dataIndex: 'legal_person',
    width: 110,
    search: false,
    render: (_, record) => record.legal_person || '-',
  },
  {
    title: '注册资金',
    dataIndex: 'reg_capital',
    width: 130,
    search: false,
    align: 'right',
    render: (_, record) => record.reg_capital ?? '-',
  },
  {
    title: '成立时间',
    dataIndex: 'establish_date',
    width: 120,
    search: false,
    render: (_, record) => record.establish_date ?? '-',
  },
  {
    title: '地址',
    dataIndex: 'address',
    width: 220,
    search: false,
    ellipsis: true,
    render: (_, record) => record.address || '-',
  },
  {
    title: '状态',
    dataIndex: 'status',
    width: 90,
    valueEnum: STATUS_VALUE_ENUM,
    render: (_, record) => (
      <Tag color={STATUS_TAG_COLOR[record.status] ?? 'default'}>
        {STATUS_VALUE_ENUM[record.status as keyof typeof STATUS_VALUE_ENUM]
          ?.text ?? record.status}
      </Tag>
    ),
  },
];

const fields: CrudFieldConfig[] = [
  {
    name: 'name',
    label: '公司名称',
    type: 'text',
    required: true,
    maxLength: 200,
    span: 24,
  },
  {
    name: 'credit_code',
    label: '统一社会信用代码/证件号',
    type: 'text',
    required: true,
    maxLength: 30,
  },
  { name: 'legal_person', label: '法定代表人', type: 'text', maxLength: 50 },
  { name: 'reg_capital', label: '注册资金', type: 'decimal' },
  { name: 'establish_date', label: '成立时间', type: 'date' },
  { name: 'address', label: '地址', type: 'text', maxLength: 500, span: 24 },
  {
    name: 'status',
    label: '状态',
    type: 'select',
    defaultValue: 'active',
    options: STATUS_OPTIONS,
  },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

const CompanyPage: React.FC = () => {
  const [accountCompany, setAccountCompany] = useState<CompanyRow | null>(null);

  return (
    <>
      <CrudPage<CompanyRow>
        title="单位"
        apiBase="/api/company"
        columns={columns}
        fields={fields}
        scrollX={1400}
        actionColumnWidth={230}
        extraActions={(record) => [
          <Button
            key="accounts"
            type="link"
            size="small"
            onClick={() => setAccountCompany(record)}
          >
            账号管理
          </Button>,
        ]}
      />
      <BankAccountDrawer
        open={Boolean(accountCompany)}
        ownerType="company"
        owner={accountCompany}
        onClose={() => setAccountCompany(null)}
      />
    </>
  );
};

export default CompanyPage;
