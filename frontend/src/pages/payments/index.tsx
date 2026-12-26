import {
  FileProtectOutlined,
  InfoCircleOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import { Flex, Tag, Tooltip, Typography, theme } from 'antd';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import AttachmentCountIcon from '@/components/AttachmentCountIcon';
import type {
  CrudFieldConfig,
  CrudOption,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  enumColor,
  enumText,
  PAYMENT_STATUS,
  PAYMENT_STATUS_OPTIONS,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import { createAccountRules } from '@/utils/account';
import {
  bondItemText,
  bondVisual,
  isBondActive,
  parseBondSummary,
} from '@/utils/bond';
import { formatAmount } from '@/utils/format';
import PaymentDetailDrawer from './PaymentDetailDrawer';

interface PaymentRow {
  id: number;
  version: number;
  org_name?: string | null;
  sub_contract_name?: string | null;
  pay_date?: string | null;
  apply_date?: string | null;
  pay_amt: string;
  payer_name: string;
  /** 收款方：由关联分包合同的分包单位派生 */
  vendor_name?: string | null;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  status: string;
  remarks?: string | null;
  /** 服务端统计的付款附件数 */
  file_count?: number | string | null;
  [key: string]: any;
}

/** 担保类型图标，与分包合同列表「担保」列一致 */
const BOND_ICONS: Record<string, ReactNode> = {
  performance: <SafetyCertificateOutlined />,
  migrant_worker: <TeamOutlined />,
  other: <FileProtectOutlined />,
};

/** 分包合同选择框右侧的担保状态图标：绿=担保中、橙=临期、红=已失效/已逾期、灰=其它状态或未登记 */
function BondStatusSuffix({ summary }: { summary?: unknown }) {
  const { token } = theme.useToken();
  const items = parseBondSummary(summary);
  if (items.length === 0) {
    return (
      <Tooltip title="该合同未登记担保">
        <span
          style={{ display: 'inline-flex', color: token.colorTextDisabled }}
        >
          <InfoCircleOutlined />
        </span>
      </Tooltip>
    );
  }
  return (
    <Flex align="center" gap={6}>
      {items.map((item) => {
        const visual = bondVisual(item);
        const color =
          visual === 'active'
            ? token.colorSuccess
            : visual === 'near_due'
              ? token.colorWarning
              : visual === 'expired' || visual === 'overdue'
                ? token.colorError
                : token.colorTextDisabled;
        return (
          <Tooltip key={item.type} title={bondItemText(item)}>
            <span style={{ display: 'inline-flex', color, fontSize: 16 }}>
              {BOND_ICONS[item.type] ?? <FileProtectOutlined />}
            </span>
          </Tooltip>
        );
      })}
    </Flex>
  );
}

/**
 * 选择分包合同后的担保提示：
 * - 未登记任何担保 → 提示
 * - 存在非有效担保（过期/已退还/待登记/已替换）→ 逐项列出，仅警告不阻止保存
 * - 全部有效但存在临期（45 天内到期）→ 提示续保
 */
function noticeBondStatus(option: CrudOption | null) {
  if (!option) {
    return null;
  }
  const items = parseBondSummary(option.bond_summary);
  if (items.length === 0) {
    return {
      type: 'warning' as const,
      content: '所选分包合同未登记担保约定，请知悉',
    };
  }
  const problems: string[] = [];
  const abnormal = items.filter((item) => !isBondActive(item));
  if (abnormal.length > 0) {
    problems.push(
      `非有效担保：${abnormal.map((item) => bondItemText(item)).join('、')}`,
    );
  }
  const nearDue = items.filter((item) => bondVisual(item) === 'near_due');
  if (nearDue.length > 0) {
    problems.push(
      `即将到期：${nearDue.map((item) => bondItemText(item)).join('、')}`,
    );
  }
  if (problems.length > 0) {
    return {
      type: 'warning' as const,
      content: `所选分包合同担保存在异常（${problems.join('；')}），请知悉`,
    };
  }
  return null;
}

const fields: CrudFieldConfig[] = [
  // 第一行：申请日期 / 付款日期（付款状态由日期自动判定，不在表单中编辑）
  {
    name: 'apply_date',
    label: '申请日期',
    type: 'date',
    required: true,
  },
  {
    name: 'pay_date',
    label: '付款日期',
    type: 'date',
    notBefore: {
      field: 'apply_date',
      message: '实际付款日期不能早于申请日期',
    },
  },
  // 第二行：关联分包合同独占一行；选择后自动带出付款方缺省值、合同金额与分包单位收款账户
  {
    name: 'sub_contract_id',
    label: '分包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/sub-contracts',
    // 更换合同时清空已选的收款账号，重新从新单位的账号中选择
    clearOnChange: [
      'account_picker',
      'acct_name',
      'acct_no',
      'acct_bank',
      'payer_name',
    ],
    // 选择合同后带出签约主体作为付款方缺省值（随后可改）；收款方由合同分包单位派生
    fillFromOption: {
      payer_name: 'org_name',
    },
    // 选择框右侧显示担保状态图标；担保不在担保中时仅提示、不阻止保存
    suffix: (option) => <BondStatusSuffix summary={option?.bond_summary} />,
    onChangeNotice: noticeBondStatus,
    span: 24,
  },
  // 第三行：签约组织 / 分包单位（由所选分包合同自动带出，仅文字展示）
  {
    name: 'org_name',
    label: '签约组织',
    type: 'display',
    optionsUrl: '/api/options/sub-contracts',
    displayFrom: { field: 'sub_contract_id', textKey: 'org_name' },
    placeholder: '选择合同后自动带出',
  },
  {
    name: 'vendor_name',
    label: '分包单位',
    type: 'display',
    optionsUrl: '/api/options/sub-contracts',
    displayFrom: { field: 'sub_contract_id', textKey: 'vendor_name' },
    placeholder: '选择合同后自动带出',
  },
  // 第四行：付款金额 / 合同金额（自动带出，只读）
  {
    name: 'pay_amt',
    label: '付款金额',
    type: 'decimal',
    required: true,
    // 允许负数（对方多付/操作错误退回冲账），禁止 0 元
    forbidZero: true,
  },
  {
    name: 'contract_amt',
    label: '合同金额',
    type: 'display',
    optionsUrl: '/api/options/sub-contracts',
    displayFrom: { field: 'sub_contract_id', textKey: 'contract_amt' },
    placeholder: '选择合同后自动带出',
  },
  // 实际付款方：默认从分包合同签约主体带出，支持改为第三方代付/银行代付
  {
    name: 'payer_name',
    label: '付款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
    placeholder: '实际付款方（默认为合同签约主体，可改为第三方代付/银行代付）',
    span: 24,
  },
  // 下方：列出所选分包合同分包单位的银行账户供选择
  {
    name: 'account_picker',
    label: '收款账户',
    type: 'select',
    optionsUrlTemplate: '/api/options/company-accounts/{sub_contract_id}',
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
    // （台账未登记的账户，如班组/个人账户）
    readOnly: (values) => Boolean(values.account_picker),
    placeholder: '选择收款账户后自动带出；批量代付/现金等无单一账户时可留空',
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
    // 批量代付班组等无单一收款账户的场景：一笔记录 + 备注/附件承载明细
    placeholder: '批量代付班组工资等可注明人数与期间，明细通过附件上传',
    span: 24,
  },
];

/** 工具栏内联筛选：状态分段 + 关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'status',
    options: PAYMENT_STATUS_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同名称 / 付款方 / 收款方',
  },
];

const PayPage: React.FC = () => {
  const { canEditModule } = useAuth();
  const canEdit = canEditModule('pay');
  const [detail, setDetail] = useState<PaymentRow | null>(null);
  const crudRef = useRef<CrudPageApi<PaymentRow> | null>(null);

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

  const columns: ProColumns<PaymentRow>[] = [
    {
      title: '申请日期',
      dataIndex: 'apply_date',
      width: 100,
      sorter: true,
      search: false,
      render: (_, record) => record.apply_date ?? '-',
    },
    {
      title: '付款日期',
      dataIndex: 'pay_date',
      width: 100,
      sorter: true,
      search: false,
      render: (_, record) => record.pay_date ?? '-',
    },
    {
      title: '付款状态',
      dataIndex: 'status',
      align: 'center',
      width: 80,
      render: (_, record) => (
        <Tag color={enumColor(PAYMENT_STATUS, record.status)}>
          {enumText(PAYMENT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '分包合同',
      dataIndex: 'sub_contract_name',
      search: false,
      render: (_, record) => (
        <>
          <AttachmentCountIcon count={record.file_count} label="付款" />
          <Typography.Link
            style={{ whiteSpace: 'normal', textAlign: 'left' }}
            onClick={() => setDetail(record)}
          >
            {record.sub_contract_name || '-'}
          </Typography.Link>
        </>
      ),
    },
    {
      title: '金额',
      dataIndex: 'pay_amt',
      width: 110,
      search: false,
      align: 'right',
      render: (_, record) => (
        <Typography.Text
          type={Number(record.pay_amt) < 0 ? 'danger' : undefined}
        >
          {formatAmount(record.pay_amt)}
        </Typography.Text>
      ),
    },
    {
      title: '组织名称',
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
      dataIndex: 'acct_no',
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
      <CrudPage<PaymentRow>
        title="付款管理"
        apiBase="/api/pay"
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={1390}
        tableSize="small"
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的付款记录，试试调整筛选条件',
          empty: '还没有付款记录，请先有分包合同后再登记付款',
        }}
        apiRef={crudRef}
        canEdit={canEdit}
        recordFiles={{ biz: 'pay' }}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <PaymentDetailDrawer
        open={Boolean(detail)}
        record={detail}
        canEdit={canEdit}
        onClose={() => setDetail(null)}
        onEdit={canEdit ? handleDetailEdit : undefined}
        onDelete={canEdit ? handleDetailDelete : undefined}
        onSelectRecord={(next) => setDetail(next as PaymentRow)}
        onChanged={() => crudRef.current?.reload()}
      />
    </>
  );
};

export default PayPage;
