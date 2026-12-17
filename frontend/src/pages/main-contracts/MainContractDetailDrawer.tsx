import {
  ArrowRightOutlined,
  CalendarOutlined,
  DollarOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  HistoryOutlined,
  PaperClipOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { DescriptionsProps, TableProps, TabsProps } from 'antd';
import {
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
import type { FC } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { request } from '@/api/request';
import ContractFilesPanel from '@/components/ContractFilesPanel';
import {
  BOND_STATUS,
  BOND_TYPE,
  CONTRACT_STATUS,
  enumColor,
  enumText,
  LOG_ACTION,
  RECEIPT_STATUS,
  SUB_CONTRACT_TYPE,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';

export interface MainContractDetailRecord {
  id: number;
  version: number;
  contract_name: string;
  status: string;
  org_name?: string | null;
  client_name?: string | null;
  contract_amt?: string | number | null;
  settle_amt?: string | number | null;
  /** 服务端按合同汇总的收款合计 */
  received_amt?: string | number | null;
  /** 服务端按合同汇总的销项开票合计 */
  invoiced_amt?: string | number | null;
  sign_date?: string | null;
  start_date?: string | null;
  finish_date?: string | null;
  settle_date?: string | null;
  warranty_years?: string | number | null;
  warranty_date?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: any;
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
  sub: number;
  receive: number;
  out: number;
  bond: number;
  file: number;
}

const LOG_FIELD_LABELS: Record<string, string> = {
  id: 'ID',
  org_id: '签约主体',
  org_name: '签约主体',
  client_id: '发包单位',
  client_name: '发包单位',
  contract_name: '合同名称',
  status: '合同状态',
  contract_amt: '合同金额',
  settle_amt: '结算金额',
  sign_date: '签约日期',
  start_date: '开工日期',
  finish_date: '竣工日期',
  settle_date: '结算日期',
  warranty_years: '保修年限（年）',
  warranty_date: '保修截止日期',
  remarks: '备注',
};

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

const SUB_COLUMNS: TableProps<RelatedRow>['columns'] = [
  {
    title: '分包合同名称',
    dataIndex: 'contract_name',
    width: 220,
    ellipsis: true,
  },
  {
    title: '分包/供应单位',
    dataIndex: 'vendor_name',
    width: 150,
    ellipsis: true,
    render: (_, record) => record.vendor_name || '-',
  },
  {
    title: '分包类型',
    dataIndex: 'type',
    width: 100,
    render: (_, record) =>
      record.type ? (
        <Tag color={enumColor(SUB_CONTRACT_TYPE, record.type)}>
          {enumText(SUB_CONTRACT_TYPE, record.type, record.type)}
        </Tag>
      ) : (
        '-'
      ),
  },
  {
    title: '合同状态',
    dataIndex: 'status',
    width: 88,
    render: (_, record) => (
      <Tag color={enumColor(CONTRACT_STATUS, record.status)}>
        {enumText(CONTRACT_STATUS, record.status, record.status ?? '-')}
      </Tag>
    ),
  },
  {
    title: '合同金额',
    dataIndex: 'contract_amt',
    width: 105,
    align: 'right',
    render: (_, record) => record.contract_amt ?? '-',
  },
  {
    title: '结算金额',
    dataIndex: 'settle_amt',
    width: 105,
    align: 'right',
    render: (_, record) => record.settle_amt ?? '-',
  },
  {
    title: '签订日期',
    dataIndex: 'sign_date',
    width: 96,
    render: (_, record) => record.sign_date ?? '-',
  },
];

const RECEIVE_COLUMNS: TableProps<RelatedRow>['columns'] = [
  {
    title: '请款日期',
    dataIndex: 'apply_date',
    width: 96,
    render: (_, record) => record.apply_date ?? '-',
  },
  {
    title: '到账日期',
    dataIndex: 'rec_date',
    width: 96,
    render: (_, record) => record.rec_date ?? '-',
  },
  {
    title: '收款金额',
    dataIndex: 'rec_amt',
    width: 110,
    align: 'right',
    render: (_, record) => record.rec_amt ?? '-',
  },
  {
    title: '收款状态',
    dataIndex: 'status',
    width: 88,
    render: (_, record) => (
      <Tag color={enumColor(RECEIPT_STATUS, record.status)}>
        {enumText(RECEIPT_STATUS, record.status, record.status ?? '-')}
      </Tag>
    ),
  },
  {
    title: '付款方名称',
    dataIndex: 'payer_name',
    width: 150,
    ellipsis: true,
    render: (_, record) => record.payer_name || '-',
  },
  {
    title: '收款方名称',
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
              {String(record.acct_no).length > 4
                ? `尾号 ${String(record.acct_no).slice(-4)}`
                : String(record.acct_no)}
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
    render: (_, record) =>
      record.remarks ? (
        <Typography.Text ellipsis>{record.remarks}</Typography.Text>
      ) : (
        '-'
      ),
  },
];

const OUT_COLUMNS: TableProps<RelatedRow>['columns'] = [
  {
    title: '发票号码',
    dataIndex: 'inv_no',
    width: 130,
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
    render: (_, record) => record.tax_rate ?? '-',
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
];

/** 资料归档只展示合同自身归档模块，业务单据附件模块（发票/收款/付款/担保等）不在下拉出现 */
const ARCHIVE_FILE_MODULE_KEYS = new Set([
  'main_contract',
  'guarantee',
  'settlement',
  'other',
]);

const FILE_MODULE_OPTIONS_FALLBACK = [
  { value: 'main_contract', label: '合同正文与附件' },
  { value: 'guarantee', label: '担保与保证金凭证' },
  { value: 'settlement', label: '结算与计量资料' },
  { value: 'other', label: '其他资料' },
];

/** 总包合同「资料归档」标签页：按文件模块切换并复用 ContractFilesPanel */
const ContractFilesTab: FC<{ contractId: number }> = ({ contractId }) => {
  const [modules, setModules] = useState<{ value: string; label: string }[]>(
    FILE_MODULE_OPTIONS_FALLBACK,
  );
  const [moduleKey, setModuleKey] = useState('main_contract');

  useEffect(() => {
    let cancelled = false;
    request<{
      success: boolean;
      data: { value: string; label: string; host_scope?: string }[];
    }>('/api/options/file-modules', { method: 'GET' })
      .then((res) => {
        if (cancelled) return;
        const rows = (res.data ?? [])
          .filter((item) => ARCHIVE_FILE_MODULE_KEYS.has(item.value))
          .map(({ value, label }) => ({ value, label }));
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
          key={`${contractId}-${moduleKey}`}
          mainContractId={contractId}
          fileModule={moduleKey}
          hostScope="MAIN"
          canEdit
        />
      ) : null}
    </Flex>
  );
};

/** 关联业务数据表格：按总包合同 ID 加载对应模块列表 */
const RelatedTable: FC<{
  contractId: number;
  url: string;
  columns: TableProps<RelatedRow>['columns'];
}> = ({ contractId, url, columns }) => {
  const [rows, setRows] = useState<RelatedRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    request<{ success: boolean; data: RelatedRow[] }>(url, {
      method: 'GET',
      params: { current: 1, pageSize: 100, main_contract_id: contractId },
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
  }, [contractId, url]);

  return (
    <Card variant="borderless" styles={{ body: { padding: 16 } }}>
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

/** 总包合同操作日志表格 */
const ContractLogsTable: FC<{ contractId: number }> = ({ contractId }) => {
  const [rows, setRows] = useState<ContractLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [logDetail, setLogDetail] = useState<ContractLogRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    request<{ success: boolean; data: ContractLogRow[] }>(
      `/api/main/${contractId}/logs`,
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
  }, [contractId]);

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

interface StatCardItem {
  key: string;
  label: string;
  hint?: string;
  value: number;
  caption?: string;
  pct?: number | null;
}

/** 总包合同「基本信息」标签页：身份、双方、金额进度、工期保修、备注 */
const BasicInfoCard: FC<{ record: MainContractDetailRecord }> = ({
  record,
}) => {
  const { token } = theme.useToken();
  const contractAmt = Number(record.contract_amt) || 0;
  const settleAmt = Number(record.settle_amt) || 0;
  const receivedAmt = Number(record.received_amt) || 0;
  const invoicedAmt = Number(record.invoiced_amt) || 0;
  const amountBase = settleAmt > 0 ? settleAmt : contractAmt;
  const receivedPct = amountBase > 0 ? (receivedAmt / amountBase) * 100 : null;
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
      key: 'receive',
      label: '收款总额',
      value: receivedAmt,
      pct: receivedPct,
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

  const durationDays =
    record.start_date && record.finish_date
      ? dayjs(record.finish_date).diff(dayjs(record.start_date), 'day')
      : null;
  const durationAbnormal = durationDays !== null && durationDays < 0;

  const warrantyYears =
    record.warranty_years === null ||
    record.warranty_years === undefined ||
    record.warranty_years === ''
      ? null
      : `${record.warranty_years} 年`;
  const warrantyText =
    warrantyYears && record.warranty_date
      ? `${warrantyYears}（至 ${record.warranty_date}）`
      : warrantyYears ||
        (record.warranty_date ? `至 ${record.warranty_date}` : '-');

  const periodItems: DescriptionsProps['items'] = [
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
      key: 'warranty',
      label: '保修',
      children: warrantyText,
    },
  ];

  return (
    <Card variant="borderless" style={{ borderRadius: 8 }}>
      <Flex vertical gap={20}>
        {/* 身份区：合同名称 + 状态，下面一行展示签约双方流向 */}
        <Flex vertical gap={8}>
          <Flex align="center" gap={8} wrap>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {record.contract_name || '-'}
            </Typography.Title>
            <Tag color={enumColor(CONTRACT_STATUS, record.status)}>
              {enumText(CONTRACT_STATUS, record.status, record.status ?? '-')}
            </Tag>
          </Flex>
          <Flex align="center" gap={8} wrap>
            <Typography.Text type="secondary">发包单位</Typography.Text>
            <Typography.Text strong>
              {record.client_name || '-'}
            </Typography.Text>
            <ArrowRightOutlined
              style={{ fontSize: 12, color: token.colorTextTertiary }}
            />
            <Typography.Text type="secondary">承包单位</Typography.Text>
            <Typography.Text strong>{record.org_name || '-'}</Typography.Text>
          </Flex>
        </Flex>

        {/* 金额概览：合同额 / 结算额 / 已收款进度 / 已开票进度 */}
        <Row gutter={[12, 12]}>
          {statCards.map((card) => {
            const hasValue = Number.isFinite(card.value) && card.value > 0;
            const pct = card.pct;
            const over = pct !== null && pct !== undefined && pct > 100;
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
                  style={{ height: '100%' }}
                  styles={{ body: { padding: '12px 16px' } }}
                >
                  <Statistic
                    title={title}
                    value={hasValue ? card.value : '-'}
                    prefix={hasValue ? '¥' : undefined}
                    precision={hasValue ? 2 : undefined}
                    styles={{ content: { fontSize: 18, fontWeight: 500 } }}
                  />
                  <div
                    style={{
                      minHeight: 22,
                      marginTop: 4,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    {pct !== null && pct !== undefined ? (
                      <Progress
                        percent={Math.min(Math.max(pct, 0), 100)}
                        format={() => `${pct.toFixed(2)}%`}
                        status={over ? 'exception' : 'normal'}
                        size={['100%', 6]}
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

        {/* 关键日期与保修 */}
        <Flex vertical gap={8}>
          <Space size={6}>
            <CalendarOutlined />
            <Typography.Text strong>工期与保修</Typography.Text>
          </Space>
          <Descriptions
            size="small"
            colon={false}
            column={{ xs: 1, sm: 2, lg: 4 }}
            items={periodItems}
          />
        </Flex>

        {/* 备注 */}
        <Flex vertical gap={4}>
          <Space size={6}>
            <FileTextOutlined />
            <Typography.Text strong>备注</Typography.Text>
          </Space>
          <Typography.Paragraph
            type={record.remarks ? undefined : 'secondary'}
            style={{ margin: 0, whiteSpace: 'pre-wrap' }}
          >
            {record.remarks || '无备注'}
          </Typography.Paragraph>
        </Flex>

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

export interface MainContractDetailDrawerProps {
  open: boolean;
  record: MainContractDetailRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

/** 总包合同详情抽屉：基本信息 + 关联业务标签页 + 操作日志 */
const MainContractDetailDrawer: FC<MainContractDetailDrawerProps> = ({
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
      `/api/main/${recordId}/relation-counts`,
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

  const tabItems: TabsProps['items'] = record
    ? [
        {
          key: 'basic',
          label: '基本信息',
          icon: <FileTextOutlined />,
          children: <BasicInfoCard record={record} />,
        },
        ...(canAccessModule('sub')
          ? [
              {
                key: 'sub',
                label: withCount('分包合同', counts?.sub),
                icon: <TeamOutlined />,
                children: (
                  <RelatedTable
                    contractId={record.id}
                    url="/api/sub"
                    columns={SUB_COLUMNS}
                  />
                ),
              },
            ]
          : []),
        ...(canAccessModule('receive')
          ? [
              {
                key: 'receive',
                label: withCount('收款记录', counts?.receive),
                icon: <DollarOutlined />,
                children: (
                  <RelatedTable
                    contractId={record.id}
                    url="/api/receive"
                    columns={RECEIVE_COLUMNS}
                  />
                ),
              },
            ]
          : []),
        ...(canAccessModule('out')
          ? [
              {
                key: 'out',
                label: withCount('销项发票', counts?.out),
                icon: <FileDoneOutlined />,
                children: (
                  <RelatedTable
                    contractId={record.id}
                    url="/api/out"
                    columns={OUT_COLUMNS}
                  />
                ),
              },
            ]
          : []),
        ...(canAccessModule('bond')
          ? [
              {
                key: 'bond',
                label: withCount('开具担保', counts?.bond),
                icon: <SafetyCertificateOutlined />,
                children: (
                  <RelatedTable
                    contractId={record.id}
                    url="/api/bond"
                    columns={BOND_COLUMNS}
                  />
                ),
              },
            ]
          : []),
        ...(canAccessModule('file')
          ? [
              {
                key: 'file',
                label: withCount('资料归档', counts?.file),
                icon: <PaperClipOutlined />,
                children: (
                  <Card variant="borderless" styles={{ body: { padding: 16 } }}>
                    <ContractFilesTab contractId={record.id} />
                  </Card>
                ),
              },
            ]
          : []),
        {
          key: 'log',
          label: '操作日志',
          icon: <HistoryOutlined />,
          children: <ContractLogsTable contractId={record.id} />,
        },
      ]
    : [];

  return (
    <Drawer
      title={
        <Space size={8}>
          <FileTextOutlined />
          <span>总包合同详情</span>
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
                title="确定删除该总包合同吗？"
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

export default MainContractDetailDrawer;
