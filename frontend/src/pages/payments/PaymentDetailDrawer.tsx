import type { FC } from 'react';
import CashRecordDetailDrawer, {
  type CashRecordDetail,
} from '@/components/CashRecordDetailDrawer';

export type PaymentDetailRecord = CashRecordDetail;

export interface PaymentDetailDrawerProps {
  open: boolean;
  record: PaymentDetailRecord | null;
  canEdit?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  /** 在「付款记录」中切换查看同一分包合同下的其它付款 */
  onSelectRecord?: (record: PaymentDetailRecord) => void;
  /** 附件新增/删除后通知列表刷新附件数 */
  onChanged?: () => void;
}

/** 付款详情抽屉：金额卡片 + 分包/总包合同信息 / 付款记录 / 操作记录 */
const PaymentDetailDrawer: FC<PaymentDetailDrawerProps> = (props) => (
  <CashRecordDetailDrawer variant="payment" {...props} />
);

export default PaymentDetailDrawer;
