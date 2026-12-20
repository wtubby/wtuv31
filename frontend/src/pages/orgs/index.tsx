import type { ProColumns } from '@ant-design/pro-components';
import { App, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import {
  BankAccountsPanel,
  createFirstBankAccount,
  FirstBankAccountFields,
} from '@/components/BankAccountSection/BankAccountExtras';
import type {
  CrudFieldConfig,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  ACTIVE_STATUS,
  ACTIVE_STATUS_OPTIONS,
  enumColor,
  enumText,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import OrgDetailDrawer from './OrgDetailDrawer';

interface OrgRow {
  id: number;
  version: number;
  code: string;
  name: string;
  credit_code: string;
  is_active: number;
  [key: string]: any;
}

/** 工具栏内联筛选：启用状态分段 + 关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'is_active',
    options: ACTIVE_STATUS_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索组织名称 / 编码 / 简称',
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
  { name: 'legal_person', label: '法定代表人', type: 'text', maxLength: 50 },
  { name: 'reg_capital', label: '注册资金', type: 'decimal', min: 0 },
  { name: 'establish_date', label: '成立时间', type: 'date' },
  { name: 'address', label: '地址', type: 'text', maxLength: 500, span: 24 },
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
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

const OrgPage: React.FC = () => {
  const { message } = App.useApp();
  const { canEditModule } = useAuth();
  const canEdit = canEditModule('org');
  const [detail, setDetail] = useState<OrgRow | null>(null);
  const [accountSeq, setAccountSeq] = useState(0);
  const crudRef = useRef<CrudPageApi<OrgRow> | null>(null);

  const bumpAccounts = () => setAccountSeq((seq) => seq + 1);

  const handleDetailEdit = () => {
    if (detail) {
      crudRef.current?.openEdit(detail);
    }
  };

  const handleDetailDelete = async () => {
    if (!detail) {
      return;
    }
    const ok = await crudRef.current?.remove(detail);
    if (ok) {
      setDetail(null);
    }
  };

  /** 新建组织时若勾选了首个银行账号，创建成功后接着创建该账号 */
  const handleCreated = async (
    created: OrgRow | null,
    values: Record<string, unknown>,
  ) => {
    if (!created) {
      return;
    }
    const ok = await createFirstBankAccount('org', created.id, values);
    if (ok) {
      message.success('组织与首个银行账号已创建');
    }
  };

  const columns: ProColumns<OrgRow>[] = [
    {
      title: '组织编码',
      dataIndex: 'code',
      width: 100,
      align: 'center',
      search: false,
    },
    {
      title: '组织名称',
      dataIndex: 'name',
      search: false,
      render: (_, record) => (
        <Typography.Link
          title={record.name || undefined}
          style={{ whiteSpace: 'normal', textAlign: 'left' }}
          onClick={() => setDetail(record)}
        >
          {record.name || '-'}
        </Typography.Link>
      ),
    },
    {
      title: '简称',
      dataIndex: 'short_name',
      width: 140,
      search: false,
      render: (_, record) => record.short_name || '-',
    },
    {
      title: '状态',
      dataIndex: 'is_active',
      align: 'center',
      width: 60,
      search: false,
      render: (_, record) => (
        <Tag color={enumColor(ACTIVE_STATUS, record.is_active)}>
          {enumText(ACTIVE_STATUS, record.is_active, String(record.is_active))}
        </Tag>
      ),
    },
    {
      title: '统一社会信用代码',
      dataIndex: 'credit_code',
      width: 180,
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
      width: 350,
      search: false,
      ellipsis: true,
      render: (_, record) => record.address || '-',
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 140,
      search: false,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
  ];

  return (
    <>
      <CrudPage<OrgRow>
        title="组织管理"
        apiBase="/api/org"
        columns={columns}
        fields={fields}
        formMode="drawer"
        formLabelWidth={160}
        modalWidth={860}
        scrollX={1570}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的组织，试试调整筛选条件',
          empty: '还没有组织，点击右上角「新建组织」开始',
        }}
        apiRef={crudRef}
        canEdit={canEdit}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
        onCreated={handleCreated}
        formExtra={({ record, form }) =>
          record ? null : (
            <FirstBankAccountFields form={form} entityLabel="组织" />
          )
        }
        afterForm={({ record }) =>
          record ? (
            <BankAccountsPanel
              ownerType="org"
              record={record}
              refreshToken={accountSeq}
              onChanged={bumpAccounts}
              readOnly={!canEdit}
            />
          ) : null
        }
      />
      <OrgDetailDrawer
        open={Boolean(detail)}
        record={detail}
        onClose={() => setDetail(null)}
        onEdit={canEdit ? handleDetailEdit : undefined}
        onDelete={canEdit ? handleDetailDelete : undefined}
        accountRefreshToken={accountSeq}
        onAccountsChanged={bumpAccounts}
        canEdit={canEdit}
      />
    </>
  );
};

export default OrgPage;
