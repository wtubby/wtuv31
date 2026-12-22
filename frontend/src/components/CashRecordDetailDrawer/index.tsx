import {
  BookOutlined,
  HistoryOutlined,
  PaperClipOutlined,
  SwapOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import type { DescriptionsProps, TableProps, TabsProps } from 'antd';
import {
  Card,
  Col,
  Descriptions,
  Drawer,
  Flex,
  Row,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Typography,
  theme,
} from 'antd';
import dayjs from 'dayjs';
import type { FC, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import AmountRatioPanel from '@/components/contract-detail/AmountRatioPanel';
import DetailDrawerFooter from '@/components/contract-detail/DetailDrawerFooter';
import RemarkValue from '@/components/contract-detail/RemarkValue';
import { useRecordDetailData } from '@/components/contract-detail/useRecordDetailData';
import OperationLogPanel from '@/components/OperationLogPanel';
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
import { resolveRowAmountRatioBasis } from '@/utils/amountRatio';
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
  /** 附件新增/删除后通知列表刷新附件数 */
  onChanged?: () => void;
}

/** 顶部信息区可展示字段（金额卡片右侧） */
type TopFieldKey =
  | 'payer'
  | 'payee'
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
  onChanged,
}) => {
  const config = VARIANT_CONFIG[variant];
  const { token } = theme.useToken();
  const [activeTab, setActiveTab] = useState('contract');
  const topRef = useRef<HTMLDivElement>(null);

  const displayData = record;
  const contractId = displayData ? displayData[config.contractFilterKey] : null;
  const {
    contract,
    mainContract,
    contractLoading,
    history,
    historyLoading,
    logs,
    logsLoading,
  } = useRecordDetailData<CashContractInfo, CashRecordDetail>({
    open,
    apiBase: config.apiBase,
    recordId: displayData?.id,
    version: displayData?.version,
    historyFilterKey: config.contractFilterKey,
    historyContractId: contractId,
    includeMainContract: true,
  });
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
    }
  }, [open]);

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

  const topFieldMap: Record<
    TopFieldKey,
    { label: string; children: ReactNode }
  > = {
    payer: {
      label: '付款方',
      children: displayData?.payer_name || '-',
    },
    payee: {
      label: '收款方',
      children: rightPartyName || '-',
    },
    acct_name: {
      label: '收款账户',
      children: displayData?.acct_name || '-',
    },
    acct_no: {
      label: '收款账号',
      children: displayData?.acct_no || '-',
    },
    acct_bank: {
      label: '开户银行',
      children: displayData?.acct_bank || '-',
    },
    remarks: {
      label: '备注事项',
      children: <RemarkValue value={displayData?.remarks} />,
    },
  };

  const topItems: DescriptionsProps['items'] = displayData
    ? config.topFields
        .map((key) => ({ key, ...topFieldMap[key] }))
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
                onChanged={onChanged}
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

  const bizDateValue = displayData
    ? (displayData[config.bizDateKey] ?? displayData.apply_date)
    : null;
  const amountBasis = resolveRowAmountRatioBasis(contractInfo, bizDateValue);
  const amountDateText = bizDateValue
    ? dayjs(bizDateValue).format('YYYY-MM-DD')
    : '-';
  const amountValue = displayData
    ? Number(displayData[config.amountKey]) || 0
    : 0;

  return (
    <Drawer
      title={drawerTitle}
      open={open}
      size="min(960px, 100vw)"
      onClose={onClose}
      destroyOnHidden
      footer={
        displayData ? (
          <DetailDrawerFooter
            deleteTitle={config.deleteTitle}
            onDelete={onDelete}
            onEdit={onEdit}
            onClose={onClose}
          />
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
                    <AmountRatioPanel
                      title={config.amountLabel}
                      badge={
                        <Tag
                          color={enumColor(
                            config.statusDict,
                            displayData.status,
                          )}
                        >
                          {enumText(
                            config.statusDict,
                            displayData.status,
                            displayData.status ?? '-',
                          )}
                        </Tag>
                      }
                      amount={amountValue}
                      dateText={amountDateText}
                      basis={amountBasis}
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
