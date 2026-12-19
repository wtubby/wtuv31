import ContractInvoicesTab from '@/components/contract-detail/ContractInvoicesTab';

export interface SubInvoicesInTabProps {
  subContractId: number;
  netAmt?: string | null;
  pct?: number | null;
  refreshToken?: number;
}

/** 分包进项开票 Tab：红冲负数 danger 标注 + 净额小计 */
const SubInvoicesInTab: React.FC<SubInvoicesInTabProps> = ({
  subContractId,
  netAmt,
  pct,
  refreshToken,
}) => (
  <ContractInvoicesTab
    apiBase="/api/in"
    filterKey="sub_contract_id"
    contractId={subContractId}
    netAmt={netAmt}
    pct={pct}
    refreshToken={refreshToken}
  />
);

export default SubInvoicesInTab;
