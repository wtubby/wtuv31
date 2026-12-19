import { Flex, Select, Space, Typography } from 'antd';
import { useEffect, useState } from 'react';
import type { HostScope } from '@/api/files';
import { request } from '@/api/request';
import ContractFilesPanel from '@/components/ContractFilesPanel';

export interface ContractFilesTabProps {
  mainContractId: number;
  subContractId?: number | null;
  hostScope: HostScope;
  /** 归档资料模块白名单（与后端 counts.files 同源） */
  moduleKeys: string[];
  defaultModule: string;
  canEdit: boolean;
  onChanged?: () => void;
}

interface FileModuleOption {
  value: string;
  label: string;
  host_scope?: string;
}

/** 合同资料 Tab：按归档白名单切换文件模块并复用 ContractFilesPanel */
const ContractFilesTab: React.FC<ContractFilesTabProps> = ({
  mainContractId,
  subContractId,
  hostScope,
  moduleKeys,
  defaultModule,
  canEdit,
  onChanged,
}) => {
  const [modules, setModules] = useState<FileModuleOption[]>([
    { value: defaultModule, label: defaultModule },
  ]);
  const [moduleKey, setModuleKey] = useState(defaultModule);

  useEffect(() => {
    let cancelled = false;
    request<{ success: boolean; data: FileModuleOption[] }>(
      '/api/options/file-modules',
      { method: 'GET' },
    )
      .then((res) => {
        if (cancelled) return;
        const rows = (res.data ?? [])
          .filter((item) => moduleKeys.includes(item.value))
          .sort(
            (a, b) => moduleKeys.indexOf(a.value) - moduleKeys.indexOf(b.value),
          )
          .map(({ value, label }) => ({ value, label }));
        if (rows.length > 0) {
          setModules(rows);
          setModuleKey((prev) =>
            rows.some((item) => item.value === prev) ? prev : rows[0].value,
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [moduleKeys]);

  return (
    <Flex vertical gap="small">
      <Space size="small">
        <Typography.Text type="secondary">文件模块</Typography.Text>
        <Select
          value={moduleKey}
          onChange={(value) => setModuleKey(value)}
          options={modules}
          style={{ width: 220 }}
        />
      </Space>
      {moduleKey ? (
        <ContractFilesPanel
          key={`${mainContractId}-${subContractId ?? 0}-${moduleKey}`}
          mainContractId={mainContractId}
          subContractId={subContractId ?? undefined}
          fileModule={moduleKey}
          hostScope={hostScope}
          canEdit={canEdit}
          onChanged={onChanged}
        />
      ) : null}
    </Flex>
  );
};

export default ContractFilesTab;
