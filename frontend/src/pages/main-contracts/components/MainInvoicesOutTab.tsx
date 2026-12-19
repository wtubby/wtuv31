import ContractInvoicesTab from '@/components/contract-detail/ContractInvoicesTab';

export interface MainInvoicesOutTabProps {
  mainContractId: number;
  netAmt?: string | null;
  pct?: number | null;
  refreshToken?: number;
}

/** 总包销项开票 Tab：红冲负数 danger 标注 + 净额小计 */
const MainInvoicesOutTab: React.FC<MainInvoicesOutTabProps> = ({
  mainContractId,
  netAmt,
  pct,
  refreshToken,
}) => (
  <ContractInvoicesTab
    apiBase="/api/out"
    filterKey="main_contract_id"
    contractId={mainContractId}
    netAmt={netAmt}
    pct={pct}
    refreshToken={refreshToken}
  />
);

export default MainInvoicesOutTab;
