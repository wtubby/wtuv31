import type { ProColumns } from '@ant-design/pro-components';
import { Button, Tag } from 'antd';
import { useState } from 'react';
import BankAccountDrawer from '@/components/BankAccountDrawer';
import type { CrudFieldConfig } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';

interface OrgRow {
  id: number;
  version: number;
  code: string;
  name: string;
  credit_code: string;
  is_active: number;
  [key: string]: any;
}

const ACTIVE_VALUE_ENUM = {
  '1': { text: '启用', status: 'Success' as const },
  '0': { text: '停用', status: 'Default' as const },
};

const ACTIVE_TAG_COLOR: Record<string, string> = {
  '1': 'success',
  '0': 'default',
};

const columns: ProColumns<OrgRow>[] = [
  {
    title: '关键字',
    dataIndex: 'keyword',
    hideInTable: true,
    fieldProps: { placeholder: '组织名称 / 编码 / 简称' },
  },
  { title: '组织编码', dataIndex: 'code', width: 110, search: false },
  {
    title: '组织全称',
    dataIndex: 'name',
    width: 280,
    search: false,
    ellipsis: true,
  },
  {
    title: '简称',
    dataIndex: 'short_name',
    width: 140,
    search: false,
    render: (_, record) => record.short_name || '-',
  },
  {
    title: '统一社会信用代码',
    dataIndex: 'credit_code',
    width: 190,
    search: false,
  },
  {
    title: '状态',
    dataIndex: 'is_active',
    width: 90,
    valueEnum: ACTIVE_VALUE_ENUM,
    render: (_, record) => {
      const activeKey = String(record.is_active);
      return (
        <Tag color={ACTIVE_TAG_COLOR[activeKey] ?? 'default'}>
          {ACTIVE_VALUE_ENUM[activeKey as keyof typeof ACTIVE_VALUE_ENUM]
            ?.text ?? activeKey}
        </Tag>
      );
    },
  },
];

const fields: CrudFieldConfig[] = [
  {
    name: 'code',
    label: '组织编码',
    type: 'text',
    required: true,
    maxLength: 50,
  },
  {
    name: 'name',
    label: '组织全称',
    type: 'text',
    required: true,
    maxLength: 200,
    span: 24,
  },
  { name: 'short_name', label: '简称', type: 'text', maxLength: 50 },
  {
    name: 'credit_code',
    label: '统一社会信用代码',
    type: 'text',
    required: true,
    maxLength: 30,
  },
  {
    name: 'is_active',
    label: '启用状态',
    type: 'radio',
    defaultValue: 1,
    options: [
      { label: '启用', value: 1 },
      { label: '停用', value: 0 },
    ],
  },
];

const OrgPage: React.FC = () => {
  const [accountOrg, setAccountOrg] = useState<OrgRow | null>(null);

  return (
    <>
      <CrudPage<OrgRow>
        title="组织"
        apiBase="/api/org"
        columns={columns}
        fields={fields}
        scrollX={1300}
        actionColumnWidth={230}
        extraActions={(record) => [
          <Button
            key="accounts"
            type="link"
            size="small"
            onClick={() => setAccountOrg(record)}
          >
            账号管理
          </Button>,
        ]}
      />
      <BankAccountDrawer
        open={Boolean(accountOrg)}
        ownerType="org"
        owner={accountOrg}
        onClose={() => setAccountOrg(null)}
      />
    </>
  );
};

export default OrgPage;
