import {
  FileProtectOutlined,
  PaperClipOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import { App, Tag, Tooltip, Typography, theme } from 'antd';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  SUB_CONTRACT_TYPE,
  SUB_CONTRACT_TYPE_OPTIONS,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import { bondItemText, bondVisual, parseBondSummary } from '@/utils/bond';
import { formatAmount } from '@/utils/format';
import SubContractDetailDrawer from './components/SubContractDetailDrawer';
import {
  type BondLoadState,
  createSubContractBonds,
  describeBondCreateResult,
  describeBondSyncResult,
  SubContractBondFields,
  syncSubContractBonds,
} from './SubContractBondFields';

interface SubContractRow {
  id: number;
  version: number;
  org_name?: string | null;
  org_short_name?: string | null;
  vendor_name?: string | null;
  org_locked?: number | boolean | null;
  has_doc_downstream?: number | boolean | null;
  main_contract_name?: string | null;
  contract_name: string;
  type: string;
  status: string;
  contract_amt: string;
  settle_amt?: string | null;
  paid_amt?: string | number | null;
  invoiced_amt?: string | number | null;
  /** 服务端汇总的关联担保摘要：type:有效状态:到期日,type:有效状态:到期日 */
  bond_summary?: string | null;
  /** 服务端统计的合同附件数（归档模块白名单） */
  file_count?: number | string | null;
  sign_date?: string | null;
  start_date?: string | null;
  finish_date?: string | null;
  settle_date?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: any;
}

/** 分包单位名称快照提示：新建展示即将固化名称；编辑未换 ID 展示历史快照，换 ID 提示将更新 */
function renderVendorSnapshotHint({
  values,
  record,
  options,
}: CrudFieldExtraContext) {
  const selectedId = values.vendor_id;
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
  const idChanged = String(selectedId ?? '') !== String(record.vendor_id ?? '');
  if (idChanged) {
    return (
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        分包单位已变更：{selected ? String(selected.label) : '-'}
        ，保存后将更新合同名称快照
      </Typography.Text>
    );
  }
  return (
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
      合同记录名称：{String(record.vendor_name ?? '') || '-'}（库内快照）
    </Typography.Text>
  );
}

const fields: CrudFieldConfig[] = [
  {
    name: 'contract_name',
    label: '分包合同名称',
    type: 'text',
    required: true,
    maxLength: 500,
    span: 24,
  },
  {
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
    fillFromOption: { org_id: 'org_id' },
    span: 14,
    // 已有付款/进项票/担保/附件时禁止更换所属总包（后端同口径返回 MAIN_CONTRACT_LOCKED）
    disabledOnEdit: (record) => Boolean(record?.org_locked),
    extra: (context) => {
      const record = context.record;
      if (record?.org_locked) {
        return (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            该分包合同已有付款、进项票、担保或附件记录，不允许变更所属总包合同
          </Typography.Text>
        );
      }
      if (!record) return null;
      const changed =
        String(context.values.main_contract_id ?? '') !==
        String(record.main_contract_id ?? '');
      if (changed) {
        return (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            所属总包已变更，保存后将同步新总包的签约主体及名称快照
          </Typography.Text>
        );
      }
      return null;
    },
  },
  {
    name: 'type',
    label: '分包类型',
    type: 'segmented',
    required: true,
    // Segmented 在 value 为 undefined 时仍会高亮首项，必须显式写入默认值，否则表单校验拿不到值
    defaultValue: 'specialty',
    block: true,
    span: 10,
    options: [
      { label: '专业', value: 'specialty' },
      { label: '劳务', value: 'labor' },
      { label: '材料', value: 'material' },
      { label: '其他', value: 'service' },
    ],
  },
  {
    name: 'org_id',
    label: '签约主体',
    type: 'select',
    required: true,
    disabled: true,
    optionsUrl: '/api/options/orgs',
    extra: (context) => {
      const record = context.record;
      if (!record) {
        return (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            跟随所属总包合同自动回显
          </Typography.Text>
        );
      }
      const mainChanged =
        String(context.values.main_contract_id ?? '') !==
        String(record.main_contract_id ?? '');
      if (mainChanged) {
        return (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            所属总包已变更，保存后将同步新总包的签约主体名称快照
          </Typography.Text>
        );
      }
      return (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          合同记录名称：{String(record.org_name ?? '') || '-'}（库内快照）
        </Typography.Text>
      );
    },
  },
  {
    name: 'vendor_id',
    label: '分包单位',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/companies',
    extra: renderVendorSnapshotHint,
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
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

/** 工具栏内联筛选：状态分段 + 分包类型下拉 + 关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'status',
    options: CONTRACT_STATUS_OPTIONS,
  },
  {
    type: 'select',
    name: 'type',
    placeholder: '分包类型',
    options: SUB_CONTRACT_TYPE_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同名称 / 分包单位',
  },
];

/** 担保列图标：履约担保 / 民工担保 / 其他担保 */
const BOND_ICONS: Record<string, ReactNode> = {
  performance: <SafetyCertificateOutlined />,
  migrant_worker: <TeamOutlined />,
  other: <FileProtectOutlined />,
};

const SubContractPage: React.FC = () => {
  const { message, modal } = App.useApp();
  const { canEditModule } = useAuth();
  const canEdit = canEditModule('sub');
  const { token } = theme.useToken();
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<SubContractRow | null>(null);
  const crudRef = useRef<CrudPageApi<SubContractRow> | null>(null);
  const bondLoadStateRef = useRef<BondLoadState>('ready');
  const handleBondLoadStateChange = useCallback((state: BondLoadState) => {
    bondLoadStateRef.current = state;
  }, []);
  // 从单位管理「分包」数量跳转而来时，用单位名称预置关键字筛选
  const keyword = searchParams.get('keyword');
  const detailIdParam = searchParams.get('detailId');

  // URL 直达：?detailId=xx 自动打开详情抽屉（仅首次无 detail 时生效）
  useEffect(() => {
    if (!detailIdParam || detail) return;
    const targetId = Number(detailIdParam);
    if (!Number.isInteger(targetId) || targetId <= 0) return;
    request<{ success: boolean; data: { contract: SubContractRow } }>(
      `/api/sub/${targetId}/summary`,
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

  /** 新建分包合同后，按表单中填写的担保约定创建下游担保（待登记） */
  const handleCreated = async (
    created: SubContractRow | null,
    values: Record<string, unknown>,
  ) => {
    if (!created?.id) {
      return;
    }
    const orgId = Number(created.org_id ?? values.org_id);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return;
    }
    const result = await createSubContractBonds(created.id, orgId, values);
    const notice = describeBondCreateResult(result);
    if (!notice) {
      return;
    }
    if (notice.level === 'warning') {
      message.warning(notice.text);
    } else {
      message.success(notice.text);
    }
  };

  /** 编辑分包合同后，按表单中的担保约定同步下游担保（增/改/删） */
  const handleUpdated = async (
    row: SubContractRow,
    values: Record<string, unknown>,
  ) => {
    const refreshDetail = () =>
      setDetail((prev) => (prev && prev.id === row.id ? row : prev));
    const orgId = Number(row.org_id ?? values.org_id);
    if (!Number.isInteger(orgId) || orgId <= 0 || !row.id) {
      refreshDetail();
      return;
    }
    const result = await syncSubContractBonds(row.id, orgId, values);
    refreshDetail();
    const notice = describeBondSyncResult(result);
    if (!notice) {
      return;
    }
    if (notice.level === 'warning') {
      message.warning(notice.text);
    } else {
      message.success(notice.text);
    }
  };

  /** 解析 bond_summary（type:有效状态:到期日）并渲染担保图标 + Tooltip 说明 */
  const renderBondIcons = (summary?: string | null) => {
    const items = parseBondSummary(summary);
    if (items.length === 0) {
      return '-';
    }
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
        }}
      >
        {items.map((item) => {
          const visual = bondVisual(item);
          const color =
            visual === 'active'
              ? token.colorSuccess
              : visual === 'near_due'
                ? token.colorWarning
                : visual === 'expired' || visual === 'overdue'
                  ? token.colorError
                  : token.colorTextDisabled;
          return (
            <Tooltip key={item.type} title={bondItemText(item)}>
              <span style={{ display: 'inline-flex', color, fontSize: 16 }}>
                {BOND_ICONS[item.type] ?? <FileProtectOutlined />}
              </span>
            </Tooltip>
          );
        })}
      </div>
    );
  };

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
    record: SubContractRow | null;
    values: Record<string, unknown>;
  }) => {
    if (bondLoadStateRef.current === 'loading') {
      return '担保约定正在加载，请稍后保存';
    }
    if (bondLoadStateRef.current === 'error') {
      return '担保约定加载失败，请先点击重试，成功后再保存';
    }
    if (
      record?.has_doc_downstream &&
      String(values.vendor_id ?? '') !== String(record.vendor_id ?? '')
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

  const columns: ProColumns<SubContractRow>[] = [
    {
      title: '签约日期',
      dataIndex: 'sign_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.sign_date ?? '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 68,
      render: (_, record) => (
        <Tag color={enumColor(CONTRACT_STATUS, record.status)}>
          {enumText(CONTRACT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '分包合同名称',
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
      width: 84,
      search: false,
      ellipsis: true,
      render: (_, record) => record.org_short_name || record.org_name || '-',
    },
    {
      title: '分包单位',
      dataIndex: 'vendor_name',
      width: 230,
      search: false,
      ellipsis: true,
    },
    {
      title: '担保',
      dataIndex: 'bond_summary',
      width: 84,
      align: 'center',
      search: false,
      render: (_, record) => renderBondIcons(record.bond_summary),
    },
    {
      title: '分包类型',
      dataIndex: 'type',
      width: 84,
      render: (_, record) =>
        enumText(SUB_CONTRACT_TYPE, record.type, record.type ?? '-'),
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
      title: '付款',
      dataIndex: 'paid_amt',
      width: 106,
      search: false,
      align: 'right',
      render: (_, record) => (
        <AmountProgress
          amount={record.paid_amt}
          contractAmt={record.contract_amt}
          settleAmt={record.settle_amt}
          settleDate={record.settle_date}
        />
      ),
    },
    {
      title: '开票',
      dataIndex: 'invoiced_amt',
      width: 106,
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
      <CrudPage<SubContractRow>
        title="分包合同"
        apiBase="/api/sub"
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={1000}
        tableSize="small"
        hideActionColumn
        toolbarFilters={toolbarFilters}
        initialFilters={initialFilters}
        emptyText={{
          filtered: '没有符合条件的合同，试试调整筛选条件',
          empty: '还没有分包合同，请先从总包合同页面创建',
        }}
        apiRef={crudRef}
        canEdit={canEdit}
        recordFiles={{ biz: 'sub', dragUpload: true }}
        onUpdated={handleUpdated}
        onCreated={handleCreated}
        beforeSubmit={handleBeforeSubmit}
        formExtra={({ record, form }) => (
          <SubContractBondFields
            form={form}
            subContractId={record?.id}
            onLoadStateChange={handleBondLoadStateChange}
          />
        )}
      />
      <SubContractDetailDrawer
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

export default SubContractPage;
