import {
  BookOutlined,
  HistoryOutlined,
  PaperClipOutlined,
  PrinterOutlined,
  SwapOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import type { DescriptionsProps, TableProps, TabsProps } from 'antd';
import {
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Flex,
  Popconfirm,
  Row,
  Space,
  Spin,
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
import { useEffect, useRef, useState } from 'react';
import { request } from '@/api/request';
import OperationLogPanel, {
  type OperationLogRow,
} from '@/components/OperationLogPanel';
import RecordFilesField from '@/components/RecordFilesField';
import { CONTRACT_STATUS, enumColor, enumText } from '@/constants/enums';
import InvoiceOutPrintTemplate, {
  printInvoiceOutTemplate,
} from './InvoiceOutPrintTemplate';

export type InvoiceVariant = 'out' | 'in';

export interface InvoiceContractInfo {
  id: number;
  contract_name: string;
  status?: string | null;
  contract_amt?: string | number | null;
  settle_amt?: string | number | null;
  settle_date?: string | null;
  client_name?: string | null;
  org_name?: string | null;
  vendor_name?: string | null;
  total_invoiced?: string | number | null;
  [key: string]: unknown;
}

export interface InvoiceDetailRecord {
  id: number;
  version: number;
  org_name?: string | null;
  inv_no: string;
  inv_code?: string | null;
  inv_date?: string | null;
  inv_amt?: string | number | null;
  tax_rate?: string | number | null;
  buyer_name?: string | null;
  seller_name?: string | null;
  main_contract_id?: number | null;
  main_contract_name?: string | null;
  sub_contract_id?: number | null;
  sub_contract_name?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  contract?: InvoiceContractInfo | null;
  [key: string]: unknown;
}

export interface InvoiceDetailDrawerProps {
  variant: InvoiceVariant;
  open: boolean;
  record: InvoiceDetailRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  /** 在「开票记录」中切换查看同一合同下的其它发票 */
  onSelectRecord?: (record: InvoiceDetailRecord) => void;
}

interface VariantConfig {
  title: string;
  apiBase: string;
  contractTabLabel: string;
  contractTabIcon: ReactNode;
  historyFilterKey: 'main_contract_id' | 'sub_contract_id';
  historyEmpty: string;
  contractNameKey: 'main_contract_name' | 'sub_contract_name';
  buyerFallbackKey: 'client_name' | 'org_name';
  sellerFallbackKey: 'org_name' | 'vendor_name';
  buyerLabel: string;
  sellerLabel: string;
  deleteTitle: string;
  tagColor: string;
}

const VARIANT_CONFIG: Record<InvoiceVariant, VariantConfig> = {
  out: {
    title: '销项发票详情',
    apiBase: '/api/out',
    contractTabLabel: '合同信息',
    contractTabIcon: <BookOutlined />,
    historyFilterKey: 'main_contract_id',
    historyEmpty: '该总包合同暂无其它开票记录',
    contractNameKey: 'main_contract_name',
    buyerFallbackKey: 'client_name',
    sellerFallbackKey: 'org_name',
    buyerLabel: '购买方（购买单位）',
    sellerLabel: '销售方（开票单位）',
    deleteTitle: '确定删除该销项发票吗？',
    tagColor: 'gold',
  },
  in: {
    title: '进项发票详情',
    apiBase: '/api/in',
    contractTabLabel: '分包合同信息',
    contractTabIcon: <SwapOutlined />,
    historyFilterKey: 'sub_contract_id',
    historyEmpty: '该分包合同暂无其它开票记录',
    contractNameKey: 'sub_contract_name',
    buyerFallbackKey: 'org_name',
    sellerFallbackKey: 'vendor_name',
    buyerLabel: '购买方（购买单位）',
    sellerLabel: '销售方（开票单位）',
    deleteTitle: '确定删除该进项发票吗？',
    tagColor: 'cyan',
  },
};

const INVOICE_LOG_FIELD_LABELS: Record<string, string> = {
  id: 'ID',
  org_id: '签约主体',
  org_name: '签约主体',
  inv_no: '发票号码',
  inv_code: '发票代码',
  inv_date: '开票日期',
  inv_amt: '发票金额',
  tax_rate: '税率(%)',
  buyer_name: '购买方名称',
  seller_name: '销售方名称',
  main_contract_id: '关联总包合同',
  main_contract_name: '关联总包合同',
  sub_contract_id: '关联分包合同',
  sub_contract_name: '关联分包合同',
  remarks: '备注',
  version: '版本',
};

const AMOUNT_FORMATTER = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatCurrency(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '¥ 0.00';
  const absText = AMOUNT_FORMATTER.format(Math.abs(num));
  return num < 0 ? `¥ -${absText}` : `¥ ${absText}`;
}

function formatCurrencyOrDash(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  return formatCurrency(num);
}

interface RatioBasis {
  amount: number;
  label: '合同额' | '结算额';
  hint?: string;
}

const toDateKey = (value?: string | null): string => {
  const matched = String(value ?? '').match(/^\d{4}-\d{2}-\d{2}/);
  return matched ? matched[0] : '';
};

/**
 * 行级占比基准：以合同结算日期为分界（含当天）。
 * 结算日前按合同额，结算日及之后按结算额（结算额未填时分母缺失，不回退合同额）。
 */
function resolveRowAmountRatioBasis(
  contract: InvoiceContractInfo | null,
  bizDate?: string | null,
): RatioBasis {
  const amountContract = Number(contract?.contract_amt) || 0;
  const amountSettlement = Number(contract?.settle_amt) || 0;
  const settlementKey = toDateKey(contract?.settle_date);
  const bizKey = toDateKey(bizDate);
  if (!settlementKey || !bizKey) {
    return { amount: amountContract, label: '合同额' };
  }
  if (bizKey < settlementKey) {
    return { amount: amountContract, label: '合同额', hint: '结算前 · ' };
  }
  return {
    amount: Math.max(amountSettlement, 0),
    label: '结算额',
    hint: '结算日及之后 · ',
  };
}

const RemarkValue: FC<{ value?: string | null }> = ({ value }) => {
  if (!value?.trim()) {
    return <>无备注</>;
  }
  return (
    <Typography.Paragraph ellipsis={{ rows: 2, tooltip: value }}>
      {value}
    </Typography.Paragraph>
  );
};

/** 金额面板：开票金额 + 税率 + 开票日期 + 占结算额/合同额比例 */
const InvoiceAmountPanel: FC<{
  invoice: InvoiceDetailRecord;
  contract: InvoiceContractInfo | null;
  tagColor: string;
  background: string;
}> = ({ invoice, contract, tagColor, background }) => {
  const amount = Number(invoice.inv_amt) || 0;
  const basis = resolveRowAmountRatioBasis(contract, invoice.inv_date);
  const ratio = basis.amount > 0 ? (amount / basis.amount) * 100 : null;
  const isOver = ratio !== null && Number(ratio.toFixed(2)) > 100;
  const hasTaxRate =
    invoice.tax_rate !== null &&
    invoice.tax_rate !== undefined &&
    invoice.tax_rate !== '';
  const invDate = invoice.inv_date
    ? dayjs(invoice.inv_date).format('YYYY-MM-DD')
    : '-';
  return (
    <Card hoverable size="small" styles={{ root: { background } }}>
      <Flex vertical align="center" gap="small">
        <Flex align="center" justify="center" gap="small" wrap>
          <Typography.Text strong>开票金额</Typography.Text>
          {hasTaxRate ? (
            <Tag color={tagColor}>税率 {invoice.tax_rate}%</Tag>
          ) : null}
        </Flex>
        <Statistic value={amount} prefix="¥" precision={2} />
        <Flex justify="center" align="center" wrap gap="middle">
          <Typography.Text type="secondary">{invDate}</Typography.Text>
          {ratio !== null ? (
            <Tooltip
              title={`${basis.hint ?? ''}占${basis.label} ${ratio.toFixed(2)}%（${formatCurrency(basis.amount)}）`}
            >
              <Typography.Text type={isOver ? 'danger' : 'secondary'}>
                占{basis.label} {ratio.toFixed(2)}%
              </Typography.Text>
            </Tooltip>
          ) : null}
        </Flex>
      </Flex>
    </Card>
  );
};

/** 所属合同信息卡片：合同名称/状态、金额与累计开票、购销双方 */
const ContractInfoCard: FC<{
  contract: InvoiceContractInfo | null;
  contractName: string;
  buyerName: string;
  sellerName: string;
  buyerLabel: string;
  sellerLabel: string;
}> = ({
  contract,
  contractName,
  buyerName,
  sellerName,
  buyerLabel,
  sellerLabel,
}) => {
  const items: DescriptionsProps['items'] = [
    {
      key: 'contract_name',
      label: '合同名称',
      span: 6,
      children: (
        <Space size={8} wrap>
          <span>{contract?.contract_name || contractName || '-'}</span>
          {contract?.status ? (
            <Tag color={enumColor(CONTRACT_STATUS, contract.status)}>
              {enumText(CONTRACT_STATUS, contract.status, contract.status)}
            </Tag>
          ) : null}
        </Space>
      ),
    },
    {
      key: 'contract_amt',
      label: '合同金额',
      span: 2,
      children: formatCurrencyOrDash(contract?.contract_amt),
    },
    {
      key: 'settle_amt',
      label: '结算金额',
      span: 2,
      children: contract?.settle_amt
        ? formatCurrency(contract.settle_amt)
        : '-',
    },
    {
      key: 'total_invoiced',
      label: '累计开票',
      span: 2,
      children:
        contract?.total_invoiced !== null &&
        contract?.total_invoiced !== undefined &&
        contract.total_invoiced !== '' ? (
          <Typography.Text strong>
            {formatCurrency(contract.total_invoiced)}
          </Typography.Text>
        ) : (
          '-'
        ),
    },
    {
      key: 'buyer',
      label: buyerLabel,
      span: 3,
      children: buyerName || '-',
    },
    {
      key: 'seller',
      label: sellerLabel,
      span: 3,
      children: sellerName || '-',
    },
  ];
  return (
    <Card>
      <Descriptions size="small" colon={false} column={6} items={items} />
    </Card>
  );
};

/** 发票详情抽屉（销项 / 进项共用）：顶部票据卡片 + 合同信息 / 开票记录 / 操作记录 */
const InvoiceDetailDrawer: FC<InvoiceDetailDrawerProps> = ({
  variant,
  open,
  record,
  onClose,
  onEdit,
  onDelete,
  onSelectRecord,
}) => {
  const config = VARIANT_CONFIG[variant];
  const { token } = theme.useToken();
  const [activeTab, setActiveTab] = useState('contract');
  const [contract, setContract] = useState<InvoiceContractInfo | null>(null);
  const [contractLoading, setContractLoading] = useState(false);
  const [history, setHistory] = useState<InvoiceDetailRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [logs, setLogs] = useState<OperationLogRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const printRef = useRef<HTMLDivElement>(null);

  const displayData = record;
  const invoiceId = displayData?.id;
  const invoiceVersion = displayData?.version;
  const contractId = displayData
    ? variant === 'out'
      ? displayData.main_contract_id
      : displayData.sub_contract_id
    : null;
  const contractInfo =
    contract &&
    contractId !== null &&
    contractId !== undefined &&
    Number(contract.id) === Number(contractId)
      ? contract
      : null;

  useEffect(() => {
    if (!open) {
      setActiveTab('contract');
      setContract(null);
      setHistory([]);
      setLogs([]);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !invoiceId) return;
    let cancelled = false;
    setContractLoading(true);
    request<{ success: boolean; data: InvoiceDetailRecord }>(
      `${config.apiBase}/${invoiceId}/detail`,
      { method: 'GET' },
    )
      .then((res) => {
        if (!cancelled) setContract(res.data?.contract ?? null);
      })
      .catch(() => {
        if (!cancelled) setContract(null);
      })
      .finally(() => {
        if (!cancelled) setContractLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, config.apiBase, invoiceId, invoiceVersion]);

  useEffect(() => {
    if (!open || !invoiceId) return;
    let cancelled = false;
    setLogsLoading(true);
    request<{ success: boolean; data: OperationLogRow[] }>(
      `${config.apiBase}/${invoiceId}/logs`,
      { method: 'GET' },
    )
      .then((res) => {
        if (!cancelled) setLogs(res.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setLogs([]);
      })
      .finally(() => {
        if (!cancelled) setLogsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, config.apiBase, invoiceId, invoiceVersion]);

  useEffect(() => {
    if (!open || !contractId) return;
    let cancelled = false;
    setHistoryLoading(true);
    request<{ success: boolean; data: InvoiceDetailRecord[] }>(config.apiBase, {
      method: 'GET',
      params: {
        current: 1,
        pageSize: 100,
        [config.historyFilterKey]: contractId,
      },
    })
      .then((res) => {
        if (!cancelled) setHistory(res.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    config.apiBase,
    config.historyFilterKey,
    contractId,
    invoiceVersion,
  ]);

  const contractName =
    (displayData?.[config.contractNameKey] as string | null | undefined) ||
    contractInfo?.contract_name ||
    '';
  const drawerTitle = contractName
    ? `${contractName} — ${config.title}`
    : config.title;

  const buyerName =
    displayData?.buyer_name ||
    (contractInfo?.[config.buyerFallbackKey] as string | null | undefined) ||
    '';
  const sellerName =
    displayData?.seller_name ||
    (contractInfo?.[config.sellerFallbackKey] as string | null | undefined) ||
    '';

  const topItems: DescriptionsProps['items'] = displayData
    ? [
        {
          key: 'inv_no',
          label: '发票号',
          children: (
            <Typography.Text
              copyable={
                displayData.inv_no ? { text: displayData.inv_no } : false
              }
            >
              {displayData.inv_no || '-'}
            </Typography.Text>
          ),
        },
        ...(displayData.inv_code
          ? [
              {
                key: 'inv_code',
                label: '发票代码',
                children: displayData.inv_code,
              },
            ]
          : []),
        {
          key: 'buyer',
          label: '购买方',
          children: displayData.buyer_name || '-',
        },
        {
          key: 'seller',
          label: '销售方',
          children: displayData.seller_name || '-',
        },
        {
          key: 'remarks',
          label: '备注项',
          children: <RemarkValue value={displayData.remarks} />,
        },
      ]
    : [];

  const historyColumns: TableProps<InvoiceDetailRecord>['columns'] = [
    {
      title: '开票日期',
      dataIndex: 'inv_date',
      width: 120,
      render: (value) =>
        value ? dayjs(String(value)).format('YYYY-MM-DD') : '-',
    },
    {
      title: '发票号码',
      dataIndex: 'inv_no',
      width: 190,
      render: (value, row) => (
        <Space size="small">
          <span>{value || '-'}</span>
          {row.id === displayData?.id ? <Tag>当前</Tag> : null}
        </Space>
      ),
    },
    {
      title: '税率',
      dataIndex: 'tax_rate',
      width: 80,
      align: 'right',
      render: (value) =>
        value === null || value === undefined || value === ''
          ? '-'
          : `${value}%`,
    },
    {
      title: '发票金额',
      dataIndex: 'inv_amt',
      width: 150,
      align: 'right',
      render: (value) => (
        <Typography.Text strong>{formatCurrency(value)}</Typography.Text>
      ),
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      ellipsis: true,
      render: (value) => value || '-',
    },
  ];

  const handlePrint = () => {
    if (variant !== 'out' || !displayData) return;
    printInvoiceOutTemplate(
      printRef.current,
      `开票申请_${displayData.inv_no || ''}`,
    );
  };

  const tabItems: TabsProps['items'] = displayData
    ? [
        {
          key: 'contract',
          label: config.contractTabLabel,
          icon: config.contractTabIcon,
          children:
            contractLoading && !contractInfo ? (
              <Card>
                <Flex justify="center" align="center">
                  <Spin />
                </Flex>
              </Card>
            ) : (
              <ContractInfoCard
                contract={contractInfo}
                contractName={contractName}
                buyerName={buyerName}
                sellerName={sellerName}
                buyerLabel={config.buyerLabel}
                sellerLabel={config.sellerLabel}
              />
            ),
        },
        {
          key: 'history',
          label: `开票记录 (${history.length})`,
          icon: <UnorderedListOutlined />,
          children: (
            <Card>
              <Table<InvoiceDetailRecord>
                size="small"
                rowKey="id"
                columns={historyColumns}
                dataSource={history}
                loading={historyLoading}
                pagination={false}
                scroll={history.length > 8 ? { y: 300 } : undefined}
                locale={{ emptyText: config.historyEmpty }}
                onRow={(row) => {
                  const isCurrent = row.id === displayData.id;
                  const canSelect = Boolean(onSelectRecord) && !isCurrent;
                  return {
                    onClick: () => {
                      if (!canSelect) return;
                      onSelectRecord?.(row);
                      topRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      });
                    },
                  };
                }}
              />
            </Card>
          ),
        },
        {
          key: 'attachments',
          label: '发票附件',
          icon: <PaperClipOutlined />,
          children: (
            <Card>
              <RecordFilesField
                biz={variant === 'in' ? 'in' : 'out'}
                recordId={displayData.id}
              />
            </Card>
          ),
        },
        {
          key: 'logs',
          label: `操作记录 (${logs.length})`,
          icon: <HistoryOutlined />,
          children: (
            <OperationLogPanel
              logs={logs}
              loading={logsLoading}
              fieldLabels={INVOICE_LOG_FIELD_LABELS}
            />
          ),
        },
      ]
    : [];

  return (
    <Drawer
      title={drawerTitle}
      open={open}
      size="min(960px, 100vw)"
      onClose={onClose}
      destroyOnHidden
      extra={
        variant === 'out' && displayData ? (
          <Button
            type="primary"
            icon={<PrinterOutlined />}
            size="small"
            disabled={contractLoading && !contractInfo}
            onClick={handlePrint}
          >
            打印
          </Button>
        ) : undefined
      }
      footer={
        displayData ? (
          <Flex align="center" justify="space-between" gap={12}>
            <div>
              {onDelete ? (
                <Popconfirm
                  title={config.deleteTitle}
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
        ) : undefined
      }
    >
      {displayData ? (
        <Spin spinning={contractLoading && !contractInfo}>
          <Flex vertical gap="middle">
            <div ref={topRef}>
              <Card>
                <Row gutter={16}>
                  <Col xs={24} sm={8}>
                    <InvoiceAmountPanel
                      invoice={displayData}
                      contract={contractInfo}
                      tagColor={config.tagColor}
                      background={
                        variant === 'out'
                          ? token.colorWarningBg
                          : token.colorInfoBg
                      }
                    />
                  </Col>
                  <Col xs={24} sm={16}>
                    <Descriptions
                      size="small"
                      colon={false}
                      column={1}
                      items={topItems}
                    />
                  </Col>
                </Row>
              </Card>
            </div>
            <Tabs
              activeKey={activeTab}
              onChange={setActiveTab}
              items={tabItems}
            />
          </Flex>
        </Spin>
      ) : null}
      {variant === 'out' && displayData ? (
        <div hidden>
          <InvoiceOutPrintTemplate
            ref={printRef}
            invoice={displayData}
            contract={contractInfo}
          />
        </div>
      ) : null}
    </Drawer>
  );
};

export default InvoiceDetailDrawer;
