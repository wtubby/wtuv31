import { SafetyCertificateOutlined } from '@ant-design/icons';
import type { TableProps } from 'antd';
import { Card, Empty, Space, Table, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';
import {
  BOND_ACTUAL_FORM,
  BOND_STATUS,
  BOND_TYPE,
  enumColor,
  enumText,
} from '@/constants/enums';

export interface ContractBondsTabProps {
  /** 总包模式：含总包直接担保 + 名下分包担保 */
  mainContractId?: number | null;
  /** 分包模式：仅该分包担保 */
  subContractId?: number | null;
  refreshToken?: number;
}

interface BondRow {
  id: number;
  type: string;
  status: string;
  plan_amt?: string | number | null;
  actual_amt?: string | number | null;
  actual_form?: string | null;
  issuer?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  remarks?: string | null;
  main_contract_name?: string | null;
  sub_contract_name?: string | null;
}

/** 保函/担保 Tab（总包按树范围、分包按分包过滤，只读展示 + 45 天临期标注） */
const ContractBondsTab: React.FC<ContractBondsTabProps> = ({
  mainContractId,
  subContractId,
  refreshToken,
}) => {
  const [rows, setRows] = useState<BondRow[]>([]);
  const [loading, setLoading] = useState(false);
  const today = dayjs().format('YYYY-MM-DD');
  const nearDueLimit = dayjs().add(45, 'day').format('YYYY-MM-DD');
  const isMainScope = !subContractId;

  const load = useCallback(async () => {
    if (!subContractId && !mainContractId) {
      setRows([]);
      return;
    }
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: BondRow[] }>(
        '/api/bond',
        {
          method: 'GET',
          params: subContractId
            ? { current: 1, pageSize: 100, sub_contract_id: subContractId }
            : {
                current: 1,
                pageSize: 100,
                main_contract_tree_id: mainContractId,
              },
        },
      );
      setRows(res.data ?? []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [mainContractId, subContractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const endDateRender = (_: unknown, record: BondRow) => {
    if (!record.end_date) return '-';
    const end = String(record.end_date).slice(0, 10);
    let tag = null;
    if (record.status === 'in_force') {
      if (end < today) tag = <Tag color="red">已逾期</Tag>;
      else if (end <= nearDueLimit) tag = <Tag color="orange">临期</Tag>;
    }
    return (
      <Space size={4}>
        <span>{end}</span>
        {tag}
      </Space>
    );
  };

  const columns: TableProps<BondRow>['columns'] = [
    {
      title: '担保类型',
      dataIndex: 'type',
      width: 100,
      render: (_, record) => (
        <Tag color={enumColor(BOND_TYPE, record.type)}>
          {enumText(BOND_TYPE, record.type, record.type ?? '-')}
        </Tag>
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
      width: 110,
      align: 'right',
      render: (_, record) => record.plan_amt ?? '-',
    },
    {
      title: '实缴金额',
      dataIndex: 'actual_amt',
      width: 110,
      align: 'right',
      render: (_, record) => record.actual_amt ?? '-',
    },
    {
      title: '实缴形式',
      dataIndex: 'actual_form',
      width: 88,
      render: (_, record) =>
        record.actual_form
          ? enumText(BOND_ACTUAL_FORM, record.actual_form, record.actual_form)
          : '-',
    },
    {
      title: '开立机构',
      dataIndex: 'issuer',
      width: 130,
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
      width: 150,
      render: endDateRender,
    },
    ...(isMainScope
      ? [
          {
            title: '关联合同',
            dataIndex: 'sub_contract_name',
            width: 180,
            ellipsis: true,
            render: (_: unknown, record: BondRow) =>
              record.sub_contract_name ||
              record.main_contract_name ||
              '总包合同',
          } as NonNullable<TableProps<BondRow>['columns']>[number],
        ]
      : []),
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 140,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
  ];

  return (
    <Card variant="borderless" styles={{ body: { padding: 16 } }}>
      <Typography.Text
        type="secondary"
        style={{ display: 'block', marginBottom: 8 }}
      >
        <SafetyCertificateOutlined /> 在保与 45
        天临期统计仅含状态为「担保中」的记录
      </Typography.Text>
      <Table<BondRow>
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
              description="暂无担保记录"
            />
          ),
        }}
      />
    </Card>
  );
};

export default ContractBondsTab;
