import type { FC } from 'react';
import InvoiceDetailDrawer, {
  type InvoiceDetailRecord,
} from './InvoiceDetailDrawer';

export type InvoiceInDetailRecord = InvoiceDetailRecord;

export interface InvoiceInDetailDrawerProps {
  open: boolean;
  record: InvoiceInDetailRecord | null;
  canEdit?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  onSelectRecord?: (record: InvoiceInDetailRecord) => void;
  onChanged?: () => void;
}

/** 进项发票详情抽屉：票据卡片 + 分包合同信息 / 开票记录 / 操作记录 */
const InvoiceInDetailDrawer: FC<InvoiceInDetailDrawerProps> = (props) => (
  <InvoiceDetailDrawer variant="in" {...props} />
);

export default InvoiceInDetailDrawer;
