import {
  BookOutlined,
  HistoryOutlined,
  PaperClipOutlined,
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
import {
  CONTRACT_STATUS,
  type EnumDict,
  enumColor,
  enumText,
  PAYMENT_STATUS,
  RECEIPT_STATUS,
} from '@/constants/enums';
import { LOG_FIELDS } from '@/constants/logFields';
import { formatCurrency, formatCurrencyOrDash } from '@/utils/format';

export type CashVariant = 'receipt' | 'payment';

export interface CashContractInfo {
  id: number;
  contract_name: string;
  status?: string | null;
  contract_amt?: string | number | null;
  settle_amt?: string | number | null;
  settle_date?: string | null;
  client_name?: string | null;
  org_name?: string | null;
  vendor_name?: string | null;
  main_contract_id?: number | null;
  total_received?: string | number | null;
  total_paid?: string | number | null;
  [key: string]: unknown;
}

export interface CashRecordDetail {
  id: number;
  version: number;
  org_name?: string | null;
  main_contract_id?: number | null;
  main_contract_name?: string | null;
  sub_contract_id?: number | null;
  sub_contract_name?: string | null;
  apply_date?: string | null;
  rec_date?: string | null;
  pay_date?: string | null;
  rec_amt?: string | number | null;
  pay_amt?: string | number | null;
  payer_name?: string | null;
  /** 收款方：收款=合同承包单位派生的 org_name；付款=合同分包单位派生的 vendor_name */
  vendor_name?: string | null;
  status: string;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  contract?: CashContractInfo | null;
  /** 付款详情：分包合同所属的总包合同信息 */
  mainContract?: CashContractInfo | null;
  [key: string]: unknown;
}

export interface CashRecordDetailDrawerProps {
  variant: CashVariant;
  open: boolean;
  record: CashRecordDetail | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  canEdit?: boolean;
  /** 在「收款记录 / 付款记录」中切换查看同一合同下的其它记录 */
  onSelectRecord?: (record: CashRecordDetail) => void;
}

/** 顶部信息区可展示字段（金额卡片右侧） */
type TopFieldKey =
  | 'contract'
  | 'apply_date'
  | 'biz_date'
  | 'payer'
  | 'payee'
  | 'account'
  | 'acct_name'
  | 'acct_no'
  | 'acct_bank'
  | 'remarks';

/** 合同信息卡片展示口径（所属合同与付款详情里的总包合同共用） */
interface ContractCardConfig {
  totalKey: 'total_received' | 'total_paid';
  totalLabel: string;
  leftPartyLabel: string;
  rightPartyLabel: string;
}

interface CashVariantConfig extends ContractCardConfig {
  title: string;
  apiBase: string;
  contractTabLabel: string;
  contractTabIcon: ReactNode;
  recordsTabLabel: string;
  recordsEmpty: string;
  contractFilterKey: 'main_contract_id' | 'sub_contract_id';
  contractNameKey: 'main_contract_name' | 'sub_contract_name';
  amountKey: 'rec_amt' | 'pay_amt';
  amountLabel: string;
  bizDateKey: 'rec_date' | 'pay_date';
  statusDict: EnumDict;
  statusLabel: string;
  applyDateLabel: string;
  /** 记录列表是否展示申请/请款日期列 */
  showHistoryApplyDate: boolean;
  bizDateLabel: string;
  contractFieldLabel: string;
  leftPartyOf: (
    contract: CashContractInfo | null,
    record: CashRecordDetail,
  ) => string;
  rightPartyOf: (
    contract: CashContractInfo | null,
    record: CashRecordDetail,
  ) => string;
  deleteTitle: string;
  moduleKey: string;
  logFieldLabels: Record<string, string>;
  /** 金额卡片右侧展示的字段顺序 */
  topFields: TopFieldKey[];
  /** 付款详情：在分包合同信息下方追加所属总包合同信息卡片 */
  mainContractCard?: ContractCardConfig;
}

const VARIANT_CONFIG: Record<CashVariant, CashVariantConfig> = {
  receipt: {
    title: '收款详情',
    apiBase: '/api/receive',
    contractTabLabel: '总包合同信息',
    contractTabIcon: <BookOutlined />,
    recordsTabLabel: '收款记录',
    recordsEmpty: '该总包合同暂无其它收款记录',
    contractFilterKey: 'main_contract_id',
    contractNameKey: 'main_contract_name',
    amountKey: 'rec_amt',
    amountLabel: '收款金额',
    bizDateKey: 'rec_date',
    statusDict: RECEIPT_STATUS,
    statusLabel: '收款状态',
    totalKey: 'total_received',
    totalLabel: '累计收款',
    applyDateLabel: '请款日期',
    showHistoryApplyDate: false,
    bizDateLabel: '到账日期',
    contractFieldLabel: '关联总包合同',
    leftPartyLabel: '发包单位',
    rightPartyLabel: '承包单位',
    leftPartyOf: (contract, record) =>
      contract?.client_name || record.payer_name || '',
    rightPartyOf: (contract, record) =>
      contract?.org_name || record.org_name || '',
    deleteTitle: '确定删除该收款记录吗？',
    moduleKey: 'receive',
    logFieldLabels: LOG_FIELDS.receive.fields,
    // 收款详情：金额块右侧展示实际收付双方、收款账户三项与备注
    topFields: [
      'payer',
      'payee',
      'acct_name',
      'acct_no',
      'acct_bank',
      'remarks',
    ],
  },
  payment: {
    title: '付款详情',
    apiBase: '/api/pay',
    contractTabLabel: '合同信息',
    contractTabIcon: <SwapOutlined />,
    recordsTabLabel: '付款记录',
    recordsEmpty: '该分包合同暂无其它付款记录',
    contractFilterKey: 'sub_contract_id',
    contractNameKey: 'sub_contract_name',
    amountKey: 'pay_amt',
    amountLabel: '付款金额',
    bizDateKey: 'pay_date',
    statusDict: PAYMENT_STATUS,
    statusLabel: '付款状态',
    totalKey: 'total_paid',
    totalLabel: '累计付款',
    applyDateLabel: '申请日期',
    showHistoryApplyDate: true,
    bizDateLabel: '付款日期',
    contractFieldLabel: '关联分包合同',
    leftPartyLabel: '签约主体',
    rightPartyLabel: '分包单位',
    leftPartyOf: (contract, record) =>
      contract?.org_name || record.org_name || '',
    rightPartyOf: (contract, record) =>
      contract?.vendor_name || record.vendor_name || '',
    deleteTitle: '确定删除该付款记录吗？',
    moduleKey: 'pay',
    logFieldLabels: LOG_FIELDS.pay.fields,
    // 付款详情：金额块右侧展示实际收付双方、收款账户三项与备注
    topFields: [
      'payer',
      'payee',
      'acct_name',
      'acct_no',
      'acct_bank',
      'remarks',
    ],
    mainContractCard: {
      totalKey: 'total_received',
      totalLabel: '累计收款',
      leftPartyLabel: '发包单位',
      rightPartyLabel: '承包单位',
    },
  },
};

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
  contract: CashContractInfo | null,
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

/** 金额面板：收/付款金额 + 状态 + 业务日期 + 占结算额/合同额比例 */
const CashAmountPanel: FC<{
  record: CashRecordDetail;
  contract: CashContractInfo | null;
  config: CashVariantConfig;
  background: string;
}> = ({ record, contract, config, background }) => {
  const amount = Number(record[config.amountKey]) || 0;
  const bizDateValue = record[config.bizDateKey] ?? record.apply_date;
  const basis = resolveRowAmountRatioBasis(contract, bizDateValue);
  const ratio = basis.amount > 0 ? (amount / basis.amount) * 100 : null;
  const isOver = ratio !== null && Number(ratio.toFixed(2)) > 100;
  const dateText = bizDateValue
    ? dayjs(bizDateValue).format('YYYY-MM-DD')
    : '-';
  return (
    <Card hoverable size="small" styles={{ root: { background } }}>
      <Flex vertical align="center" gap="small">
        <Flex align="center" justify="center" gap="small" wrap>
          <Typography.Text strong>{config.amountLabel}</Typography.Text>
          <Tag color={enumColor(config.statusDict, record.status)}>
            {enumText(config.statusDict, record.status, record.status ?? '-')}
          </Tag>
        </Flex>
        <Statistic value={amount} prefix="¥" precision={2} />
        <Flex justify="center" align="center" wrap gap="middle">
          <Typography.Text type="secondary">{dateText}</Typography.Text>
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

/** 所属合同信息卡片：合同名称/状态、金额与累计收付款、双方单位 */
const ContractInfoCard: FC<{
  contract: CashContractInfo | null;
  contractName: string;
  leftPartyName: string;
  rightPartyName: string;
  config: ContractCardConfig;
}> = ({ contract, contractName, leftPartyName, rightPartyName, config }) => {
  const totalValue = contract?.[config.totalKey];
  const hasTotal =
    totalValue !== null && totalValue !== undefined && totalValue !== '';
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
      key: 'left_party',
      label: config.leftPartyLabel,
      span: 3,
      children: leftPartyName || '-',
    },
    {
      key: 'right_party',
      label: config.rightPartyLabel,
      span: 3,
      children: rightPartyName || '-',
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
      key: 'total',
      label: config.totalLabel,
      span: 2,
      children: hasTotal ? (
        <Typography.Text strong>{formatCurrency(totalValue)}</Typography.Text>
      ) : (
        '-'
      ),
    },
  ];
  return (
    <Card>
      <Descriptions size="small" colon={false} column={6} items={items} />
    </Card>
  );
};

/** 收付款详情抽屉（收款 / 付款共用）：顶部金额卡片 + 合同信息 / 收付款记录 / 操作记录 */
const CashRecordDetailDrawer: FC<CashRecordDetailDrawerProps> = ({
  variant,
  open,
  record,
  onClose,
  onEdit,
  onDelete,
  canEdit = true,
  onSelectRecord,
}) => {
  const config = VARIANT_CONFIG[variant];
  const { token } = theme.useToken();
  const [activeTab, setActiveTab] = useState('contract');
  const [contract, setContract] = useState<CashContractInfo | null>(null);
  const [mainContract, setMainContract] = useState<CashContractInfo | null>(
    null,
  );
  const [contractLoading, setContractLoading] = useState(false);
  const [history, setHistory] = useState<CashRecordDetail[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [logs, setLogs] = useState<OperationLogRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const displayData = record;
  const recordId = displayData?.id;
  const recordVersion = displayData?.version;
  const contractId = displayData ? displayData[config.contractFilterKey] : null;
  const contractInfo =
    contract &&
    contractId !== null &&
    contractId !== undefined &&
    Number(contract.id) === Number(contractId)
      ? contract
      : null;
  const mainContractId = contractInfo?.main_contract_id;
  const mainContractInfo =
    mainContract &&
    mainContractId !== null &&
    mainContractId !== undefined &&
    Number(mainContract.id) === Number(mainContractId)
      ? mainContract
      : null;

  useEffect(() => {
    if (!open) {
      setActiveTab('contract');
      setContract(null);
      setMainContract(null);
      setHistory([]);
      setLogs([]);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !recordId) return;
    let cancelled = false;
    setContractLoading(true);
    request<{ success: boolean; data: CashRecordDetail }>(
      `${config.apiBase}/${recordId}/detail`,
      { method: 'GET' },
    )
      .then((res) => {
        if (cancelled) return;
        setContract(res.data?.contract ?? null);
        setMainContract(res.data?.mainContract ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setContract(null);
        setMainContract(null);
      })
      .finally(() => {
        if (!cancelled) setContractLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, config.apiBase, recordId, recordVersion]);

  useEffect(() => {
    if (!open || !recordId) return;
    let cancelled = false;
    setLogsLoading(true);
    request<{ success: boolean; data: OperationLogRow[] }>(
      `${config.apiBase}/${recordId}/logs`,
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
  }, [open, config.apiBase, recordId, recordVersion]);

  useEffect(() => {
    if (!open || !contractId) return;
    let cancelled = false;
    setHistoryLoading(true);
    request<{ success: boolean; data: CashRecordDetail[] }>(config.apiBase, {
      method: 'GET',
      params: {
        current: 1,
        pageSize: 100,
        [config.contractFilterKey]: contractId,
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
    config.contractFilterKey,
    contractId,
    recordVersion,
  ]);

  const contractName =
    (displayData?.[config.contractNameKey] as string | null | undefined) ||
    contractInfo?.contract_name ||
    '';
  const drawerTitle = contractName
    ? `${contractName} — ${config.title}`
    : config.title;

  const leftPartyName = displayData
    ? config.leftPartyOf(contractInfo, displayData)
    : '';
  const rightPartyName = displayData
    ? config.rightPartyOf(contractInfo, displayData)
    : '';

  const accountText = displayData
    ? [displayData.acct_name, displayData.acct_bank, displayData.acct_no]
        .filter(Boolean)
        .join(' · ') || '-'
    : '-';

  const topItems: DescriptionsProps['items'] = displayData
    ? config.topFields
        .map((key) => {
          const map: Record<
            TopFieldKey,
            { label: string; children: ReactNode }
          > = {
            contract: {
              label: config.contractFieldLabel,
              children: contractName || '-',
            },
            apply_date: {
              label: config.applyDateLabel,
              children: displayData.apply_date ?? '-',
            },
            biz_date: {
              label: config.bizDateLabel,
              children: displayData[config.bizDateKey] ?? '-',
            },
            payer: {
              label: '付款方',
              children: displayData.payer_name || '-',
            },
            payee: {
              label: '收款方',
              children: rightPartyName || '-',
            },
            account: {
              label: '收款账户',
              children: accountText,
            },
            acct_name: {
              label: '收款账户',
              children: displayData.acct_name || '-',
            },
            acct_no: {
              label: '收款账号',
              children: displayData.acct_no || '-',
            },
            acct_bank: {
              label: '开户银行',
              children: displayData.acct_bank || '-',
            },
            remarks: {
              label: '备注事项',
              children: <RemarkValue value={displayData.remarks} />,
            },
          };
          return { key, ...map[key] };
        })
        .filter((item) => {
          // 账户户名即收款方（合同对方派生、默认一致）：与收款方重复时不再单列
          if (
            item.key === 'acct_name' &&
            displayData.acct_name &&
            displayData.acct_name === rightPartyName
          ) {
            return false;
          }
          return true;
        })
    : [];

  const historyColumns: TableProps<CashRecordDetail>['columns'] = [
    ...(config.showHistoryApplyDate
      ? [
          {
            title: config.applyDateLabel,
            dataIndex: 'apply_date',
            width: 150,
            render: (value: unknown, row: CashRecordDetail) => (
              <Space size="small">
                <span>{(value as string | null) || '-'}</span>
                {row.id === displayData?.id ? <Tag>当前</Tag> : null}
              </Space>
            ),
          } as NonNullable<TableProps<CashRecordDetail>['columns']>[number],
        ]
      : []),
    {
      title: config.bizDateLabel,
      dataIndex: config.bizDateKey,
      width: 110,
      render: (value) => value || '-',
    },
    {
      title: config.amountLabel,
      dataIndex: config.amountKey,
      width: 150,
      align: 'right',
      render: (value) => (
        <Typography.Text strong>{formatCurrency(value)}</Typography.Text>
      ),
    },
    {
      title: config.statusLabel,
      dataIndex: 'status',
      width: 90,
      render: (_, row) => (
        <Tag color={enumColor(config.statusDict, row.status)}>
          {enumText(config.statusDict, row.status, row.status ?? '-')}
        </Tag>
      ),
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      ellipsis: true,
      render: (value) => value || '-',
    },
  ];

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
              <Flex vertical gap="middle">
                <ContractInfoCard
                  contract={contractInfo}
                  contractName={contractName}
                  leftPartyName={leftPartyName}
                  rightPartyName={rightPartyName}
                  config={config}
                />
                {config.mainContractCard ? (
                  <ContractInfoCard
                    contract={mainContractInfo}
                    contractName={
                      (displayData.main_contract_name as
                        | string
                        | null
                        | undefined) ||
                      mainContractInfo?.contract_name ||
                      ''
                    }
                    leftPartyName={mainContractInfo?.client_name || ''}
                    rightPartyName={mainContractInfo?.org_name || ''}
                    config={config.mainContractCard}
                  />
                ) : null}
              </Flex>
            ),
        },
        {
          key: 'history',
          label: `${config.recordsTabLabel} (${history.length})`,
          icon: <UnorderedListOutlined />,
          children: (
            <Card>
              <Table<CashRecordDetail>
                size="small"
                rowKey="id"
                columns={historyColumns}
                dataSource={history}
                loading={historyLoading}
                pagination={false}
                scroll={history.length > 8 ? { y: 300 } : undefined}
                locale={{ emptyText: config.recordsEmpty }}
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
          label: '附件',
          icon: <PaperClipOutlined />,
          children: (
            <Card>
              <RecordFilesField
                biz={variant === 'receipt' ? 'receive' : 'pay'}
                recordId={displayData.id}
                readOnly={!canEdit}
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
              moduleKey={config.moduleKey}
              fieldLabels={config.logFieldLabels}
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
                    <CashAmountPanel
                      record={displayData}
                      contract={contractInfo}
                      config={config}
                      background={
                        variant === 'receipt'
                          ? token.colorSuccessBg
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
    </Drawer>
  );
};

export default CashRecordDetailDrawer;
