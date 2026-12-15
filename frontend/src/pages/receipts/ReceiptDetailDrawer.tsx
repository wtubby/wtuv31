import { Tag, Typography } from 'antd';
import type { FC } from 'react';
import DetailDrawer from '@/components/DetailDrawer';
import { enumColor, enumText, RECEIPT_STATUS } from '@/constants/enums';

export interface ReceiptDetailRecord {
  id: number;
  version: number;
  org_name?: string | null;
  main_contract_name?: string | null;
  apply_date?: string | null;
  rec_date?: string | null;
  rec_amt?: string | number | null;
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

export interface ReceiptDetailDrawerProps {
  open: boolean;
  record: ReceiptDetailRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
}

/** 收款详情抽屉：基本信息 + 底部编辑/删除操作 */
const ReceiptDetailDrawer: FC<ReceiptDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
}) => (
  <DetailDrawer<ReceiptDetailRecord>
    open={open}
    title="收款详情"
    record={record}
    onClose={onClose}
    onEdit={onEdit}
    onDelete={onDelete}
    deleteTitle="确定删除该收款记录吗？"
    width="min(720px, 100vw)"
    column={{ xs: 1, sm: 2 }}
    items={(row) => [
      {
        key: 'status',
        label: '收款状态',
        children: (
          <Tag color={enumColor(RECEIPT_STATUS, row.status)}>
            {enumText(RECEIPT_STATUS, row.status, row.status ?? '-')}
          </Tag>
        ),
      },
      {
        key: 'rec_amt',
        label: '收款金额',
        children: (
          <Typography.Text strong>{row.rec_amt ?? '-'}</Typography.Text>
        ),
      },
      {
        key: 'main_contract_name',
        label: '关联总包合同',
        span: 2,
        children: row.main_contract_name || '-',
      },
      { key: 'org_name', label: '签约主体', children: row.org_name || '-' },
      { key: 'apply_date', label: '请款日期', children: row.apply_date ?? '-' },
      {
        key: 'rec_date',
        label: '实际到账日期',
        children: row.rec_date ?? '-',
      },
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

export default ReceiptDetailDrawer;
