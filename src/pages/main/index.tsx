import type { ProColumns } from '@ant-design/pro-components';
import { Button, Popconfirm, Progress, Tag } from 'antd';
import { useRef, useState } from 'react';
import type { CrudFieldConfig, CrudPageApi } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import MainContractDetailDrawer from './components/MainContractDetailDrawer';

interface MainContractRow {
  id: number;
  version: number;
  org_name?: string | null;
  org_short_name?: string | null;
  client_name?: string | null;
  contract_name: string;
  status: string;
  contract_amt: string;
  settle_amt?: string | null;
  received_amt?: string | number | null;
  invoiced_amt?: string | number | null;
  sign_date?: string | null;
  start_date?: string | null;
  finish_date?: string | null;
  settle_date?: string | null;
  warranty_years?: string | null;
  warranty_date?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: any;
}

const STATUS_OPTIONS = [
  { label: '未签约', value: 'unsigned' },
  { label: '执行中', value: 'in_progress' },
  { label: '已完工', value: 'completed' },
  { label: '已完结', value: 'finalized' },
];

const STATUS_VALUE_ENUM: Record<string, { text: string }> = Object.fromEntries(
  STATUS_OPTIONS.map((item) => [item.value, { text: item.label }]),
);

const STATUS_TAG_COLOR: Record<string, string> = {
  unsigned: 'default',
  in_progress: 'processing',
  completed: 'success',
  finalized: 'cyan',
};

