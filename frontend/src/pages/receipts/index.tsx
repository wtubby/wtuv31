import type { ProColumns } from '@ant-design/pro-components';
import { Flex, Tag, Tooltip, Typography } from 'antd';
import { useRef, useState } from 'react';
import type {
  CrudFieldConfig,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  enumColor,
  enumText,
  RECEIPT_STATUS,
  RECEIPT_STATUS_OPTIONS,
} from '@/constants/enums';
import ReceiptDetailDrawer from './ReceiptDetailDrawer';

interface ReceiptRow {
  id: number;
  version: number;
  org_name?: string | null;
  main_contract_name?: string | null;
  apply_date?: string | null;
  rec_date?: string | null;
  rec_amt: string;
  payer_name: string;
  payee_name: string;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  status: string;
  remarks?: string | null;
  [key: string]: any;
}

const fields: CrudFieldConfig[] = [
  // 第一行：请款日期 / 实际到账日期（收款状态由日期自动判定，不在表单中编辑）
  {
    name: 'apply_date',
    label: '请款日期',
    type: 'date',
    required: true,
  },
  { name: 'rec_date', label: '到账日期', type: 'date' },
  // 第二行：关联总包合同独占一行；选择后自动带出双方单位、合同金额与承包单位账号
  {
    name: 'main_contract_id',
    label: '总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
    // 更换合同时清空已选的收款账号，重新从新组织的账号中选择
    clearOnChange: ['account_picker', 'acct_name', 'acct_no', 'acct_bank'],
    span: 24,
  },
  // 第三行：发包单位 / 承包单位（只读，由所选总包合同自动带出）
  {
    name: 'payer_name',
    label: '发包单位',
    type: 'display',
    optionsUrl: '/api/options/main-contracts',
    displayFrom: { field: 'main_contract_id', textKey: 'client_name' },
    placeholder: '选择合同后自动带出',
  },
  {
    name: 'payee_name',
    label: '承包单位',
    type: 'display',
    optionsUrl: '/api/options/main-contracts',
    displayFrom: { field: 'main_contract_id', textKey: 'org_name' },
    placeholder: '选择合同后自动带出',
  },
  // 第四行：收款金额 / 合同金额（自动带出，只读）
  {
    name: 'rec_amt',
    label: '收款金额',
    type: 'decimal',
    required: true,
    forbidZero: true,
  },
  {
    name: 'contract_amt',
    label: '合同金额',
    type: 'display',
    optionsUrl: '/api/options/main-contracts',
    displayFrom: { field: 'main_contract_id', textKey: 'contract_amt' },
    placeholder: '选择合同后自动带出',
  },
  // 下方：列出所选合同承包单位（我方签约主体）的银行账户供选择
  {
    name: 'account_picker',
    label: '收款账户',
    type: 'select',
    optionsUrlTemplate: '/api/options/org-accounts/{main_contract_id}',
    placeholder: '选择银行账户自动填充',
    fillFromOption: {
      acct_name: 'acct_name',
      acct_no: 'acct_no',
      acct_bank: 'acct_bank',
    },
    notSubmit: true,
    span: 24,
  },
  { name: 'acct_name', label: '账户名称', type: 'text', maxLength: 200 },
  { name: 'acct_no', label: '收款账号', type: 'text', maxLength: 30 },
  { name: 'acct_bank', label: '开户银行', type: 'text', maxLength: 200 },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

/** 工具栏内联筛选：状态分段 + 关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'status',
    options: RECEIPT_STATUS_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同名称 / 付款方 / 收款方',
  },
];

const ReceivePage: React.FC = () => {
  const [detail, setDetail] = useState<ReceiptRow | null>(null);
  const crudRef = useRef<CrudPageApi<ReceiptRow> | null>(null);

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

  const columns: ProColumns<ReceiptRow>[] = [
    {
      title: '请款日期',
      dataIndex: 'apply_date',
      width: 100,
      sorter: true,
      search: false,
      render: (_, record) => record.apply_date ?? '-',
    },
    {
      title: '到账日期',
      dataIndex: 'rec_date',
      width: 100,
      sorter: true,
      search: false,
      render: (_, record) => record.rec_date ?? '-',
    },
    {
      title: '收款状态',
      dataIndex: 'status',
      align: 'center',
      width: 80,
      render: (_, record) => (
        <Tag color={enumColor(RECEIPT_STATUS, record.status)}>
          {enumText(RECEIPT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '总包合同',
      dataIndex: 'main_contract_name',
      search: false,
      render: (_, record) => (
        <Typography.Link
          style={{ whiteSpace: 'normal', textAlign: 'left' }}
          onClick={() => setDetail(record)}
        >
          {record.main_contract_name || '-'}
        </Typography.Link>
      ),
    },
    {
      title: '付款方',
      dataIndex: 'payer_name',
      width: 240,
      search: false,
      ellipsis: true,
    },
    {
      title: '收款方',
      dataIndex: 'payee_name',
      width: 240,
      search: false,
      ellipsis: true,
    },
    {
      title: '金额',
      dataIndex: 'rec_amt',
      width: 110,
      search: false,
      align: 'right',
    },
    {
      title: '收款账户',
      dataIndex: 'acct_name',
      width: 240,
      search: false,
      render: (_, record) => {
        const { acct_name, acct_no, acct_bank } = record;
        if (!acct_name && !acct_no && !acct_bank) return '-';
        // 列表账号只显示后 4 位，开户银行与账号同一行展示，完整信息放在悬浮提示中
        const acctNoText = acct_no
          ? acct_no.length > 4
            ? `尾号 ${acct_no.slice(-4)}`
            : acct_no
          : '';
        const accountLine = [acct_bank, acctNoText].filter(Boolean).join(' · ');
        return (
          <Tooltip
            title={
              <Flex vertical gap={2}>
                <span>收款账户名：{acct_name || '-'}</span>
                <span>开户银行：{acct_bank || '-'}</span>
                <span>收款账号：{acct_no || '-'}</span>
              </Flex>
            }
          >
            <Flex vertical style={{ minWidth: 0 }}>
              <Typography.Text ellipsis>{acct_name || '-'}</Typography.Text>
              {accountLine ? (
                <Typography.Text
                  type="secondary"
                  ellipsis
                  style={{ fontSize: 12 }}
                >
                  {accountLine}
                </Typography.Text>
              ) : null}
            </Flex>
          </Tooltip>
        );
      },
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 140,
      search: false,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
  ];

  return (
    <>
      <CrudPage<ReceiptRow>
        title="收款"
        apiBase="/api/receive"
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={1390}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的收款记录，试试调整筛选条件',
          empty: '还没有收款记录，请先有总包合同后再登记收款',
        }}
        apiRef={crudRef}
        recordFiles={{ biz: 'receive' }}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <ReceiptDetailDrawer
        open={Boolean(detail)}
        record={detail}
        onClose={() => setDetail(null)}
        onEdit={handleDetailEdit}
        onDelete={handleDetailDelete}
        onSelectRecord={(next) => setDetail(next as ReceiptRow)}
      />
    </>
  );
};

export default ReceivePage;
