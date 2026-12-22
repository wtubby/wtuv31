import type { DescriptionsProps, TableProps } from 'antd';
import { Alert, Button, Card, Empty, Flex, Table, Tag, Typography } from 'antd';
import Decimal from 'decimal.js';
import { type Key, useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';
import { formatCurrency, formatCurrencyOrDash } from '@/utils/format';
import ContractTabSummary from './ContractTabSummary';

export interface ContractInvoicesTabProps {
  /** 销项 /api/out 或进项 /api/in */
  apiBase: '/api/out' | '/api/in';
  filterKey: 'main_contract_id' | 'sub_contract_id';
  contractId: number;
  /** 核算基准（比例分母） */
  baseAmt?: string | null;
  refreshToken?: number;
}

interface InvoiceRow {
  id: number;
  inv_no?: string | null;
  inv_date?: string | null;
  inv_amt?: string | number | null;
  tax_rate?: string | number | null;
  buyer_name?: string | null;
  seller_name?: string | null;
  remarks?: string | null;
}

/** 合同发票 Tab（销项 / 进项共用）：红冲负数高亮 + 多选净额汇总行 */
const ContractInvoicesTab: React.FC<ContractInvoicesTabProps> = ({
  apiBase,
  filterKey,
  contractId,
  baseAmt,
  refreshToken,
}) => {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    if (!contractId) return;
    setLoading(true);
    setLoadError(false);
    try {
      const res = await request<{
        success: boolean;
        data: InvoiceRow[];
        total: number;
      }>(apiBase, {
        method: 'GET',
        params: { current: 1, pageSize: 100, [filterKey]: contractId },
      });
      const list = res.data ?? [];
      setRows(list);
      // 默认全选当前列表
      setSelectedRowKeys(list.map((row) => row.id));
      setTotal(res.total ?? 0);
    } catch {
      setLoadError(true);
      setRows([]);
      setSelectedRowKeys([]);
    } finally {
      setLoading(false);
    }
  }, [apiBase, filterKey, contractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  // 净额小计与比例按当前多选记录汇总（含红冲负数），比例分母为核算基准
  const selectedKeySet = new Set(selectedRowKeys.map((key) => String(key)));
  const selectedNet = rows
    .reduce(
      (acc, row) =>
        selectedKeySet.has(String(row.id))
          ? acc.plus(new Decimal(row.inv_amt || 0))
          : acc,
      new Decimal(0),
    )
    .toNumber();
  const baseNum = Number(baseAmt);
  const hasBase =
    baseAmt !== null && baseAmt !== undefined && Number.isFinite(baseNum);
  const selectedPct =
    hasBase && baseNum > 0
      ? Number(((selectedNet / baseNum) * 100).toFixed(2))
      : null;
  const selectedDiff = hasBase
    ? new Decimal(baseNum).minus(selectedNet).toNumber()
    : null;

  const summaryItems: DescriptionsProps['items'] = [
    {
      key: 'net',
      label: '开票净额合计',
      children: formatCurrencyOrDash(selectedNet),
    },
    {
      key: 'diff',
      label: '开票差额',
      children: formatCurrencyOrDash(selectedDiff),
    },
    {
      key: 'base',
      label: '核算基准',
      children: formatCurrencyOrDash(baseAmt),
    },
    {
      key: 'pct',
      label: '开票比例',
      children: selectedPct === null ? '-' : `${selectedPct.toFixed(2)}%`,
    },
  ];

  const columns: TableProps<InvoiceRow>['columns'] = [
    {
      title: '开票日期',
      dataIndex: 'inv_date',
      width: 100,
      align: 'center',
      render: (_, record) => record.inv_date ?? '-',
    },
    {
      title: '发票号码',
      dataIndex: 'inv_no',
      width: 150,
      ellipsis: true,
      render: (_, record) => record.inv_no || '-',
    },
    {
      title: '发票金额',
      dataIndex: 'inv_amt',
      width: 150,
      align: 'right',
      render: (_, record) => {
        const num = Number(record.inv_amt || 0);
        if (num < 0) {
          return (
            <Flex justify="flex-end" align="center" gap={4}>
              <Typography.Text type="danger">
                {formatCurrency(num)}
              </Typography.Text>
              <Tag color="red">红冲</Tag>
            </Flex>
          );
        }
        return formatCurrencyOrDash(record.inv_amt);
      },
    },
    {
      title: '税率(%)',
      dataIndex: 'tax_rate',
      width: 80,
      align: 'right',
      render: (_, record) =>
        record.tax_rate === null ||
        record.tax_rate === undefined ||
        record.tax_rate === ''
          ? '-'
          : record.tax_rate,
    },
    {
      title: '销售方 / 购买方',
      dataIndex: 'seller_name',
      width: 200,
      render: (_, record) => (
        // 第一行销售方，第二行购买方
        <Flex vertical style={{ minWidth: 0 }}>
          <Typography.Text ellipsis>
            {record.seller_name || '-'}
          </Typography.Text>
          <Typography.Text type="secondary" ellipsis>
            {record.buyer_name || '-'}
          </Typography.Text>
        </Flex>
      ),
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 160,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
  ];

  if (loadError) {
    return (
      <Alert
        type="error"
        showIcon
        title="发票记录加载失败，请重试"
        action={<Button onClick={() => void load()}>重试</Button>}
      />
    );
  }

  return (
    <Flex vertical gap={12}>
      <ContractTabSummary
        items={summaryItems}
        extra={
          <Typography.Text type="secondary">共 {total} 张</Typography.Text>
        }
      />
      <Card variant="borderless" styles={{ body: { padding: 16 } }}>
        <Table<InvoiceRow>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          columns={columns}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys),
            columnWidth: 40,
          }}
          scroll={{ x: 'max-content' }}
          pagination={
            rows.length > 10 ? { pageSize: 10, showSizeChanger: false } : false
          }
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="暂无发票记录"
              />
            ),
          }}
        />
      </Card>
    </Flex>
  );
};

export default ContractInvoicesTab;
