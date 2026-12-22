import type { FC } from 'react';
import CashRecordDetailDrawer, {
  type CashRecordDetail,
} from '@/components/CashRecordDetailDrawer';

export type ReceiptDetailRecord = CashRecordDetail;

export interface ReceiptDetailDrawerProps {
  open: boolean;
  record: ReceiptDetailRecord | null;
  canEdit?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  /** 在「收款记录」中切换查看同一总包合同下的其它收款 */
  onSelectRecord?: (record: ReceiptDetailRecord) => void;
  /** 附件新增/删除后通知列表刷新附件数 */
  onChanged?: () => void;
}

/** 收款详情抽屉：金额卡片 + 总包合同信息 / 收款记录 / 操作记录 */
const ReceiptDetailDrawer: FC<ReceiptDetailDrawerProps> = (props) => (
  <CashRecordDetailDrawer variant="receipt" {...props} />
);

export default ReceiptDetailDrawer;
