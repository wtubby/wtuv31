import type { TableProps } from 'antd';
import { Card, Empty, Flex, Table, Tag, Typography } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';
import { formatCurrency, formatCurrencyOrDash } from '@/utils/format';

export interface ContractInvoicesTabProps {
  /** 销项 /api/out 或进项 /api/in */
  apiBase: '/api/out' | '/api/in';
  filterKey: 'main_contract_id' | 'sub_contract_id';
  contractId: number;
  /** summary 返回的净额（含红冲负数） */
  netAmt?: string | null;
  pct?: number | null;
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

/** 合同发票 Tab（销项 / 进项共用）：红冲负数高亮 + 净额小计 */
const ContractInvoicesTab: React.FC<ContractInvoicesTabProps> = ({
  apiBase,
  filterKey,
  contractId,
  netAmt,
  pct,
  refreshToken,
}) => {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!contractId) return;
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: InvoiceRow[] }>(
        apiBase,
        {
          method: 'GET',
          params: { current: 1, pageSize: 100, [filterKey]: contractId },
        },
      );
      setRows(res.data ?? []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [apiBase, filterKey, contractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const localNet = rows.reduce((acc, row) => acc + Number(row.inv_amt || 0), 0);
  const netText =
    netAmt === null || netAmt === undefined
      ? formatCurrency(localNet)
      : formatCurrencyOrDash(netAmt);

  const columns: TableProps<InvoiceRow>['columns'] = [
    {
      title: '发票号码',
      dataIndex: 'inv_no',
      width: 150,
      ellipsis: true,
      render: (_, record) => record.inv_no || '-',
    },
    {
      title: '开票日期',
      dataIndex: 'inv_date',
      width: 100,
      render: (_, record) => record.inv_date ?? '-',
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
      title: '购买方',
      dataIndex: 'buyer_name',
      width: 160,
      ellipsis: true,
      render: (_, record) => record.buyer_name || '-',
    },
    {
      title: '销售方',
      dataIndex: 'seller_name',
      width: 160,
      ellipsis: true,
      render: (_, record) => record.seller_name || '-',
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 160,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
  ];

  return (
    <Card variant="borderless" styles={{ body: { padding: 16 } }}>
      <Flex
        justify="space-between"
        align="center"
        gap={12}
        wrap
        style={{ marginBottom: 12 }}
      >
        <Typography.Text type="secondary">
          共 {rows.length} 张，净额小计：
          <Typography.Text strong>{netText}</Typography.Text>
          {pct !== null && pct !== undefined
            ? `（占核算基准 ${pct.toFixed(2)}%）`
            : ''}
        </Typography.Text>
      </Flex>
      <Table<InvoiceRow>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        columns={columns}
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
  );
};

export default ContractInvoicesTab;
