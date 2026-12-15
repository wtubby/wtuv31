import { Typography } from 'antd';
import type { FC } from 'react';
import DetailDrawer from '@/components/DetailDrawer';

export interface InvoiceOutDetailRecord {
  id: number;
  version: number;
  inv_no: string;
  inv_code?: string | null;
  inv_date?: string | null;
  inv_amt?: string | number | null;
  tax_rate?: string | number | null;
  buyer_name?: string | null;
  seller_name?: string | null;
  main_contract_name?: string | null;
  org_name?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: unknown;
}

export interface InvoiceOutDetailDrawerProps {
  open: boolean;
  record: InvoiceOutDetailRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
}

/** 销项发票详情抽屉：基本信息 + 底部编辑/删除操作 */
const InvoiceOutDetailDrawer: FC<InvoiceOutDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
}) => (
  <DetailDrawer<InvoiceOutDetailRecord>
    open={open}
    title="销项发票详情"
    record={record}
    onClose={onClose}
    onEdit={onEdit}
    onDelete={onDelete}
    deleteTitle="确定删除该销项发票吗？"
    width="min(720px, 100vw)"
    column={{ xs: 1, sm: 2 }}
    items={(row) => [
      {
        key: 'inv_amt',
        label: '发票金额',
        children: (
          <Typography.Text strong>{row.inv_amt ?? '-'}</Typography.Text>
        ),
      },
      { key: 'inv_date', label: '开票日期', children: row.inv_date ?? '-' },
      { key: 'inv_no', label: '发票号码', children: row.inv_no || '-' },
      {
        key: 'inv_code',
        label: '发票代码',
        children: row.inv_code || '-',
      },
      {
        key: 'tax_rate',
        label: '税率(%)',
        children:
          row.tax_rate === null ||
          row.tax_rate === undefined ||
          row.tax_rate === ''
            ? '-'
            : `${row.tax_rate}%`,
      },
      { key: 'org_name', label: '签约主体', children: row.org_name || '-' },
      {
        key: 'main_contract_name',
        label: '关联总包合同',
        span: 2,
        children: row.main_contract_name || '-',
      },
      {
        key: 'buyer_name',
        label: '购买方',
        span: 2,
        children: row.buyer_name || '-',
      },
      {
        key: 'seller_name',
        label: '销售方',
        span: 2,
        children: row.seller_name || '-',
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

export default InvoiceOutDetailDrawer;
