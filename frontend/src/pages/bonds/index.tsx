import type { ProColumns } from '@ant-design/pro-components';
import { Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import type { BondRecord } from '@/api/bonds';
import AttachmentCountIcon from '@/components/AttachmentCountIcon';
import type {
  CrudFieldConfig,
  CrudFieldExtraContext,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  BOND_ACTUAL_FORM,
  BOND_FILTER_STATUS_OPTIONS,
  BOND_PLAN_FORM,
  BOND_PLAN_FORM_OPTIONS,
  BOND_TYPE,
  BOND_TYPE_OPTIONS,
  enumColor,
  enumText,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import { resolveEffectiveStatus } from '@/utils/bond';
import { formatAmount } from '@/utils/format';
import BondDetailDrawer from './BondDetailDrawer';
import CounterpartyName from './CounterpartyName';

/** 非待登记担保仅可修改备注：关联合同、类型与约定金额/形式在后端同样禁止修改 */
const isNonPendingLocked = (record: Record<string, unknown> | null) =>
  Boolean(record && record.status !== 'pending');

const nonPendingEditExtra = ({ record }: CrudFieldExtraContext) =>
  record && record.status !== 'pending' ? (
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
      非待登记担保仅可修改备注
    </Typography.Text>
  ) : null;

const fields: CrudFieldConfig[] = [
  {
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    optionsUrl: '/api/options/main-contracts',
    dependencies: ['sub_contract_id'],
    clearOnChange: ['sub_contract_id', 'org_id'],
    fillFromOption: { org_id: 'org_id' },
    disabledOnEdit: isNonPendingLocked,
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
    disabledOnEdit: isNonPendingLocked,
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
    disabledOnEdit: isNonPendingLocked,
    extra: nonPendingEditExtra,
  },
  {
    name: 'plan_amt',
    label: '合同约定金额',
    type: 'decimal',
    required: true,
    min: 0,
    precision: 2,
    disabledOnEdit: isNonPendingLocked,
  },
  {
    name: 'plan_form',
    label: '合同约定形式',
    type: 'select',
    defaultValue: 'any',
    options: BOND_PLAN_FORM_OPTIONS,
    disabledOnEdit: isNonPendingLocked,
  },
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
    options: BOND_FILTER_STATUS_OPTIONS,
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
    placeholder: '搜索合同 / 保函编号 / 开立机构 / 账户名',
  },
];

const BondPage: React.FC = () => {
  const { canEditModule } = useAuth();
  const canEdit = canEditModule('bond');
  const [detail, setDetail] = useState<BondRecord | null>(null);
  const crudRef = useRef<CrudPageApi<BondRecord> | null>(null);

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

  const columns: ProColumns<BondRecord>[] = [
    {
      title: '生效日期',
      dataIndex: 'start_date',
      width: 100,
      sorter: true,
      search: false,
      render: (_, record) => record.start_date ?? '-',
    },
    {
      title: '到期日期',
      dataIndex: 'end_date',
      width: 136,
      sorter: true,
      search: false,
      render: (_, record) => {
        if (!record.end_date) {
          return '-';
        }
        const effective = resolveEffectiveStatus(record);
        if (effective.kind === 'near_due' && effective.days !== null) {
          return (
            <div>
              <div>{record.end_date}</div>
              <Typography.Text type="warning" style={{ fontSize: 12 }}>
                剩 {effective.days} 天
              </Typography.Text>
            </div>
          );
        }
        if (effective.kind === 'overdue' && effective.days !== null) {
          return (
            <div>
              <div>{record.end_date}</div>
              <Typography.Text type="danger" style={{ fontSize: 12 }}>
                脱保 {Math.abs(effective.days)} 天
              </Typography.Text>
            </div>
          );
        }
        return record.end_date;
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 80,
      align: 'center',
      render: (_, record) => {
        const effective = resolveEffectiveStatus(record);
        return (
          <Tag color={effective.color} style={{ margin: 0 }}>
            {effective.label}
          </Tag>
        );
      },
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
            <AttachmentCountIcon
              count={record.file_count}
              label="担保"
              style={{ marginRight: 0 }}
            />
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
      width: 240,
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
      title: '约定=?实缴',
      dataIndex: 'plan_form',
      width: 140,
      align: 'center',
      search: false,
      render: (_, record) => {
        if (!record.actual_form) {
          return '-';
        }
        const planText = record.plan_form
          ? enumText(BOND_PLAN_FORM, record.plan_form, record.plan_form)
          : '-';
        const actualText = enumText(
          BOND_ACTUAL_FORM,
          record.actual_form,
          record.actual_form,
        );
        const equal = planText === actualText || record.plan_form === 'any';
        return `${planText}${equal ? '=' : ' ≠ '}${actualText}`;
      },
    },
    {
      title: '开立机构',
      dataIndex: 'issuer',
      width: 140,
      search: false,
      ellipsis: true,
      render: (_, record) => {
        if (!record.issuer && !record.bond_no) {
          return '-';
        }
        return (
          <div>
            <div>{record.issuer || '-'}</div>
            {record.bond_no ? (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {record.bond_no}
              </Typography.Text>
            ) : null}
          </div>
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
      <CrudPage<BondRecord>
        title="担保管理"
        apiBase="/api/bond"
        columns={columns}
        fields={fields}
        formMode="drawer"
        scrollX={1500}
        tableSize="small"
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
        onSelectRecord={(row) => setDetail(row)}
        onRefresh={() => crudRef.current?.reload()}
      />
    </>
  );
};

export default BondPage;
