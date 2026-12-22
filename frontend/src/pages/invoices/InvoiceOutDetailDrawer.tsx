import type { FC } from 'react';
import InvoiceDetailDrawer, {
  type InvoiceDetailRecord,
} from './InvoiceDetailDrawer';

export type InvoiceOutDetailRecord = InvoiceDetailRecord;

export interface InvoiceOutDetailDrawerProps {
  open: boolean;
  record: InvoiceOutDetailRecord | null;
  canEdit?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  onSelectRecord?: (record: InvoiceOutDetailRecord) => void;
  onChanged?: () => void;
}

/** 销项发票详情抽屉：票据卡片 + 总包合同信息 / 开票记录 / 操作记录 */
const InvoiceOutDetailDrawer: FC<InvoiceOutDetailDrawerProps> = (props) => (
  <InvoiceDetailDrawer variant="out" {...props} />
);

export default InvoiceOutDetailDrawer;
