import type { DescriptionsProps, TableProps } from 'antd';
import { Card, Empty, Flex, Table, Tag, Typography } from 'antd';
import Decimal from 'decimal.js';
import { type Key, useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';
import ContractTabSummary from '@/components/contract-detail/ContractTabSummary';
import { enumColor, enumText, SUB_CONTRACT_TYPE } from '@/constants/enums';
import { formatCurrencyOrDash } from '@/utils/format';

export interface MainSubContractsTabProps {
  mainContractId: number;
  refreshToken?: number;
}

interface SubRow {
  id: number;
  contract_name: string;
  vendor_name?: string | null;
  type?: string | null;
  status?: string | null;
  contract_amt?: string | number | null;
  settle_amt?: string | number | null;
  settle_date?: string | null;
  paid_amt?: string | number | null;
  sign_date?: string | null;
}

/** 总包分包合同 Tab：多选汇总行 + 列表展示 */
const MainSubContractsTab: React.FC<MainSubContractsTabProps> = ({
  mainContractId,
  refreshToken,
}) => {
  const [rows, setRows] = useState<SubRow[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!mainContractId) return;
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: SubRow[] }>(
        '/api/sub',
        {
          method: 'GET',
          params: {
            current: 1,
            pageSize: 100,
            main_contract_id: mainContractId,
          },
        },
      );
      const list = res.data ?? [];
      setRows(list);
      // 默认全选当前列表
      setSelectedRowKeys(list.map((row) => row.id));
    } catch {
      setRows([]);
      setSelectedRowKeys([]);
    } finally {
      setLoading(false);
    }
  }, [mainContractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  // 分包总额（按各合同核算基准：已结算取结算金额，否则取合同金额）、已付与比例按当前多选记录汇总
  const selectedKeySet = new Set(selectedRowKeys.map((key) => String(key)));
  const selectedBase = rows.reduce((acc, row) => {
    if (!selectedKeySet.has(String(row.id))) return acc;
    const settled = Boolean(row.settle_date) && Number(row.settle_amt) > 0;
    const base = settled ? row.settle_amt : row.contract_amt;
    return acc.plus(new Decimal(base || 0));
  }, new Decimal(0));
  const selectedPaid = rows.reduce((acc, row) => {
    if (!selectedKeySet.has(String(row.id))) return acc;
    return acc.plus(new Decimal(row.paid_amt || 0));
  }, new Decimal(0));
  const unpaidAmt = selectedBase.minus(selectedPaid);
  const paidPct = selectedBase.gt(0)
    ? Number(selectedPaid.div(selectedBase).mul(100).toFixed(2))
    : null;

  const summaryItems: DescriptionsProps['items'] = [
    {
      key: 'total',
      label: '分包总额',
      children: formatCurrencyOrDash(selectedBase.toNumber()),
    },
    {
      key: 'paid',
      label: '已付分包款',
      children: formatCurrencyOrDash(selectedPaid.toNumber()),
    },
    {
      key: 'unpaid',
      label: '未付分包款',
      children: formatCurrencyOrDash(unpaidAmt.toNumber()),
    },
    {
      key: 'pct',
      label: '付款比例',
      children: paidPct === null ? '-' : `${paidPct.toFixed(2)}%`,
    },
  ];

  const columns: TableProps<SubRow>['columns'] = [
    {
      title: '签约日期',
      dataIndex: 'sign_date',
      width: 90,
      align: 'center',
      render: (_, record) => record.sign_date ?? '-',
    },
    {
      title: '分包合同名称',
      dataIndex: 'contract_name',
      width: 220,
      ellipsis: true,
    },
    {
      title: '分包单位',
      dataIndex: 'vendor_name',
      width: 150,
      ellipsis: true,
      render: (_, record) => record.vendor_name || '-',
    },
    {
      title: '分包类型',
      dataIndex: 'type',
      width: 80,
      align: 'center',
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
      title: '合同金额',
      dataIndex: 'contract_amt',
      width: 110,
      align: 'right',
      render: (_, record) => record.contract_amt ?? '-',
    },
    {
      title: '结算金额',
      dataIndex: 'settle_amt',
      width: 110,
      align: 'right',
      render: (_, record) => record.settle_amt ?? '-',
    },
    {
      title: '已付款',
      dataIndex: 'paid_amt',
      width: 110,
      align: 'right',
      render: (_, record) => record.paid_amt ?? '-',
    },
  ];

  return (
    <Flex vertical gap={12}>
      <ContractTabSummary
        items={summaryItems}
        extra={
          <Typography.Text type="secondary">
            共 {rows.length} 份
          </Typography.Text>
        }
      />
      <Card variant="borderless" styles={{ body: { padding: 16 } }}>
        <Table<SubRow>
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
                description="暂无分包合同"
              />
            ),
          }}
        />
      </Card>
    </Flex>
  );
};

export default MainSubContractsTab;
