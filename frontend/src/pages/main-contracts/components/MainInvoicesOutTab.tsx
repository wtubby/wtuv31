import ContractInvoicesTab from '@/components/contract-detail/ContractInvoicesTab';

export interface MainInvoicesOutTabProps {
  mainContractId: number;
  baseAmt?: string | null;
  refreshToken?: number;
}

/** 总包销项开票 Tab：红冲负数 danger 标注 + 多选净额小计 */
const MainInvoicesOutTab: React.FC<MainInvoicesOutTabProps> = ({
  mainContractId,
  baseAmt,
  refreshToken,
}) => (
  <ContractInvoicesTab
    apiBase="/api/out"
    filterKey="main_contract_id"
    contractId={mainContractId}
    baseAmt={baseAmt}
    refreshToken={refreshToken}
  />
);

export default MainInvoicesOutTab;
