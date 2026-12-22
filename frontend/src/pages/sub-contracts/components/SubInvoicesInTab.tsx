import ContractInvoicesTab from '@/components/contract-detail/ContractInvoicesTab';

export interface SubInvoicesInTabProps {
  subContractId: number;
  baseAmt?: string | null;
  refreshToken?: number;
}

/** 分包进项开票 Tab：红冲负数 danger 标注 + 多选净额小计 */
const SubInvoicesInTab: React.FC<SubInvoicesInTabProps> = ({
  subContractId,
  baseAmt,
  refreshToken,
}) => (
  <ContractInvoicesTab
    apiBase="/api/in"
    filterKey="sub_contract_id"
    contractId={subContractId}
    baseAmt={baseAmt}
    refreshToken={refreshToken}
  />
);

export default SubInvoicesInTab;
