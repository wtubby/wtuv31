import { Tag, Typography } from 'antd';
import type { FC } from 'react';
import DetailDrawer from '@/components/DetailDrawer';
import { enumColor, enumText, PAYMENT_STATUS } from '@/constants/enums';

export interface PaymentDetailRecord {
  id: number;
  version: number;
  org_name?: string | null;
  sub_contract_name?: string | null;
  pay_date?: string | null;
  apply_date?: string | null;
  pay_amt?: string | number | null;
  payer_name?: string | null;
  payee_name?: string | null;
  status: string;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: unknown;
}

export interface PaymentDetailDrawerProps {
  open: boolean;
  record: PaymentDetailRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
}

/** 付款详情抽屉：基本信息 + 底部编辑/删除操作 */
const PaymentDetailDrawer: FC<PaymentDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
}) => (
  <DetailDrawer<PaymentDetailRecord>
    open={open}
    title="付款详情"
    record={record}
    onClose={onClose}
    onEdit={onEdit}
    onDelete={onDelete}
    deleteTitle="确定删除该付款记录吗？"
    width="min(720px, 100vw)"
    column={{ xs: 1, sm: 2 }}
    items={(row) => [
      {
        key: 'status',
        label: '付款状态',
        children: (
          <Tag color={enumColor(PAYMENT_STATUS, row.status)}>
            {enumText(PAYMENT_STATUS, row.status, row.status ?? '-')}
          </Tag>
        ),
      },
      {
        key: 'pay_amt',
        label: '付款金额',
        children: (
          <Typography.Text strong>{row.pay_amt ?? '-'}</Typography.Text>
        ),
      },
      {
        key: 'sub_contract_name',
        label: '关联分包合同',
        span: 2,
        children: row.sub_contract_name || '-',
      },
      { key: 'org_name', label: '签约主体', children: row.org_name || '-' },
      { key: 'apply_date', label: '申请日期', children: row.apply_date ?? '-' },
      { key: 'pay_date', label: '付款日期', children: row.pay_date ?? '-' },
      {
        key: 'payer_name',
        label: '付款方名称',
        children: row.payer_name || '-',
      },
      {
        key: 'payee_name',
        label: '收款方名称',
        children: row.payee_name || '-',
      },
      {
        key: 'acct_name',
        label: '收款账户名',
        children: row.acct_name || '-',
      },
      { key: 'acct_no', label: '收款账号', children: row.acct_no || '-' },
      {
        key: 'acct_bank',
        label: '开户银行',
        children: row.acct_bank || '-',
      },
      {
        key: 'remarks',
        label: '备注',
        span: 2,
        children: (
          <span style={{ whiteSpace: 'pre-wrap' }}>{row.remarks || '-'}</span>
        ),
      },
      {
        key: 'created_at',
        label: '创建时间',
        children: row.created_at ?? '-',
      },
      {
        key: 'updated_at',
        label: '更新时间',
        children: row.updated_at ?? '-',
      },
    ]}
  />
);

export default PaymentDetailDrawer;
