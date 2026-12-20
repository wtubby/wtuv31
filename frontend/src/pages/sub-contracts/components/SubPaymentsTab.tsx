import type { FC } from 'react';
import { useMemo } from 'react';
import CashFlowTab, {
  type CashFlowTabConfig,
} from '@/components/contract-detail/CashFlowTab';
import { PAYMENT_STATUS } from '@/constants/enums';

export interface SubPaymentsTabProps {
  subContractId: number;
  canEdit: boolean;
  onChanged: () => void;
  refreshToken?: number;
  paidAmt?: string | null;
  appliedAmt?: string | null;
  baseAmt?: string | null;
  paidPct?: number | null;
}

/** 分包付款记录 Tab：列表 + 行内确认付款 + 新增付款 */
const SubPaymentsTab: FC<SubPaymentsTabProps> = ({
  subContractId,
  canEdit,
  onChanged,
  refreshToken,
  paidAmt,
  appliedAmt,
  baseAmt,
  paidPct,
}) => {
  const config = useMemo<CashFlowTabConfig>(
    () => ({
      apiBase: '/api/pay',
      contractField: 'sub_contract_id',
      contractId: subContractId,
      dateField: 'pay_date',
      amountField: 'pay_amt',
      partyField: 'vendor_name',
      statusDict: PAYMENT_STATUS,
      accountsUrl: `/api/options/company-accounts/${subContractId}`,
      partiesUrl: `/api/options/contract-parties/sub/${subContractId}`,
      applyDateRequired: false,
      dateBeforeMessage: '实际付款日期不能早于申请日期',
      recordLabel: '付款记录',
      partyLabel: '收款方',
      applyDateLabel: '申请日期',
      dateLabel: '付款日期',
      amountLabel: '付款金额',
      totalLabel: '已付款合计',
      appliedLabel: '在途申请',
      pctLabel: '付款比例',
      confirmText: '确认付款',
      createText: '新增付款',
    }),
    [subContractId],
  );

  return (
    <CashFlowTab
      config={config}
      canEdit={canEdit}
      onChanged={onChanged}
      refreshToken={refreshToken}
      totalAmt={paidAmt}
      appliedAmt={appliedAmt}
      baseAmt={baseAmt}
      totalPct={paidPct}
    />
  );
};

export default SubPaymentsTab;
