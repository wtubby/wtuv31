import type { ProColumns } from '@ant-design/pro-components';
import { App, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import CompanyDetailDrawer from './CompanyDetailDrawer';

interface CompanyRow {
  id: number;
  version: number;
  name: string;
  credit_code: string;
  is_active: number;
  remarks?: string | null;
  [key: string]: any;
}

/** 工具栏内联筛选：状态分段 + 关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'is_active',
    options: ACTIVE_STATUS_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索公司名称 / 统一社会信用代码',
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

const CompanyPage: React.FC = () => {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { canAccessModule, canEditModule } = useAuth();
  const canEdit = canEditModule('company');
  const [detail, setDetail] = useState<CompanyRow | null>(null);
  const [accountSeq, setAccountSeq] = useState(0);
  const crudRef = useRef<CrudPageApi<CompanyRow> | null>(null);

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

  /** 新建单位时若勾选了首个银行账号，创建成功后接着创建该账号 */
  const handleCreated = async (
    created: CompanyRow | null,
    values: Record<string, unknown>,
  ) => {
    if (!created) {
      return;
    }
    const ok = await createFirstBankAccount('company', created.id, values);
    if (ok) {
      message.success('单位与首个银行账号已创建');
    }
  };

  const columns: ProColumns<CompanyRow>[] = [
    {
      title: 'ID',
      dataIndex: 'id',
      width: 70,
      search: false,
    },
    {
      title: '公司名称',
      dataIndex: 'name',
      search: false,
      render: (_, record) => (
        <Typography.Link
          style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}
          onClick={() => setDetail(record)}
        >
          {record.name || '-'}
        </Typography.Link>
      ),
    },
    {
      title: '状态',
      dataIndex: 'is_active',
      width: 64,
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
      width: 100,
      search: false,
      render: (_, record) => record.establish_date ?? '-',
    },
    {
      title: '地址',
      dataIndex: 'address',
      width: 400,
      search: false,
      ellipsis: true,
      render: (_, record) => record.address || '-',
    },

    {
      title: '总包',
      dataIndex: 'main_contract_count',
      width: 50,
      align: 'center',
      search: false,
      render: (_, record) => {
        const count = record.main_contract_count ?? 0;
        if (!count || !canAccessModule('main')) {
          return count;
        }
        // 跳转到总包合同列表，用当前单位名称预置关键字筛选（单位名称唯一）
        return (
          <Typography.Link
            onClick={() =>
              navigate(`/main?keyword=${encodeURIComponent(record.name)}`)
            }
          >
            {count}
          </Typography.Link>
        );
      },
    },
    {
      title: '分包',
      dataIndex: 'sub_contract_count',
      width: 50,
      align: 'center',
      search: false,
      render: (_, record) => {
        const count = record.sub_contract_count ?? 0;
        if (!count || !canAccessModule('sub')) {
          return count;
        }
        // 跳转到分包合同列表，用当前单位名称预置关键字筛选（单位名称唯一）
        return (
          <Typography.Link
            onClick={() =>
              navigate(`/sub?keyword=${encodeURIComponent(record.name)}`)
            }
          >
            {count}
          </Typography.Link>
        );
      },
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
      <CrudPage<CompanyRow>
        title="单位管理"
        apiBase="/api/company"
        columns={columns}
        fields={fields}
        formMode="drawer"
        formLabelWidth={160}
        modalWidth={860}
        scrollX={1304}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的单位，试试调整筛选条件',
          empty: '还没有单位，点击右上角「新建单位」开始',
        }}
        apiRef={crudRef}
        canEdit={canEdit}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
        onCreated={handleCreated}
        formExtra={({ record, form }) =>
          record ? null : (
            <FirstBankAccountFields form={form} entityLabel="单位" />
          )
        }
        afterForm={({ record }) =>
          record ? (
            <BankAccountsPanel
              ownerType="company"
              record={record}
              refreshToken={accountSeq}
              onChanged={bumpAccounts}
              readOnly={!canEdit}
            />
          ) : null
        }
      />
      <CompanyDetailDrawer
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

export default CompanyPage;
