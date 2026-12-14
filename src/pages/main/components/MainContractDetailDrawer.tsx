import { request } from '@umijs/max';
import type { DescriptionsProps, TableProps, TabsProps } from 'antd';
import {
  Button,
  Descriptions,
  Drawer,
  Flex,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import ContractFilesPanel from '@/components/ContractFilesPanel';

export interface MainContractDetailRecord {
  id: number;
  version: number;
  contract_name: string;
  status: string;
  org_name?: string | null;
  client_name?: string | null;
  contract_amt?: string | number | null;
  settle_amt?: string | number | null;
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

const CONTRACT_STATUS_TEXT: Record<string, string> = {
  unsigned: '未签约',
  in_progress: '执行中',
  completed: '已完工',
  finalized: '已完结',
};
const CONTRACT_STATUS_COLOR: Record<string, string> = {
  unsigned: 'default',
  in_progress: 'processing',
  completed: 'success',
  finalized: 'cyan',
};

const SUB_TYPE_TEXT: Record<string, string> = {
  specialty: '专业分包',
  labor: '劳务分包',
  service: '其他服务',
  material: '材料采购',
};

const RECEIPT_STATUS: Record<string, { text: string; color: string }> = {
  applied: { text: '已申请', color: 'processing' },
  received: { text: '已到账', color: 'success' },
};

const BOND_TYPE_TEXT: Record<string, string> = {
  performance: '履约担保',
  migrant_worker: '民工担保',
  other: '其他担保',
};

const BOND_STATUS: Record<string, { text: string; color: string }> = {
  pending: { text: '待登记', color: 'default' },
  in_force: { text: '担保中', color: 'processing' },
  refunded: { text: '已退还', color: 'success' },
  expired: { text: '已过期', color: 'warning' },
  replaced: { text: '已替换', color: 'default' },
};

const LOG_ACTION_TEXT: Record<string, string> = {
  create: '新增',
  update: '修改',
  delete: '删除',
  login: '登录',
  logout: '退出',
  export: '导出',
  import: '导入',
  batch_update: '批量修改',
  batch_delete: '批量删除',
};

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
    width: 95,
    render: (_, record) => SUB_TYPE_TEXT[record.type] ?? record.type ?? '-',
  },
  {
    title: '合同状态',
    dataIndex: 'status',
    width: 88,
    render: (_, record) => (
      <Tag color={CONTRACT_STATUS_COLOR[record.status] ?? 'default'}>
        {CONTRACT_STATUS_TEXT[record.status] ?? record.status ?? '-'}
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
    title: '付款方名称',
    dataIndex: 'payer_name',
    width: 150,
    ellipsis: true,
  },
  {
    title: '收款方名称',
    dataIndex: 'payee_name',
    width: 150,
    ellipsis: true,
  },
  {
    title: '收款金额',
    dataIndex: 'rec_amt',
    width: 105,
    align: 'right',
  },
  {
    title: '收款状态',
    dataIndex: 'status',
    width: 80,
    render: (_, record) => {
      const cfg = RECEIPT_STATUS[record.status] ?? {
        text: record.status,
        color: 'default',
      };
      return <Tag color={cfg.color}>{cfg.text}</Tag>;
    },
  },
];

const OUT_COLUMNS: TableProps<RelatedRow>['columns'] = [
  {
    title: '发票号码',
    dataIndex: 'inv_no',
    width: 130,
    ellipsis: true,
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
  },
  {
    title: '销售方',
    dataIndex: 'seller_name',
    width: 140,
    ellipsis: true,
  },
];

const BOND_COLUMNS: TableProps<RelatedRow>['columns'] = [
  {
    title: '担保类型',
    dataIndex: 'type',
    width: 88,
    render: (_, record) => BOND_TYPE_TEXT[record.type] ?? record.type ?? '-',
  },
  {
    title: '状态',
    dataIndex: 'status',
    width: 76,
    render: (_, record) => {
      const cfg = BOND_STATUS[record.status] ?? {
        text: record.status,
        color: 'default',
      };
      return <Tag color={cfg.color}>{cfg.text}</Tag>;
    },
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

const FILE_MODULE_OPTIONS_FALLBACK = [
  { value: 'contract', label: '合同正文与附件' },
  { value: 'guarantee', label: '担保与保证金凭证' },
  { value: 'invoice', label: '发票及税务资料' },
  { value: 'settlement', label: '结算与计量资料' },
  { value: 'other', label: '其他资料' },
];

/** 总包合同「资料归档」标签页：按文件模块切换并复用 ContractFilesPanel */
const ContractFilesTab: React.FC<{ contractId: number }> = ({ contractId }) => {
  const [modules, setModules] = useState<
    { value: string; label: string }[]
  >(FILE_MODULE_OPTIONS_FALLBACK);
  const [moduleKey, setModuleKey] = useState('contract');

  useEffect(() => {
    let cancelled = false;
    request<{ success: boolean; data: { value: string; label: string }[] }>(
      '/api/options/file-modules',
      { method: 'GET' },
    )
      .then((res) => {
        if (cancelled) return;
        const rows = res.data ?? [];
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
const RelatedTable: React.FC<{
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
    <Table<RelatedRow>
      rowKey="id"
      size="small"
      loading={loading}
      dataSource={rows}
      columns={columns}
      pagination={
        rows.length > 10
          ? { pageSize: 10, showSizeChanger: false, showTotal: undefined }
          : false
      }
    />
  );
};

/** 总包合同操作日志表格 */
const ContractLogsTable: React.FC<{ contractId: number }> = ({
  contractId,
}) => {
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
        LOG_ACTION_TEXT[record.action] ?? record.action ?? '-',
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
      <Table<ContractLogRow>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        columns={columns}
        pagination={false}
      />
      <Modal
        title="变更内容"
        open={Boolean(logDetail)}
        onCancel={() => setLogDetail(null)}
        footer={null}
        width={640}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <pre
          style={{
            maxHeight: 480,
            overflow: 'auto',
            margin: 0,
            fontSize: 12,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
          }}
        >
          {logDetail ? formatChanges(logDetail.changes) : ''}
        </pre>
      </Modal>
    </>
  );
};

const basicItems = (
  row: MainContractDetailRecord,
): DescriptionsProps['items'] => [
  {
    key: 'contract_name',
    label: '合同名称',
    children: row.contract_name,
  },
  {
    key: 'status',
    label: '合同状态',
    children: (
      <Tag color={CONTRACT_STATUS_COLOR[row.status] ?? 'default'}>
        {CONTRACT_STATUS_TEXT[row.status] ?? row.status}
      </Tag>
    ),
  },
  {
    key: 'org_name',
    label: '签约主体',
    children: row.org_name || '-',
  },
  {
    key: 'client_name',
    label: '发包单位',
    children: row.client_name || '-',
  },
  {
    key: 'contract_amt',
    label: '合同金额',
    children: row.contract_amt ?? '-',
  },
  {
    key: 'settle_amt',
    label: '结算金额',
    children: row.settle_amt ?? '-',
  },
  {
    key: 'sign_date',
    label: '签约日期',
    children: row.sign_date ?? '-',
  },
  {
    key: 'start_date',
    label: '开工日期',
    children: row.start_date ?? '-',
  },
  {
    key: 'finish_date',
    label: '竣工日期',
    children: row.finish_date ?? '-',
  },
  {
    key: 'settle_date',
    label: '结算日期',
    children: row.settle_date ?? '-',
  },
  {
    key: 'warranty_years',
    label: '保修年限（年）',
    children: row.warranty_years ?? '-',
  },
  {
    key: 'warranty_date',
    label: '保修截止日期',
    children: row.warranty_date ?? '-',
  },
  { key: 'remarks', label: '备注', children: row.remarks || '-' },
  {
    key: 'created_at',
    label: '创建时间',
    children: row.created_at ?? '-',
  },
  {
    key: 'updated_at',
    label: '更新时间',
    children: row.updated_at ?? '-',
  },
];

export interface MainContractDetailDrawerProps {
  open: boolean;
  record: MainContractDetailRecord | null;
  onClose: () => void;
  extra?: ReactNode;
}

/** 总包合同详情抽屉：基本信息 + 关联业务标签页 + 操作日志 */
const MainContractDetailDrawer: React.FC<MainContractDetailDrawerProps> = ({
  open,
  record,
  onClose,
  extra,
}) => {
  const [activeKey, setActiveKey] = useState('basic');
  const [counts, setCounts] = useState<RelationCounts | null>(null);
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
          children: (
            <Descriptions
              column={1}
              bordered
              size="small"
              items={basicItems(record)}
            />
          ),
        },
        {
          key: 'sub',
          label: withCount('分包合同', counts?.sub),
          children: (
            <RelatedTable
              contractId={record.id}
              url="/api/sub"
              columns={SUB_COLUMNS}
            />
          ),
        },
        {
          key: 'receive',
          label: withCount('收款记录', counts?.receive),
          children: (
            <RelatedTable
              contractId={record.id}
              url="/api/receive"
              columns={RECEIVE_COLUMNS}
            />
          ),
        },
        {
          key: 'out',
          label: withCount('销项发票', counts?.out),
          children: (
            <RelatedTable
              contractId={record.id}
              url="/api/out"
              columns={OUT_COLUMNS}
            />
          ),
        },
        {
          key: 'bond',
          label: withCount('开具担保', counts?.bond),
          children: (
            <RelatedTable
              contractId={record.id}
              url="/api/bond"
              columns={BOND_COLUMNS}
            />
          ),
        },
        {
          key: 'file',
          label: withCount('资料归档', counts?.file),
          children: <ContractFilesTab contractId={record.id} />,
        },
        {
          key: 'log',
          label: '操作日志',
          children: <ContractLogsTable contractId={record.id} />,
        },
      ]
    : [];

  return (
    <Drawer
      title="总包合同详情"
      open={open}
      size={1040}
      onClose={onClose}
      destroyOnHidden
      extra={extra}
    >
      {record ? (
        <Tabs activeKey={activeKey} onChange={setActiveKey} items={tabItems} />
      ) : null}
    </Drawer>
  );
};

export default MainContractDetailDrawer;
