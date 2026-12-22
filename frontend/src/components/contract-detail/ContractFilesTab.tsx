import type { HostScope } from '@/api/files';
import ContractFilesPanel from '@/components/ContractFilesPanel';

export interface ContractFilesTabProps {
  mainContractId: number;
  subContractId?: number | null;
  hostScope: HostScope;
  defaultModule: string;
  canEdit: boolean;
  /** 变化时重新拉取文件列表（供标签栏上传动作触发刷新） */
  refreshToken?: number;
  onChanged?: () => void;
}

/** 合同附件 Tab：固定使用默认文件模块并复用 ContractFilesPanel */
const ContractFilesTab: React.FC<ContractFilesTabProps> = ({
  mainContractId,
  subContractId,
  hostScope,
  defaultModule,
  canEdit,
  refreshToken,
  onChanged,
}) => (
  <ContractFilesPanel
    key={`${mainContractId}-${subContractId ?? 0}-${defaultModule}`}
    mainContractId={mainContractId}
    subContractId={subContractId ?? undefined}
    fileModule={defaultModule}
    hostScope={hostScope}
    canEdit={canEdit}
    refreshToken={refreshToken}
    onChanged={onChanged}
  />
);

export default ContractFilesTab;
