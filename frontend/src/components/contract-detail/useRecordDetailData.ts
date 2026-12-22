import { useEffect, useState } from 'react';
import { request } from '@/api/request';
import type { OperationLogRow } from '@/components/OperationLogPanel';

interface UseRecordDetailDataOptions {
  open: boolean;
  apiBase: string;
  recordId?: number | null;
  /** 记录版本号：编辑保存后变化时重新加载 */
  version?: number;
  historyFilterKey: 'main_contract_id' | 'sub_contract_id';
  historyContractId?: number | null;
  /** 是否解析所属上级总包合同（付款详情需要） */
  includeMainContract?: boolean;
}

interface DetailPayload<Contract> {
  contract?: Contract | null;
  mainContract?: Contract | null;
}

/**
 * 单据详情聚合加载（发票 / 收付款详情抽屉共用）：
 * 打开或版本变化时并行拉取「详情 + 所属合同」「操作日志」「同合同历史记录」。
 */
export function useRecordDetailData<Contract, Row>({
  open,
  apiBase,
  recordId,
  version,
  historyFilterKey,
  historyContractId,
  includeMainContract = false,
}: UseRecordDetailDataOptions) {
  const [contract, setContract] = useState<Contract | null>(null);
  const [mainContract, setMainContract] = useState<Contract | null>(null);
  const [contractLoading, setContractLoading] = useState(false);
  const [history, setHistory] = useState<Row[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [logs, setLogs] = useState<OperationLogRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setContract(null);
      if (includeMainContract) setMainContract(null);
      setHistory([]);
      setLogs([]);
    }
  }, [open, includeMainContract]);

  useEffect(() => {
    if (!open || !recordId) return;
    let cancelled = false;
    setContractLoading(true);
    request<{ success: boolean; data: DetailPayload<Contract> }>(
      `${apiBase}/${recordId}/detail`,
      { method: 'GET' },
    )
      .then((res) => {
        if (cancelled) return;
        setContract(res.data?.contract ?? null);
        if (includeMainContract) {
          setMainContract(res.data?.mainContract ?? null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setContract(null);
        if (includeMainContract) setMainContract(null);
      })
      .finally(() => {
        if (!cancelled) setContractLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, apiBase, recordId, version, includeMainContract]);

  useEffect(() => {
    if (!open || !recordId) return;
    let cancelled = false;
    setLogsLoading(true);
    request<{ success: boolean; data: OperationLogRow[] }>(
      `${apiBase}/${recordId}/logs`,
      { method: 'GET' },
    )
      .then((res) => {
        if (!cancelled) setLogs(res.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setLogs([]);
      })
      .finally(() => {
        if (!cancelled) setLogsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, apiBase, recordId, version]);

  useEffect(() => {
    if (!open || !historyContractId) return;
    let cancelled = false;
    setHistoryLoading(true);
    request<{ success: boolean; data: Row[] }>(apiBase, {
      method: 'GET',
      params: {
        current: 1,
        pageSize: 100,
        [historyFilterKey]: historyContractId,
      },
    })
      .then((res) => {
        if (!cancelled) setHistory(res.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, apiBase, historyFilterKey, historyContractId, version]);

  return {
    contract,
    mainContract,
    contractLoading,
    history,
    historyLoading,
    logs,
    logsLoading,
  };
}
