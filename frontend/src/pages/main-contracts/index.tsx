import { PaperClipOutlined } from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import { App, Tag, Tooltip, Typography, theme } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { request } from '@/api/request';
import AmountProgress from '@/components/AmountProgress';
import type {
  CrudFieldConfig,
  CrudFieldExtraContext,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  CONTRACT_STATUS,
  CONTRACT_STATUS_OPTIONS,
  enumColor,
  enumText,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import { formatAmount } from '@/utils/format';
import MainContractDetailDrawer from './components/MainContractDetailDrawer';

interface MainContractRow {
  id: number;
  version: number;
  org_name?: string | null;
  org_short_name?: string | null;
  client_name?: string | null;
  org_locked?: number | boolean | null;
  has_doc_downstream?: number | boolean | null;
  contract_name: string;
  status: string;
  contract_amt: string;
  settle_amt?: string | null;
  received_amt?: string | number | null;
  invoiced_amt?: string | number | null;
  sign_date?: string | null;
  /** 服务端统计的合同附件数（归档模块白名单） */
  file_count?: number | string | null;
  start_date?: string | null;
  finish_date?: string | null;
  settle_date?: string | null;
  warranty_years?: string | null;
  warranty_date?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: any;
}

/** 合同双方名称快照提示：新建展示即将固化名称；编辑未换 ID 展示历史快照，换 ID 提示将更新 */
function renderPartySnapshotHint(
  { values, record, options }: CrudFieldExtraContext,
  idField: string,
  snapshotField: string,
  roleLabel: string,
) {
  const selectedId = values[idField];
  const selected = options.find(
    (item) => String(item.value) === String(selectedId),
  );
  if (!record) {
    return selected ? (
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        即将固化名称：{String(selected.label)}
      </Typography.Text>
    ) : null;
  }
  const idChanged = String(selectedId ?? '') !== String(record[idField] ?? '');
  if (idChanged) {
    return (
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {roleLabel}已变更：{selected ? String(selected.label) : '-'}
        ，保存后将更新合同名称快照
      </Typography.Text>
    );
  }
  return (
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
      合同记录名称：{String(record[snapshotField] ?? '') || '-'}（库内快照）
    </Typography.Text>
  );
}

const fields: CrudFieldConfig[] = [
  {
    name: 'org_id',
    label: '签约主体',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/orgs',
    // 已有下游记录或附件时禁止变更我方主体（后端同口径返回 ORG_LOCKED）
    disabledOnEdit: (record) => Boolean(record?.org_locked),
    extra: (context) => {
      const record = context.record;
      if (record?.org_locked) {
        return (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            该合同已有下游业务记录或附件，不允许变更我方主体；合同记录名称：
            {String(record.org_name ?? '') || '-'}
          </Typography.Text>
        );
      }
      return renderPartySnapshotHint(context, 'org_id', 'org_name', '签约主体');
    },
  },
  {
    name: 'client_id',
    label: '发包单位',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/companies',
    extra: (context) =>
      renderPartySnapshotHint(context, 'client_id', 'client_name', '发包单位'),
  },
  {
    name: 'contract_name',
    label: '合同名称',
    type: 'text',
    required: true,
    maxLength: 500,
    span: 24,
  },
  {
    name: 'contract_amt',
    label: '合同金额',
    type: 'decimal',
    required: true,
    min: 0,
  },
  { name: 'sign_date', label: '签约日期', type: 'date' },
  { name: 'settle_amt', label: '结算金额', type: 'decimal', min: 0 },
  {
    name: 'settle_date',
    label: '结算日期',
    type: 'date',
    notBefore: { field: 'start_date', message: '结算日期不能早于开工日期' },
    dependencies: ['settle_amt'],
    rules: [
      ({ getFieldValue }) => ({
        validator: (_rule: unknown, value: unknown) => {
          const hasDate = Boolean(value);
          const hasAmt = Number(getFieldValue('settle_amt')) > 0;
          return hasDate === hasAmt
            ? Promise.resolve()
            : Promise.reject(
                new Error('结算日期与结算金额必须同时填写，且结算金额大于 0'),
              );
        },
      }),
    ],
  },
  { name: 'start_date', label: '开工日期', type: 'date' },
  {
    name: 'finish_date',
    label: '竣工日期',
    type: 'date',
    notBefore: { field: 'start_date', message: '竣工日期不能早于开工日期' },
  },
  {
    name: 'warranty_years',
    label: '保修年限（年）',
    type: 'decimal',
    precision: 1,
    min: 0,
    max: 99.9,
  },
  {
    name: 'warranty_date',
    label: '保修截止日期',
    type: 'date',
    notBefore: {
      field: 'finish_date',
      message: '保修截止日期不能早于竣工日期',
    },
  },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

/** 工具栏内联筛选：状态分段 + 关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'status',
    options: CONTRACT_STATUS_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同名称 / 发包单位',
  },
];

const MainContractPage: React.FC = () => {
  const { modal } = App.useApp();
  const { canEditModule } = useAuth();
  const canEdit = canEditModule('main');
  const { token } = theme.useToken();
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<MainContractRow | null>(null);
  const crudRef = useRef<CrudPageApi<MainContractRow> | null>(null);
  // 从单位管理「总包」数量跳转而来时，用单位名称预置关键字筛选
  const keyword = searchParams.get('keyword');
  const detailIdParam = searchParams.get('detailId');

  // URL 直达：?detailId=xx 自动打开详情抽屉（仅首次无 detail 时生效）
  useEffect(() => {
    if (!detailIdParam || detail) return;
    const targetId = Number(detailIdParam);
    if (!Number.isInteger(targetId) || targetId <= 0) return;
    request<{ success: boolean; data: { contract: MainContractRow } }>(
      `/api/main/${targetId}/summary`,
      { method: 'GET' },
    )
      .then((res) => {
        if (res.data?.contract) setDetail(res.data.contract);
      })
      .catch(() => {});
  }, [detailIdParam, detail]);

  const handleDetailClose = () => {
    setDetail(null);
    if (detailIdParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('detailId');
      setSearchParams(next, { replace: true });
    }
  };
  const initialFilters = useMemo(
    () => (keyword ? { keyword } : undefined),
    [keyword],
  );

  const handleDetailEdit = () => {
    if (detail) {
      crudRef.current?.openEdit(detail);
    }
  };

  /** 更正合同对方前的强确认：已有下游单据时提示历史快照不会自动修改 */
  const confirmCounterpartyChange = () =>
    new Promise<boolean>((resolve) => {
      modal.confirm({
        title: '确认更正合同对方？',
        content:
          '该合同已有下游关联单据，更正合同对方不会自动修改历史收付款和发票中的抬头/收付款方快照，请确认是否继续。',
        okText: '继续',
        cancelText: '取消',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });

  const handleBeforeSubmit = async ({
    record,
    values,
  }: {
    record: MainContractRow | null;
    values: Record<string, unknown>;
  }) => {
    if (
      record?.has_doc_downstream &&
      String(values.client_id ?? '') !== String(record.client_id ?? '')
    ) {
      const ok = await confirmCounterpartyChange();
      if (!ok) return '已取消更正合同对方';
    }
    return null;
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

  const columns: ProColumns<MainContractRow>[] = [
    {
      title: '签约日期',
      dataIndex: 'sign_date',
      width: 94,
      align: 'center',
      sorter: true,
      search: false,
      render: (_, record) => record.sign_date ?? '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      align: 'center',
      width: 70,
      render: (_, record) => (
        <Tag color={enumColor(CONTRACT_STATUS, record.status)}>
          {enumText(CONTRACT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '合同名称',
      dataIndex: 'contract_name',
      search: false,
      render: (_, record) => {
        const fileCount = Number(record.file_count) || 0;
        return (
          <Typography.Paragraph
            ellipsis={{ rows: 2, tooltip: record.contract_name }}
            style={{ marginBottom: 0, lineHeight: '20px', textAlign: 'left' }}
          >
            {fileCount > 0 ? (
              <Tooltip title={`已上传 ${fileCount} 个合同附件`}>
                <PaperClipOutlined
                  style={{ marginRight: 4, color: token.colorTextSecondary }}
                />
              </Tooltip>
            ) : null}
            <Typography.Link
              title={record.contract_name}
              onClick={() => setDetail(record)}
            >
              {record.contract_name}
            </Typography.Link>
          </Typography.Paragraph>
        );
      },
    },
    {
      title: '签约主体',
      dataIndex: 'org_name',
      width: 80,
      align: 'center',
      search: false,
      ellipsis: true,
      render: (_, record) => record.org_short_name || record.org_name || '-',
    },
    {
      title: '发包单位',
      dataIndex: 'client_name',
      width: 230,
      search: false,
      ellipsis: true,
    },
    {
      title: '开工日期',
      dataIndex: 'start_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.start_date ?? '-',
    },
    {
      title: '竣工日期',
      dataIndex: 'finish_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.finish_date ?? '-',
    },
    {
      title: '合同金额',
      dataIndex: 'contract_amt',
      width: 110,
      search: false,
      align: 'right',
      render: (_, record) => formatAmount(record.contract_amt),
    },
    {
      title: '结算金额',
      dataIndex: 'settle_amt',
      width: 110,
      search: false,
      align: 'right',
      render: (_, record) => formatAmount(record.settle_amt),
    },
    {
      title: '收款',
      dataIndex: 'received_amt',
      width: 120,
      search: false,
      align: 'right',
      render: (_, record) => (
        <AmountProgress
          amount={record.received_amt}
          contractAmt={record.contract_amt}
          settleAmt={record.settle_amt}
          settleDate={record.settle_date}
        />
      ),
    },
    {
      title: '开票',
      dataIndex: 'invoiced_amt',
      width: 120,
      search: false,
      align: 'right',
      render: (_, record) => (
        <AmountProgress
          amount={record.invoiced_amt}
          contractAmt={record.contract_amt}
          settleAmt={record.settle_amt}
          settleDate={record.settle_date}
        />
      ),
    },
  ];

  return (
    <>
      <CrudPage<MainContractRow>
        title="总包合同"
        apiBase="/api/main"
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={936}
        tableSize="small"
        hideActionColumn
        toolbarFilters={toolbarFilters}
        initialFilters={initialFilters}
        emptyText={{
          filtered: '没有符合条件的合同，试试调整筛选条件',
          empty: '还没有总包合同，请先创建单位后再新建总包合同',
        }}
        apiRef={crudRef}
        canEdit={canEdit}
        recordFiles={{ biz: 'main', dragUpload: true }}
        beforeSubmit={handleBeforeSubmit}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <MainContractDetailDrawer
        open={Boolean(detail)}
        record={detail}
        onClose={handleDetailClose}
        onEdit={canEdit ? handleDetailEdit : undefined}
        onDelete={canEdit ? handleDetailDelete : undefined}
        onChanged={() => crudRef.current?.reload()}
      />
    </>
  );
};

export default MainContractPage;
