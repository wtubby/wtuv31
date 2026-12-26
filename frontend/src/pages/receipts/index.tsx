import type { ProColumns } from '@ant-design/pro-components';
import { Flex, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import AttachmentCountIcon from '@/components/AttachmentCountIcon';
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
import { useAuth } from '@/stores/authStore';
import { createAccountRules } from '@/utils/account';
import { formatAmount } from '@/utils/format';
import ReceiptDetailDrawer from './ReceiptDetailDrawer';

interface ReceiptRow {
  id: number;
  version: number;
  /** 收款方：由关联总包合同承包单位（签约主体）派生 */
  org_name?: string | null;
  main_contract_name?: string | null;
  apply_date?: string | null;
  rec_date?: string | null;
  rec_amt: string;
  payer_name: string;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  status: string;
  remarks?: string | null;
  /** 服务端统计的收款附件数 */
  file_count?: number | string | null;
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
  {
    name: 'rec_date',
    label: '到账日期',
    type: 'date',
    notBefore: {
      field: 'apply_date',
      message: '实际到账日期不能早于请款日期',
    },
  },
  // 第二行：关联总包合同独占一行；选择后自动带出付款方缺省值、合同金额与承包单位账号
  {
    name: 'main_contract_id',
    label: '总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
    // 更换合同时清空已选的收款账号，重新从新组织的账号中选择
    clearOnChange: [
      'account_picker',
      'acct_name',
      'acct_no',
      'acct_bank',
      'payer_name',
    ],
    // 选择合同后带出合同发包单位作为付款方缺省值（随后可改）；收款方由合同承包单位派生
    fillFromOption: {
      payer_name: 'client_name',
    },
    span: 24,
  },
  // 第三行：签约组织 / 发包单位（由所选总包合同自动带出，仅文字展示）

  {
    name: 'client_name',
    label: '发包单位',
    type: 'display',
    optionsUrl: '/api/options/main-contracts',
    displayFrom: { field: 'main_contract_id', textKey: 'client_name' },
    placeholder: '选择合同后自动带出',
  },
  {
    name: 'org_name',
    label: '签约组织',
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
    // 允许负数（发包方多付/操作错误退回冲账），禁止 0 元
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
  // 实际付款方：默认从总包合同发包单位带出，支持改为第三方代付/银行代付
  {
    name: 'payer_name',
    label: '付款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
    placeholder: '实际付款方（默认为合同发包单位，可改为第三方代付/银行代付）',
    span: 24,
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
    // 清空选择（切换为未登记账户手工录入）时同步清空账户快照
    clearOnChange: ['acct_name', 'acct_no', 'acct_bank'],
    notSubmit: true,
    span: 24,
  },
  {
    name: 'acct_name',
    label: '账户名称',
    type: 'text',
    maxLength: 200,
    // 账户为单一事实源：从台账选定账户后三项只读快照；未选时可手工录入
    readOnly: (values) => Boolean(values.account_picker),
    placeholder: '选择收款账户后自动带出；现金等无账户时可留空',
    dependencies: ['acct_no', 'acct_bank'],
    rules: createAccountRules(),
  },
  {
    name: 'acct_no',
    label: '收款账号',
    type: 'text',
    maxLength: 30,
    readOnly: (values) => Boolean(values.account_picker),
    placeholder: '选择收款账户后自动带出',
  },
  {
    name: 'acct_bank',
    label: '开户银行',
    type: 'text',
    maxLength: 200,
    readOnly: (values) => Boolean(values.account_picker),
    placeholder: '选择收款账户后自动带出',
  },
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
  const { canEditModule } = useAuth();
  const canEdit = canEditModule('receive');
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
        <>
          <AttachmentCountIcon count={record.file_count} label="收款" />
          <Typography.Link
            style={{ whiteSpace: 'normal', textAlign: 'left' }}
            onClick={() => setDetail(record)}
          >
            {record.main_contract_name || '-'}
          </Typography.Link>
        </>
      ),
    },
    {
      title: '金额',
      dataIndex: 'rec_amt',
      width: 110,
      search: false,
      align: 'right',
      render: (_, record) => (
        <Typography.Text
          type={Number(record.rec_amt) < 0 ? 'danger' : undefined}
        >
          {formatAmount(record.rec_amt)}
        </Typography.Text>
      ),
    },
    {
      title: '发包单位',
      dataIndex: 'payer_name',
      width: 240,
      search: false,
      ellipsis: true,
    },
    {
      title: '收款单位',
      dataIndex: 'acct_name',
      width: 240,
      search: false,
      ellipsis: true,
      render: (_, record) => record.acct_name || '-',
    },
    {
      title: '收款账户',
      dataIndex: 'acct_name',
      width: 240,
      search: false,
      render: (_, record) => (
        // 开户银行在上、账号在下固定两行展示（账号完整显示），缺失用 '-' 占位以统一行高
        <Flex vertical style={{ minWidth: 0 }}>
          <Typography.Text ellipsis>{record.acct_bank || '-'}</Typography.Text>
          {record.acct_no ? (
            <Typography.Text type="secondary" ellipsis>
              {record.acct_no}
            </Typography.Text>
          ) : (
            <Typography.Text>-</Typography.Text>
          )}
        </Flex>
      ),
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
        title="收款管理"
        apiBase="/api/receive"
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={1390}
        tableSize="small"
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的收款记录，试试调整筛选条件',
          empty: '还没有收款记录，请先有总包合同后再登记收款',
        }}
        apiRef={crudRef}
        canEdit={canEdit}
        recordFiles={{ biz: 'receive' }}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <ReceiptDetailDrawer
        open={Boolean(detail)}
        record={detail}
        canEdit={canEdit}
        onClose={() => setDetail(null)}
        onEdit={canEdit ? handleDetailEdit : undefined}
        onDelete={canEdit ? handleDetailDelete : undefined}
        onSelectRecord={(next) => setDetail(next as ReceiptRow)}
        onChanged={() => crudRef.current?.reload()}
      />
    </>
  );
};

export default ReceivePage;
