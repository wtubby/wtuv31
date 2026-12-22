import {
  BookOutlined,
  HistoryOutlined,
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
import { CONTRACT_STATUS, enumColor, enumText } from '@/constants/enums';
import { LOG_FIELDS } from '@/constants/logFields';
import { resolveRowAmountRatioBasis } from '@/utils/amountRatio';
import { formatCurrency, formatCurrencyOrDash } from '@/utils/format';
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
  canEdit?: boolean;
  /** 在「开票记录」中切换查看同一合同下的其它发票 */
  onSelectRecord?: (record: InvoiceDetailRecord) => void;
  /** 附件新增/删除后通知列表刷新附件数 */
  onChanged?: () => void;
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
  canEdit = true,
  onSelectRecord,
  onChanged,
}) => {
  const config = VARIANT_CONFIG[variant];
  const { token } = theme.useToken();
  const [activeTab, setActiveTab] = useState('contract');
  const topRef = useRef<HTMLDivElement>(null);
  const printRef = useRef<HTMLDivElement>(null);

  const displayData = record;
  const contractId = displayData
    ? variant === 'out'
      ? displayData.main_contract_id
      : displayData.sub_contract_id
    : null;
  const {
    contract,
    contractLoading,
    history,
    historyLoading,
    logs,
    logsLoading,
  } = useRecordDetailData<InvoiceContractInfo, InvoiceDetailRecord>({
    open,
    apiBase: config.apiBase,
    recordId: displayData?.id,
    version: displayData?.version,
    historyFilterKey: config.historyFilterKey,
    historyContractId: contractId,
  });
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
    }
  }, [open]);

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
          children: (
            <Flex vertical gap="middle">
              {contractLoading && !contractInfo ? (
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
              )}
              <Card>
                <RecordFilesField
                  biz={variant === 'in' ? 'in' : 'out'}
                  recordId={displayData.id}
                  readOnly={!canEdit}
                  layout="cards"
                  onChanged={onChanged}
                />
              </Card>
            </Flex>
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
          key: 'logs',
          label: `操作记录 (${logs.length})`,
          icon: <HistoryOutlined />,
          children: (
            <OperationLogPanel
              logs={logs}
              loading={logsLoading}
              moduleKey={variant}
              fieldLabels={LOG_FIELDS[variant].fields}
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
                      title="开票金额"
                      badge={
                        displayData.tax_rate !== null &&
                        displayData.tax_rate !== undefined &&
                        displayData.tax_rate !== '' ? (
                          <Tag color={config.tagColor}>
                            税率 {displayData.tax_rate}%
                          </Tag>
                        ) : null
                      }
                      amount={Number(displayData.inv_amt) || 0}
                      dateText={
                        displayData.inv_date
                          ? dayjs(displayData.inv_date).format('YYYY-MM-DD')
                          : '-'
                      }
                      basis={resolveRowAmountRatioBasis(
                        contractInfo,
                        displayData.inv_date,
                      )}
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
