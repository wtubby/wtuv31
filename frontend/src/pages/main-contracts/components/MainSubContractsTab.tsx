import type { TableProps } from 'antd';
import { Card, Empty, Table, Tag, Typography } from 'antd';
import type { Key } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';
import { enumColor, enumText, SUB_CONTRACT_TYPE } from '@/constants/enums';

export interface MainSubContractsTabProps {
  mainContractId: number;
  canAccessPay: boolean;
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
  paid_amt?: string | number | null;
  sign_date?: string | null;
}

interface PayRow {
  id: number;
  pay_date?: string | null;
  apply_date?: string | null;
  pay_amt?: string | number | null;
  status?: string | null;
  /** 收款方：由分包合同分包单位派生 */
  vendor_name?: string | null;
}

const PAY_COLUMNS: TableProps<PayRow>['columns'] = [
  {
    title: '申请日期',
    dataIndex: 'apply_date',
    width: 100,
    render: (_, record) => record.apply_date ?? '-',
  },
  {
    title: '付款日期',
    dataIndex: 'pay_date',
    width: 100,
    render: (_, record) => record.pay_date ?? '-',
  },
  {
    title: '付款金额',
    dataIndex: 'pay_amt',
    width: 120,
    align: 'right',
    render: (_, record) => record.pay_amt ?? '-',
  },
  {
    title: '收款方',
    dataIndex: 'vendor_name',
    width: 160,
    ellipsis: true,
    render: (_, record) => record.vendor_name || '-',
  },
];

/** 总包分包合同 Tab：列表 + 展开懒加载该分包付款明细 */
const MainSubContractsTab: React.FC<MainSubContractsTabProps> = ({
  mainContractId,
  canAccessPay,
  refreshToken,
}) => {
  const [rows, setRows] = useState<SubRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Key[]>([]);
  const [payMap, setPayMap] = useState<Record<number, PayRow[]>>({});
  const [payLoading, setPayLoading] = useState<Record<number, boolean>>({});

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
      setRows(res.data ?? []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [mainContractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  // 摘要刷新后清空已缓存的付款明细，重新展开时再懒加载
  useEffect(() => {
    setPayMap({});
    setPayLoading({});
  }, [refreshToken]);

  const handleExpand = async (expanded: boolean, record: SubRow) => {
    setExpandedKeys((prev) =>
      expanded ? [...prev, record.id] : prev.filter((key) => key !== record.id),
    );
    if (!expanded || payMap[record.id]) return;
    setPayLoading((prev) => ({ ...prev, [record.id]: true }));
    try {
      const res = await request<{ success: boolean; data: PayRow[] }>(
        '/api/pay',
        {
          method: 'GET',
          params: { current: 1, pageSize: 100, sub_contract_id: record.id },
        },
      );
      setPayMap((prev) => ({ ...prev, [record.id]: res.data ?? [] }));
    } catch {
      setPayMap((prev) => ({ ...prev, [record.id]: [] }));
    } finally {
      setPayLoading((prev) => ({ ...prev, [record.id]: false }));
    }
  };

  const columns: TableProps<SubRow>['columns'] = [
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
    {
      title: '签订日期',
      dataIndex: 'sign_date',
      width: 100,
      render: (_, record) => record.sign_date ?? '-',
    },
  ];

  return (
    <Card variant="borderless" styles={{ body: { padding: 16 } }}>
      <Typography.Text
        type="secondary"
        style={{ display: 'block', marginBottom: 8 }}
      >
        点击行首展开可查看该分包的付款明细
      </Typography.Text>
      <Table<SubRow>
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
              description="暂无分包合同"
            />
          ),
        }}
        {...(canAccessPay
          ? {
              expandable: {
                expandedRowKeys: expandedKeys,
                onExpand: handleExpand,
                expandedRowRender: (record: SubRow) => (
                  <Table<PayRow>
                    rowKey="id"
                    size="small"
                    loading={Boolean(payLoading[record.id])}
                    dataSource={payMap[record.id] ?? []}
                    columns={PAY_COLUMNS}
                    pagination={false}
                    scroll={{ x: 'max-content' }}
                    locale={{
                      emptyText: (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description="该分包暂无付款记录"
                        />
                      ),
                    }}
                  />
                ),
              },
            }
          : {})}
      />
    </Card>
  );
};

export default MainSubContractsTab;
