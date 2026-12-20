import type { FC } from 'react';
import { useMemo } from 'react';
import CashFlowTab, {
  type CashFlowTabConfig,
} from '@/components/contract-detail/CashFlowTab';
import { RECEIPT_STATUS } from '@/constants/enums';

export interface MainReceiptsTabProps {
  mainContractId: number;
  canEdit: boolean;
  onChanged: () => void;
  refreshToken?: number;
  receivedAmt?: string | null;
  appliedAmt?: string | null;
  baseAmt?: string | null;
  receivedPct?: number | null;
}

/** 总包收款记录 Tab：列表 + 行内确认到账 + 新增收款 */
const MainReceiptsTab: FC<MainReceiptsTabProps> = ({
  mainContractId,
  canEdit,
  onChanged,
  refreshToken,
  receivedAmt,
  appliedAmt,
  baseAmt,
  receivedPct,
}) => {
  const config = useMemo<CashFlowTabConfig>(
    () => ({
      apiBase: '/api/receive',
      contractField: 'main_contract_id',
      contractId: mainContractId,
      dateField: 'rec_date',
      amountField: 'rec_amt',
      partyField: 'payer_name',
      statusDict: RECEIPT_STATUS,
      accountsUrl: `/api/options/org-accounts/${mainContractId}`,
      partiesUrl: `/api/options/contract-parties/main/${mainContractId}`,
      applyDateRequired: true,
      dateBeforeMessage: '实际到账日期不能早于请款日期',
      recordLabel: '收款记录',
      partyLabel: '付款方',
      applyDateLabel: '请款日期',
      dateLabel: '到账日期',
      amountLabel: '收款金额',
      totalLabel: '已到账合计',
      appliedLabel: '在途请款',
      pctLabel: '到账比例',
      confirmText: '确认到账',
      createText: '新增收款',
    }),
    [mainContractId],
  );

  return (
    <CashFlowTab
      config={config}
      canEdit={canEdit}
      onChanged={onChanged}
      refreshToken={refreshToken}
      totalAmt={receivedAmt}
      appliedAmt={appliedAmt}
      baseAmt={baseAmt}
      totalPct={receivedPct}
    />
  );
};

export default MainReceiptsTab;