const fields: CrudFieldConfig[] = [
  {
    name: 'org_id',
    label: '签约主体',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/orgs',
  },
  {
    name: 'client_id',
    label: '发包单位',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/companies',
  },
  {
    name: 'contract_name',
    label: '合同名称',
    type: 'text',
    required: true,
    maxLength: 500,
    span: 24,
  },
  {
    name: 'status',
    label: '合同状态',
    type: 'select',
    defaultValue: 'unsigned',
    options: STATUS_OPTIONS,
  },
  {
    name: 'contract_amt',
    label: '合同金额',
    type: 'decimal',
    required: true,
  },
  { name: 'settle_amt', label: '结算金额', type: 'decimal' },
  { name: 'sign_date', label: '签约日期', type: 'date' },
  { name: 'start_date', label: '开工日期', type: 'date' },
  { name: 'finish_date', label: '竣工日期', type: 'date' },
  { name: 'settle_date', label: '结算日期', type: 'date' },
  {
    name: 'warranty_years',
    label: '保修年限（年）',
    type: 'decimal',
    precision: 1,
  },
  { name: 'warranty_date', label: '保修截止日期', type: 'date' },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

interface AmountProgressProps {
  amount?: string | number | null;
  contractAmt?: string | number | null;
}

/** 金额 + 进度条 + 百分比（金额按接口原样显示，不做千分位/货币符号格式化） */
const AmountProgress: React.FC<AmountProgressProps> = ({
  amount,
  contractAmt,
}) => {
  const total = Number(contractAmt ?? 0);
  const done = Number(amount ?? 0);
  const percent =
    Number.isFinite(total) && total > 0 && Number.isFinite(done)
      ? (done / total) * 100
      : 0;
  const barPercent = Math.min(100, Math.max(0, percent));
  const percentText = `${percent.toFixed(1)}%`;
  const amountText =
    amount === null || amount === undefined || amount === ''
      ? '0.00'
      : String(amount);
  return (
    <div style={{ lineHeight: 1.3 }}>
      <div style={{ fontWeight: 500 }}>{amountText}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Progress
            percent={barPercent}
            showInfo={false}
            size="small"
            strokeColor="#1677ff"
            railColor="#f0f0f0"
          />
        </div>
        <span
          style={{
            color: 'rgba(0, 0, 0, 0.45)',
            fontSize: 12,
            whiteSpace: 'nowrap',
          }}
        >
          {percentText}
        </span>
      </div>
    </div>
  );
};

const MainContractPage: React.FC = () => {
  const [detail, setDetail] = useState<MainContractRow | null>(null);
  const crudRef = useRef<CrudPageApi<MainContractRow> | null>(null);

  const handleDetailEdit = () => {
    if (detail) {
      crudRef.current?.openEdit(detail);
    }
  };

  const handleDetailDelete = async () => {
    if (!detail) {
      return;
    }
    const ok = await crudRef.current?.remove(detail);
    if (ok) {
      setDetail(null);
    }
  };

  const columns: ProColumns<MainContractRow>[] = [
    {
      title: '关键字',
      dataIndex: 'keyword',
      hideInTable: true,
      fieldProps: { placeholder: '合同名称 / 发包单位' },
    },
    {
      title: '签约日期',
      dataIndex: 'sign_date',
      width: 94,
      align: 'center',
      sorter: true,
      search: false,
      render: (_, record) => record.sign_date ?? '-',
    },
    {
      title: '合同名称',
      dataIndex: 'contract_name',
      search: false,
      render: (_, record) => (
        <Button
          type="link"
          size="small"
          style={{ padding: 0, textAlign: 'left', whiteSpace: 'normal' }}
          onClick={() => setDetail(record)}
        >
          {record.contract_name}
        </Button>
      ),
    },
    {
      title: '签约主体',
      dataIndex: 'org_name',
      width: 80,
      align: 'center',
      search: false,
      ellipsis: true,
      render: (_, record) => record.org_short_name || record.org_name || '-',
    },
    {
      title: '发包单位',
      dataIndex: 'client_name',
      width: 230,
      search: false,
      ellipsis: true,
    },
    {
      title: '状态',
      dataIndex: 'status',
      align: 'center',
      width: 70,
      valueEnum: STATUS_VALUE_ENUM,
      render: (_, record) => (
        <Tag color={STATUS_TAG_COLOR[record.status] ?? 'default'}>
          {STATUS_VALUE_ENUM[record.status]?.text ?? record.status}
        </Tag>
      ),
    },
    {
      title: '开工日期',
      dataIndex: 'start_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.start_date ?? '-',
    },
    {
      title: '竣工日期',
      dataIndex: 'finish_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.finish_date ?? '-',
    },
    {
      title: '合同金额',
      dataIndex: 'contract_amt',
      width: 110,
      search: false,
      align: 'right',
    },
    {
      title: '结算金额',
      dataIndex: 'settle_amt',
      width: 110,
      search: false,
      align: 'right',
      render: (_, record) => record.settle_amt ?? '-',
    },
    {
      title: '收款',
      dataIndex: 'received_amt',
      width: 106,
      search: false,
      align: 'right',
      render: (_, record) => (
        <AmountProgress
          amount={record.received_amt}
          contractAmt={record.contract_amt}
        />
      ),
    },
    {
      title: '开票',
      dataIndex: 'invoiced_amt',
      width: 106,
      search: false,
      align: 'right',
      render: (_, record) => (
        <AmountProgress
          amount={record.invoiced_amt}
          contractAmt={record.contract_amt}
        />
      ),
    },
    
  ];

  return (
    <>
      <CrudPage<MainContractRow>
        title="总包合同"
        apiBase="/api/main"
        columns={columns}
        fields={fields}
        scrollX={936}
        hideActionColumn
        apiRef={crudRef}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <MainContractDetailDrawer
        open={Boolean(detail)}
        record={detail}
        onClose={() => setDetail(null)}
        extra={
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="small" onClick={handleDetailEdit}>
              编辑
            </Button>
            <Popconfirm
              title="确定删除该总包合同吗？"
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true }}
              onConfirm={handleDetailDelete}
            >
              <Button size="small" danger>
                删除
              </Button>
            </Popconfirm>
          </div>
        }
      />
    </>
  );
};

export default MainContractPage;
