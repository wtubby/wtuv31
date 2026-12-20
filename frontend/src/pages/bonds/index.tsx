import type { ProColumns } from '@ant-design/pro-components';
import { Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import type {
  CrudFieldConfig,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  BOND_ACTUAL_FORM,
  BOND_ACTUAL_FORM_OPTIONS,
  BOND_PLAN_FORM,
  BOND_PLAN_FORM_OPTIONS,
  BOND_STATUS,
  BOND_STATUS_OPTIONS,
  BOND_TYPE,
  BOND_TYPE_OPTIONS,
  enumColor,
  enumText,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import { formatAmount } from '@/utils/format';
import BondDetailDrawer from './BondDetailDrawer';
import CounterpartyName from './CounterpartyName';

interface BondRow {
  id: number;
  version: number;
  org_name?: string | null;
  main_contract_id?: number | null;
  main_contract_name?: string | null;
  main_client_name?: string | null;
  main_company_name?: string | null;
  sub_contract_id?: number | null;
  sub_contract_name?: string | null;
  sub_vendor_name?: string | null;
  sub_company_name?: string | null;
  type: string;
  status: string;
  plan_amt?: string | number | null;
  remarks?: string | null;
  [key: string]: any;
}

const fields: CrudFieldConfig[] = [
  {
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    optionsUrl: '/api/options/main-contracts',
    dependencies: ['sub_contract_id'],
    clearOnChange: ['sub_contract_id', 'org_id'],
    fillFromOption: { org_id: 'org_id' },
    rules: [
      ({ getFieldValue }) => ({
        validator: () => {
          const hasMain = Boolean(getFieldValue('main_contract_id'));
          const hasSub = Boolean(getFieldValue('sub_contract_id'));
          return hasMain !== hasSub
            ? Promise.resolve()
            : Promise.reject(
                new Error('请选择关联总包合同或分包合同（二选一）'),
              );
        },
      }),
    ],
  },
  {
    name: 'sub_contract_id',
    label: '关联分包合同',
    type: 'select',
    optionsUrl: '/api/options/sub-contracts',
    clearOnChange: ['main_contract_id', 'org_id'],
    fillFromOption: { org_id: 'org_id' },
  },
  {
    name: 'org_id',
    label: '签约主体（自动带出）',
    type: 'select',
    required: true,
    disabled: true,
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
    min: 0,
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
    name: 'actual_form',
    label: '实际缴纳形式',
    type: 'select',
    options: BOND_ACTUAL_FORM_OPTIONS,
  },
  { name: 'actual_amt', label: '实际缴纳金额', type: 'decimal', min: 0 },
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
  {
    name: 'end_date',
    label: '到期日期',
    type: 'date',
    notBefore: { field: 'start_date', message: '到期日期不能早于生效日期' },
  },
  { name: 'close_date', label: '实际终止日期', type: 'date' },
  { name: 'refund_amt', label: '实际退还金额', type: 'decimal', min: 0 },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

/** 工具栏内联筛选：方向 + 状态分段 + 类型下拉 + 关键字搜索 */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'direction',
    options: [
      { label: '上游', value: 'upstream' },
      { label: '下游', value: 'downstream' },
    ],
  },
  {
    type: 'segmented',
    name: 'status',
    options: BOND_STATUS_OPTIONS,
  },
  {
    type: 'select',
    name: 'type',
    placeholder: '担保类型',
    options: BOND_TYPE_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同 / 开立机构 / 账户名',
  },
];

const BondPage: React.FC = () => {
  const { canEditModule } = useAuth();
  const canEdit = canEditModule('bond');
  const [detail, setDetail] = useState<BondRow | null>(null);
  const crudRef = useRef<CrudPageApi<BondRow> | null>(null);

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

  const columns: ProColumns<BondRow>[] = [
    {
      title: '生效日期',
      dataIndex: 'start_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.start_date ?? '-',
    },
    {
      title: '到期日期',
      dataIndex: 'end_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.end_date ?? '-',
    },
    {
      title: '关联合同',
      dataIndex: 'main_contract_name',
      search: false,
      render: (_, record) => {
        const isUpstream = Boolean(record.main_contract_id);
        const contractName = isUpstream
          ? record.main_contract_name || record.sub_contract_name
          : record.sub_contract_name || record.main_contract_name;
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Tag color={isUpstream ? 'blue' : 'purple'} style={{ margin: 0 }}>
              {isUpstream ? '上游' : '下游'}
            </Tag>
            <Typography.Link
              title={contractName || undefined}
              style={{ whiteSpace: 'normal', textAlign: 'left' }}
              onClick={() => setDetail(record)}
            >
              {contractName || '-'}
            </Typography.Link>
          </div>
        );
      },
    },
    {
      title: '对手单位',
      dataIndex: 'main_client_name',
      width: 160,
      search: false,
      ellipsis: true,
      render: (_, record) => <CounterpartyName record={record} />,
    },
    {
      title: '担保类型',
      dataIndex: 'type',
      width: 88,
      render: (_, record) =>
        record.type ? (
          <Tag color={enumColor(BOND_TYPE, record.type)}>
            {enumText(BOND_TYPE, record.type, record.type)}
          </Tag>
        ) : (
          '-'
        ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 80,
      render: (_, record) => (
        <Tag color={enumColor(BOND_STATUS, record.status)}>
          {enumText(BOND_STATUS, record.status, record.status ?? '-')}
        </Tag>
      ),
    },
    {
      title: '约定金额',
      dataIndex: 'plan_amt',
      width: 100,
      search: false,
      align: 'right',
      render: (_, record) => formatAmount(record.plan_amt),
    },
    {
      title: '实缴金额',
      dataIndex: 'actual_amt',
      width: 110,
      search: false,
      align: 'right',
      render: (_, record) => formatAmount(record.actual_amt),
    },
    {
      title: '约定形式',
      dataIndex: 'plan_form',
      width: 84,
      search: false,
      render: (_, record) =>
        record.plan_form
          ? enumText(BOND_PLAN_FORM, record.plan_form, record.plan_form)
          : '-',
    },
    {
      title: '实缴形式',
      dataIndex: 'actual_form',
      width: 84,
      search: false,
      render: (_, record) =>
        record.actual_form
          ? enumText(BOND_ACTUAL_FORM, record.actual_form, record.actual_form)
          : '-',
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
      <CrudPage<BondRow>
        title="担保管理"
        apiBase="/api/bond"
        columns={columns}
        fields={fields}
        formMode="drawer"
        scrollX={1400}
        modalWidth={760}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的担保记录，试试调整筛选条件',
          empty: '还没有担保记录，请先创建合同后再登记担保',
        }}
        apiRef={crudRef}
        canEdit={canEdit}
        recordFiles={{ biz: 'bond' }}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <BondDetailDrawer
        open={Boolean(detail)}
        record={detail}
        canEdit={canEdit}
        onClose={() => setDetail(null)}
        onEdit={canEdit ? handleDetailEdit : undefined}
        onDelete={canEdit ? handleDetailDelete : undefined}
      />
    </>
  );
};

export default BondPage;
