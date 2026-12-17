import {
  AccountBookOutlined,
  ArrowRightOutlined,
  CalendarOutlined,
  DollarOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  HistoryOutlined,
  PaperClipOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import type { DescriptionsProps, TableProps, TabsProps } from 'antd';
import {
  Avatar,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Flex,
  Modal,
  Popconfirm,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  theme,
} from 'antd';
import dayjs from 'dayjs';
import type { FC, ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { request } from '@/api/request';
import ContractFilesPanel from '@/components/ContractFilesPanel';
import {
  BOND_ACTUAL_FORM,
  BOND_STATUS,
  BOND_TYPE,
  CONTRACT_STATUS,
  enumColor,
  enumText,
  LOG_ACTION,
  PAYMENT_STATUS,
  SUB_CONTRACT_TYPE,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';

export interface SubContractDetailRecord {
  id: number;
  version: number;
  org_id?: number | null;
  org_name?: string | null;
  org_short_name?: string | null;
  vendor_id?: number | null;
  vendor_name?: string | null;
  main_contract_id?: number | null;
  main_contract_name?: string | null;
  contract_name: string;
  type: string;
  status: string;
  contract_amt: string;
  settle_amt?: string | number | null;
  /** 服务端按合同汇总的付款合计 */
  paid_amt?: string | number | null;
  /** 服务端按合同汇总的进项开票合计 */
  invoiced_amt?: string | number | null;
  /** 关联担保摘要：type:status,type:status */
  bond_summary?: string | null;
  sign_date?: string | null;
  start_date?: string | null;
  finish_date?: string | null;
  settle_date?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: unknown;
}

export interface SubContractDetailDrawerProps {
  open: boolean;
  record: SubContractDetailRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
}

interface RelatedRow {
  id: number;
  [key: string]: any;
}

interface ContractLogRow {
  id: number;
  action: string;
  operator_name?: string | null;
  changes?: unknown;
  created_at?: string | null;
  [key: string]: any;
}

interface RelationCounts {
  pay: number;
  in: number;
  bond: number;
  file: number;
}

interface LogChangeRow {
  key: string;
  field: string;
  before: string;
  after: string;
}

interface ParsedLogChanges {
  isDiff: boolean;
  rows: LogChangeRow[];
}

interface StatCardItem {
  key: string;
  label: string;
  hint?: string;
  value: number;
  caption?: string;
  pct?: number | null;
}

interface FileModuleOption {
  value: string;
  label: string;
  host_scope?: string;
}

const LOG_FIELD_LABELS: Record<string, string> = {
  id: 'ID',
  org_id: '签约主体',
  org_name: '签约主体',
  vendor_id: '分包/供应单位',
  vendor_name: '分包/供应单位',
  main_contract_id: '关联总包合同',
  main_contract_name: '关联总包合同',
  contract_name: '分包合同名称',
  type: '类型',
  status: '合同状态',
  contract_amt: '合同金额',
  settle_amt: '结算金额',
  sign_date: '签约日期',
  start_date: '开工日期',
  finish_date: '竣工日期',
  settle_date: '结算日期',
  remarks: '备注',
};

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** 解析 op_logs.changes：更新是 {字段:{before,after}}，新建/删除是字段快照 */
function parseLogChanges(changes: unknown): ParsedLogChanges | null {
  let data: unknown = changes;
  if (typeof changes === 'string') {
    try {
      data = JSON.parse(changes);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const entries = Object.entries(data as Record<string, unknown>);
  if (entries.length === 0) return null;
  const isDiff = entries.some(
    ([, value]) =>
      Boolean(value) &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      (Object.hasOwn(value as object, 'before') ||
        Object.hasOwn(value as object, 'after')),
  );
  const rows: LogChangeRow[] = entries.map(([key, value]) => {
    const field = LOG_FIELD_LABELS[key] ?? key;
    if (isDiff && value && typeof value === 'object' && !Array.isArray(value)) {
      const diff = value as { before?: unknown; after?: unknown };
      return {
        key,
        field,
        before: stringifyValue(diff.before),
        after: stringifyValue(diff.after),
      };
    }
    return {
      key,
      field,
      before: '-',
      after: stringifyValue(value),
    };
  });
  return { isDiff, rows };
}

function formatChanges(changes: unknown): string {
  if (changes === null || changes === undefined || changes === '') {
    return '-';
  }
  if (typeof changes === 'string') {
    try {
      return JSON.stringify(JSON.parse(changes), null, 2);
    } catch {
      return changes;
    }
  }
  return JSON.stringify(changes, null, 2);
}

const PAY_COLUMNS: TableProps<RelatedRow>['columns'] = [
  {
    title: '付款日期',
    dataIndex: 'pay_date',
    width: 96,
    render: (_, record) => record.pay_date ?? '-',
  },
  {
    title: '付款金额',
    dataIndex: 'pay_amt',
    width: 110,
    align: 'right',
    render: (_, record) => record.pay_amt ?? '-',
  },
  {
    title: '付款状态',
    dataIndex: 'status',
    width: 88,
    render: (_, record) => (
      <Tag color={enumColor(PAYMENT_STATUS, record.status)}>
        {enumText(PAYMENT_STATUS, record.status, record.status ?? '-')}
      </Tag>
    ),
  },
  {
    title: '申请日期',
    dataIndex: 'apply_date',
    width: 96,
    render: (_, record) => record.apply_date ?? '-',
  },
  {
    title: '付款方',
    dataIndex: 'payer_name',
    width: 150,
    ellipsis: true,
    render: (_, record) => record.payer_name || '-',
  },
  {
    title: '收款方',
    dataIndex: 'payee_name',
    width: 150,
    ellipsis: true,
    render: (_, record) => record.payee_name || '-',
  },
  {
    title: '收款账户',
    dataIndex: 'acct_name',
    width: 190,
    render: (_, record) => {
      const lines = [record.acct_name, record.acct_bank, record.acct_no].filter(
        Boolean,
      );
      if (lines.length === 0) return '-';
      return (
        <Flex vertical>
          {record.acct_name ? (
            <Typography.Text ellipsis>{record.acct_name}</Typography.Text>
          ) : null}
          {record.acct_bank ? (
            <Typography.Text type="secondary" ellipsis>
              {record.acct_bank}
            </Typography.Text>
          ) : null}
          {record.acct_no ? (
            <Typography.Text type="secondary" ellipsis>
              {record.acct_no}
            </Typography.Text>
          ) : null}
        </Flex>
      );
    },
  },
  {
    title: '备注',
    dataIndex: 'remarks',
    width: 140,
    ellipsis: true,
    render: (_, record) => record.remarks || '-',
  },
];

const BOND_COLUMNS: TableProps<RelatedRow>['columns'] = [
  {
    title: '担保类型',
    dataIndex: 'type',
    width: 100,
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
    width: 88,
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
    align: 'right',
    render: (_, record) => record.plan_amt ?? '-',
  },
  {
    title: '实缴金额',
    dataIndex: 'actual_amt',
    width: 100,
    align: 'right',
    render: (_, record) => record.actual_amt ?? '-',
  },
  {
    title: '实缴形式',
    dataIndex: 'actual_form',
    width: 88,
    render: (_, record) =>
      record.actual_form
        ? enumText(BOND_ACTUAL_FORM, record.actual_form, record.actual_form)
        : '-',
  },
  {
    title: '开立机构',
    dataIndex: 'issuer',
    width: 120,
    ellipsis: true,
    render: (_, record) => record.issuer || '-',
  },
  {
    title: '生效日期',
    dataIndex: 'start_date',
    width: 96,
    render: (_, record) => record.start_date ?? '-',
  },
  {
    title: '到期日期',
    dataIndex: 'end_date',
    width: 96,
    render: (_, record) => record.end_date ?? '-',
  },
  {
    title: '备注',
    dataIndex: 'remarks',
    width: 140,
    ellipsis: true,
    render: (_, record) => record.remarks || '-',
  },
];

const INVOICE_IN_COLUMNS: TableProps<RelatedRow>['columns'] = [
  {
    title: '发票号码',
    dataIndex: 'inv_no',
    width: 140,
    ellipsis: true,
    render: (_, record) => record.inv_no || '-',
  },
  {
    title: '开票日期',
    dataIndex: 'inv_date',
    width: 96,
    render: (_, record) => record.inv_date ?? '-',
  },
  {
    title: '发票金额',
    dataIndex: 'inv_amt',
    width: 105,
    align: 'right',
    render: (_, record) => record.inv_amt ?? '-',
  },
  {
    title: '税率(%)',
    dataIndex: 'tax_rate',
    width: 72,
    align: 'right',
    render: (_, record) =>
      record.tax_rate === null ||
      record.tax_rate === undefined ||
      record.tax_rate === ''
        ? '-'
        : `${record.tax_rate}%`,
  },
  {
    title: '购买方',
    dataIndex: 'buyer_name',
    width: 140,
    ellipsis: true,
    render: (_, record) => record.buyer_name || '-',
  },
  {
    title: '销售方',
    dataIndex: 'seller_name',
    width: 140,
    ellipsis: true,
    render: (_, record) => record.seller_name || '-',
  },
  {
    title: '备注',
    dataIndex: 'remarks',
    width: 140,
    ellipsis: true,
    render: (_, record) => record.remarks || '-',
  },
];

/** 关联业务表格：按分包合同 ID 加载对应模块列表 */
const RelatedTable: FC<{
  subContractId: number;
  url: string;
  columns: TableProps<RelatedRow>['columns'];
  /** 需要汇总合计金额的字段 */
  amountField?: string;
}> = ({ subContractId, url, columns, amountField }) => {
  const [rows, setRows] = useState<RelatedRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    request<{ success: boolean; data: RelatedRow[] }>(url, {
      method: 'GET',
      params: { current: 1, pageSize: 100, sub_contract_id: subContractId },
    })
      .then((res) => {
        if (!cancelled) setRows(res.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subContractId, url]);

  const amountTotal = amountField
    ? rows.reduce((sum, row) => sum + (Number(row[amountField]) || 0), 0)
    : null;

  return (
    <Card variant="borderless" styles={{ body: { padding: 16 } }}>
      {amountTotal !== null ? (
        <Typography.Text
          type="secondary"
          style={{ display: 'block', marginBottom: 12 }}
        >
          共 {rows.length} 笔，合计金额：{amountTotal.toFixed(2)}
        </Typography.Text>
      ) : null}
      <Table<RelatedRow>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 'max-content' }}
        pagination={
          rows.length > 10
            ? { pageSize: 10, showSizeChanger: false, showTotal: undefined }
            : false
        }
      />
    </Card>
  );
};

/** 合同附件只展示分包合同自身归档模块，业务单据附件模块不在下拉出现 */
const ARCHIVE_FILE_MODULE_KEYS = new Set(['sub_contract']);

const FILE_MODULE_FALLBACK: FileModuleOption[] = [
  { value: 'sub_contract', label: '分包合同附件', host_scope: 'SUB' },
];

/** 分包合同「合同附件」标签页：仅展示 SUB/BOTH 归属的文件模块 */
const SubContractFilesTab: FC<{
  mainContractId: number;
  subContractId: number;
}> = ({ mainContractId, subContractId }) => {
  const [modules, setModules] =
    useState<FileModuleOption[]>(FILE_MODULE_FALLBACK);
  const [moduleKey, setModuleKey] = useState('sub_contract');

  useEffect(() => {
    let cancelled = false;
    request<{ success: boolean; data: FileModuleOption[] }>(
      '/api/options/file-modules',
      { method: 'GET' },
    )
      .then((res) => {
        if (cancelled) return;
        const rows = (res.data ?? [])
          .filter(
            (item) => item.host_scope === 'SUB' || item.host_scope === 'BOTH',
          )
          .filter((item) => ARCHIVE_FILE_MODULE_KEYS.has(item.value));
        if (rows.length > 0) {
          setModules(rows);
          setModuleKey((prev) =>
            rows.some((item) => item.value === prev) ? prev : rows[0].value,
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Flex vertical gap="small">
      <Space size="small">
        <Typography.Text type="secondary">文件模块</Typography.Text>
        <Select
          value={moduleKey}
          onChange={(value) => setModuleKey(value)}
          options={modules}
          style={{ width: 220 }}
        />
      </Space>
      {moduleKey ? (
        <ContractFilesPanel
          key={`${subContractId}-${moduleKey}`}
          mainContractId={mainContractId}
          subContractId={subContractId}
          fileModule={moduleKey}
          hostScope="SUB"
          canEdit
        />
      ) : null}
    </Flex>
  );
};

/** 操作日志变更内容：更新按字段对比展示，新建/删除按快照展示 */
const LogChangeDetail: FC<{ changes: unknown }> = ({ changes }) => {
  const parsed = useMemo(() => parseLogChanges(changes), [changes]);
  if (!parsed) {
    return (
      <pre
        style={{
          maxHeight: 420,
          overflow: 'auto',
          margin: 0,
          fontSize: 12,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
        }}
      >
        {formatChanges(changes)}
      </pre>
    );
  }
  const columns: TableProps<LogChangeRow>['columns'] = parsed.isDiff
    ? [
        { title: '字段', dataIndex: 'field', width: 140 },
        { title: '变更前', dataIndex: 'before' },
        { title: '变更后', dataIndex: 'after' },
      ]
    : [
        { title: '字段', dataIndex: 'field', width: 160 },
        { title: '内容', dataIndex: 'after' },
      ];
  return (
    <Table<LogChangeRow>
      rowKey="key"
      size="small"
      pagination={false}
      dataSource={parsed.rows}
      columns={columns}
      scroll={{ y: 420 }}
    />
  );
};

/** 分包合同操作日志表格 */
const SubContractLogsTable: FC<{ subContractId: number }> = ({
  subContractId,
}) => {
  const [rows, setRows] = useState<ContractLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [logDetail, setLogDetail] = useState<ContractLogRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    request<{ success: boolean; data: ContractLogRow[] }>(
      `/api/sub/${subContractId}/logs`,
      { method: 'GET' },
    )
      .then((res) => {
        if (!cancelled) setRows(res.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subContractId]);

  const columns: TableProps<ContractLogRow>['columns'] = [
    {
      title: '时间',
      dataIndex: 'created_at',
      width: 165,
      render: (_, record) => record.created_at ?? '-',
    },
    {
      title: '操作',
      dataIndex: 'action',
      width: 80,
      render: (_, record) =>
        enumText(LOG_ACTION, record.action, record.action ?? '-'),
    },
    {
      title: '操作人',
      dataIndex: 'operator_name',
      width: 110,
      render: (_, record) => record.operator_name || '-',
    },
    {
      title: '变更内容',
      dataIndex: 'changes',
      width: 90,
      render: (_, record) =>
        record.changes ? (
          <Button type="link" size="small" onClick={() => setLogDetail(record)}>
            查看
          </Button>
        ) : (
          '-'
        ),
    },
  ];

  return (
    <>
      <Card variant="borderless" styles={{ body: { padding: 16 } }}>
        <Table<ContractLogRow>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          columns={columns}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      </Card>
      <Modal
        title="变更内容"
        open={Boolean(logDetail)}
        onCancel={() => setLogDetail(null)}
        footer={null}
        width={640}
        destroyOnHidden
        mask={{ closable: false }}
      >
        {logDetail ? <LogChangeDetail changes={logDetail.changes} /> : null}
      </Modal>
    </>
  );
};

/** 分包合同「基本信息」标签页：身份、金额进度、关键日期、合同信息 */
const BasicInfoCard: FC<{ record: SubContractDetailRecord }> = ({ record }) => {
  const { token } = theme.useToken();
  const contractAmt = Number(record.contract_amt) || 0;
  const settleAmt = Number(record.settle_amt) || 0;
  const paidAmt = Number(record.paid_amt) || 0;
  const invoicedAmt = Number(record.invoiced_amt) || 0;
  const amountBase = settleAmt > 0 ? settleAmt : contractAmt;
  const paidPct = amountBase > 0 ? (paidAmt / amountBase) * 100 : null;
  const invoicedPct = amountBase > 0 ? (invoicedAmt / amountBase) * 100 : null;

  const statCards: StatCardItem[] = [
    {
      key: 'contract',
      label: '合同金额',
      value: contractAmt,
      caption: `签约日期 ${record.sign_date || '-'}`,
    },
    {
      key: 'settle',
      label: '结算金额',
      value: settleAmt,
      caption: `结算日期 ${record.settle_date || '-'}`,
    },
    {
      key: 'pay',
      label: '付款总额',
      value: paidAmt,
      pct: paidPct,
      caption: amountBase > 0 ? undefined : '无金额基数',
      hint: '占比基数：有结算金额时按结算金额，否则按合同金额',
    },
    {
      key: 'invoice',
      label: '开票总额',
      value: invoicedAmt,
      pct: invoicedPct,
      caption: amountBase > 0 ? undefined : '无金额基数',
      hint: '占比基数：有结算金额时按结算金额，否则按合同金额',
    },
  ];

  /** 卡片配色：主题 token 浅背景 + 主色圆形图标，四张卡各自呼应业务语义 */
  const statAccents: Record<
    string,
    { bg: string; iconBg: string; icon: ReactNode }
  > = {
    contract: {
      bg: token.colorPrimaryBg,
      iconBg: token.colorPrimary,
      icon: <FileTextOutlined />,
    },
    settle: {
      bg: token.colorInfoBg,
      iconBg: token.colorInfo,
      icon: <AccountBookOutlined />,
    },
    pay: {
      bg: token.colorWarningBg,
      iconBg: token.colorWarning,
      icon: <DollarOutlined />,
    },
    invoice: {
      bg: token.colorSuccessBg,
      iconBg: token.colorSuccess,
      icon: <FileDoneOutlined />,
    },
  };

  const durationDays =
    record.start_date && record.finish_date
      ? dayjs(record.finish_date).diff(dayjs(record.start_date), 'day')
      : null;
  const durationAbnormal = durationDays !== null && durationDays < 0;

  const dateItems: DescriptionsProps['items'] = [
    {
      key: 'sign_date',
      label: '签约日期',
      children: record.sign_date ?? '-',
    },
    {
      key: 'start_date',
      label: '开工日期',
      children: record.start_date ?? '-',
    },
    {
      key: 'finish_date',
      label: '竣工日期',
      children: record.finish_date ?? '-',
    },
    {
      key: 'duration',
      label: '工期',
      children:
        durationDays === null ? (
          '-'
        ) : (
          <Typography.Text type={durationAbnormal ? 'warning' : undefined}>
            {Math.abs(durationDays)} 天
            {durationAbnormal ? '（竣工早于开工）' : ''}
          </Typography.Text>
        ),
    },
    {
      key: 'settle_date',
      label: '结算日期',
      children: record.settle_date ?? '-',
    },
  ];

  const infoItems: DescriptionsProps['items'] = [
    {
      key: 'main_contract_name',
      label: '关联总包合同',
      span: 2,
      children: record.main_contract_name || '-',
    },
    {
      key: 'org_name',
      label: '签约主体',
      children: record.org_name || '-',
    },
    {
      key: 'vendor_name',
      label: '分包/供应单位',
      children: record.vendor_name || '-',
    },
    {
      key: 'remarks',
      label: '备注',
      span: 2,
      children: (
        <span style={{ whiteSpace: 'pre-wrap' }}>{record.remarks || '-'}</span>
      ),
    },
  ];

  return (
    <Card variant="borderless" style={{ borderRadius: 8 }}>
      <Flex vertical gap={20}>
        {/* 身份区：合同名称 + 状态/类型，下面一行展示签约双方流向 */}
        <Flex vertical gap={8}>
          <Flex align="center" gap={8} wrap>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {record.contract_name || '-'}
            </Typography.Title>
            <Tag color={enumColor(CONTRACT_STATUS, record.status)}>
              {enumText(CONTRACT_STATUS, record.status, record.status ?? '-')}
            </Tag>
            {record.type ? (
              <Tag color={enumColor(SUB_CONTRACT_TYPE, record.type)}>
                {enumText(SUB_CONTRACT_TYPE, record.type, record.type)}
              </Tag>
            ) : null}
          </Flex>
          <Flex align="center" gap={8} wrap>
            <Typography.Text type="secondary">签约主体</Typography.Text>
            <Typography.Text strong>{record.org_name || '-'}</Typography.Text>
            <ArrowRightOutlined
              style={{ fontSize: 12, color: token.colorTextTertiary }}
            />
            <Typography.Text type="secondary">分包/供应单位</Typography.Text>
            <Typography.Text strong>
              {record.vendor_name || '-'}
            </Typography.Text>
          </Flex>
        </Flex>

        {/* 金额概览：合同额 / 结算额 / 付款进度 / 开票进度 */}
        <Row gutter={[12, 12]}>
          {statCards.map((card) => {
            const hasValue = Number.isFinite(card.value) && card.value > 0;
            const over =
              card.pct !== null && card.pct !== undefined && card.pct > 100;
            const accent = statAccents[card.key];
            const title = card.hint ? (
              <Tooltip title={card.hint}>
                <span style={{ cursor: 'help' }}>{card.label}</span>
              </Tooltip>
            ) : (
              card.label
            );
            return (
              <Col key={card.key} xs={24} sm={12} xl={6}>
                <Card
                  size="small"
                  hoverable
                  variant="borderless"
                  style={{ height: '100%', borderRadius: 10 }}
                  styles={{
                    body: { padding: '14px 16px' },
                    root: { background: accent?.bg },
                  }}
                >
                  <Flex align="center" justify="space-between" gap={8}>
                    <Statistic
                      title={title}
                      value={hasValue ? card.value : '-'}
                      prefix={hasValue ? '¥' : undefined}
                      precision={hasValue ? 2 : undefined}
                      styles={{
                        content: {
                          fontSize: 18,
                          fontWeight: 600,
                          color: over ? token.colorError : undefined,
                        },
                      }}
                    />
                    {accent ? (
                      <Avatar
                        shape="circle"
                        size={40}
                        icon={accent.icon}
                        style={{
                          flexShrink: 0,
                          background: accent.iconBg,
                          color: token.colorTextLightSolid,
                        }}
                      />
                    ) : null}
                  </Flex>
                  <div
                    style={{
                      minHeight: 22,
                      marginTop: 6,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    {card.pct !== null && card.pct !== undefined ? (
                      <Progress
                        percent={Math.min(Math.max(card.pct, 0), 100)}
                        format={() => `${(card.pct ?? 0).toFixed(2)}%`}
                        status={over ? 'exception' : 'normal'}
                        size={['100%', 6]}
                        strokeColor={over ? token.colorError : accent?.iconBg}
                        railColor={token.colorBgContainer}
                        style={{ marginBottom: 0 }}
                      />
                    ) : card.caption ? (
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: 12 }}
                      >
                        {card.caption}
                      </Typography.Text>
                    ) : null}
                  </div>
                </Card>
              </Col>
            );
          })}
        </Row>

        {/* 关键日期与工期 */}
        <Flex vertical gap={8}>
          <Space size={6}>
            <CalendarOutlined />
            <Typography.Text strong>关键日期</Typography.Text>
          </Space>
          <Descriptions
            size="small"
            colon={false}
            column={{ xs: 1, sm: 2, lg: 4 }}
            items={dateItems}
          />
        </Flex>

        {/* 合同信息明细 */}
        <Descriptions
          bordered
          size="small"
          column={{ xs: 1, sm: 2 }}
          styles={{
            label: { width: 110, whiteSpace: 'nowrap' },
            content: { wordBreak: 'break-word' },
          }}
          items={infoItems}
        />

        {/* 审计信息弱化处理 */}
        <Flex
          justify="space-between"
          gap={8}
          wrap
          style={{
            paddingTop: 12,
            borderTop: `1px solid ${token.colorBorderSecondary}`,
          }}
        >
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            创建时间：{record.created_at ?? '-'}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            更新时间：{record.updated_at ?? '-'}
          </Typography.Text>
        </Flex>
      </Flex>
    </Card>
  );
};

/** 分包合同详情抽屉：基本信息 + 关联业务标签页（付款/下游担保/开票/附件）+ 操作日志 */
const SubContractDetailDrawer: FC<SubContractDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
}) => {
  const [activeKey, setActiveKey] = useState('basic');
  const [counts, setCounts] = useState<RelationCounts | null>(null);
  const { canAccessModule } = useAuth();
  const { token } = theme.useToken();
  const recordId = record?.id;

  useEffect(() => {
    if (!open || !recordId) {
      return;
    }
    setActiveKey('basic');
    setCounts(null);
    let cancelled = false;
    request<{ success: boolean; data: RelationCounts }>(
      `/api/sub/${recordId}/relation-counts`,
      { method: 'GET' },
    )
      .then((res) => {
        if (!cancelled) setCounts(res.data ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, recordId]);

  const withCount = (label: string, count?: number) =>
    count === undefined ? label : `${label} (${count})`;

  const mainContractId = record?.main_contract_id ?? null;

  const tabItems: TabsProps['items'] = record
    ? [
        {
          key: 'basic',
          label: '基本信息',
          icon: <FileTextOutlined />,
          children: <BasicInfoCard record={record} />,
        },
        ...(canAccessModule('pay')
          ? [
              {
                key: 'pay',
                label: withCount('付款记录', counts?.pay),
                icon: <DollarOutlined />,
                children: (
                  <RelatedTable
                    subContractId={record.id}
                    url="/api/pay"
                    columns={PAY_COLUMNS}
                    amountField="pay_amt"
                  />
                ),
              },
            ]
          : []),
        ...(canAccessModule('bond')
          ? [
              {
                key: 'bond',
                label: withCount('下游担保', counts?.bond),
                icon: <SafetyCertificateOutlined />,
                children: (
                  <RelatedTable
                    subContractId={record.id}
                    url="/api/bond"
                    columns={BOND_COLUMNS}
                  />
                ),
              },
            ]
          : []),
        ...(canAccessModule('in')
          ? [
              {
                key: 'in',
                label: withCount('开票记录', counts?.in),
                icon: <FileDoneOutlined />,
                children: (
                  <RelatedTable
                    subContractId={record.id}
                    url="/api/in"
                    columns={INVOICE_IN_COLUMNS}
                    amountField="inv_amt"
                  />
                ),
              },
            ]
          : []),
        ...(canAccessModule('file') && mainContractId
          ? [
              {
                key: 'file',
                label: withCount('合同附件', counts?.file),
                icon: <PaperClipOutlined />,
                children: (
                  <Card variant="borderless" styles={{ body: { padding: 16 } }}>
                    <SubContractFilesTab
                      mainContractId={mainContractId}
                      subContractId={record.id}
                    />
                  </Card>
                ),
              },
            ]
          : []),
        {
          key: 'log',
          label: '操作日志',
          icon: <HistoryOutlined />,
          children: <SubContractLogsTable subContractId={record.id} />,
        },
      ]
    : [];

  return (
    <Drawer
      title={
        <Space size={8}>
          <FileTextOutlined />
          <span>分包合同详情</span>
        </Space>
      }
      open={open}
      size="min(1080px, 100vw)"
      onClose={onClose}
      destroyOnHidden
      styles={{
        body: {
          padding: '16px 24px',
          background: token.colorBgLayout,
        },
        footer: { background: token.colorBgContainer },
      }}
      footer={
        <Flex align="center" justify="space-between" gap={12}>
          <div>
            {onDelete ? (
              <Popconfirm
                title="确定删除该分包合同吗？"
                okText="删除"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                onConfirm={() => onDelete()}
              >
                <Button danger>删除</Button>
              </Popconfirm>
            ) : null}
          </div>
          <Space>
            {onEdit ? (
              <Button type="primary" onClick={onEdit}>
                编辑
              </Button>
            ) : null}
            <Button onClick={onClose}>关闭</Button>
          </Space>
        </Flex>
      }
    >
      {record ? (
        <Tabs activeKey={activeKey} onChange={setActiveKey} items={tabItems} />
      ) : null}
    </Drawer>
  );
};

export default SubContractDetailDrawer;
