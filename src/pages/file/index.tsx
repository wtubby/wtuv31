import { PageContainer } from '@ant-design/pro-components';
import { request } from '@umijs/max';
import { Empty, Flex, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import ContractFilesPanel from '@/components/ContractFilesPanel';
import type { FilesMeta, HostScope } from '@/services/files';
import { queryFilesMeta } from '@/services/files';

interface OptionRow {
  value: number;
  label: string;
}

const FilePage: React.FC = () => {
  const [mainOptions, setMainOptions] = useState<OptionRow[]>([]);
  const [mainContractId, setMainContractId] = useState<number | undefined>(
    undefined,
  );
  const [meta, setMeta] = useState<FilesMeta | null>(null);
  const [fileModule, setFileModule] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    request<{ success: boolean; data: OptionRow[] }>(
      '/api/options/main-contracts',
      { method: 'GET' },
    )
      .then((res) => {
        if (cancelled) return;
        const rows = res.data ?? [];
        setMainOptions(rows);
        setMainContractId((prev) => prev ?? rows[0]?.value);
      })
      .catch(() => {
        if (!cancelled) setMainOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    queryFilesMeta()
      .then((res) => {
        if (cancelled) return;
        const data = res.data ?? null;
        setMeta(data);
        const modules = data?.modules ?? [];
        setFileModule((prev) => {
          if (prev && modules.some((item) => item.file_module === prev)) {
            return prev;
          }
          const preferred =
            modules.find((item) => item.file_module === 'contract') ??
            modules.find((item) => item.host_scope !== 'SUB') ??
            modules[0];
          return preferred?.file_module;
        });
      })
      .catch(() => {
        if (!cancelled) setMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedModule = useMemo(
    () => (meta?.modules ?? []).find((item) => item.file_module === fileModule),
    [meta, fileModule],
  );

  const hostScope: HostScope =
    selectedModule?.host_scope === 'SUB' ? 'SUB' : 'MAIN';

  const canEdit =
    Boolean(meta?.permissions?.can_edit) && selectedModule?.host_scope !== 'SUB';

  const moduleOptions = (meta?.modules ?? []).map((item) => ({
    value: item.file_module,
    label: item.description || item.file_module,
  }));

  return (
    <PageContainer title="文件管理">
      <Flex vertical gap="middle">
        <Flex gap="small" wrap="wrap" align="center">
          <Select
            allowClear
            placeholder="请选择总包合同"
            value={mainContractId}
            onChange={(value) => setMainContractId(value)}
            options={mainOptions}
            showSearch={{ optionFilterProp: 'label' }}
            style={{ width: 380 }}
          />
          <Select
            placeholder="请选择文件模块"
            value={fileModule}
            onChange={(value) => setFileModule(value)}
            options={moduleOptions}
            style={{ width: 200 }}
          />
        </Flex>
        {mainContractId && fileModule && selectedModule?.host_scope !== 'SUB' ? (
          <ContractFilesPanel
            key={`${mainContractId}-${fileModule}`}
            mainContractId={mainContractId}
            fileModule={fileModule}
            hostScope={hostScope}
            canEdit={canEdit}
          />
        ) : (
          <Empty description="请选择总包合同和文件模块" />
        )}
      </Flex>
    </PageContainer>
  );
};

export default FilePage;
