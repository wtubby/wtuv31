import { useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';

export interface ContractSummaryOptions {
  /** 抽屉是否打开 */
  open: boolean;
  /** 合同 ID */
  contractId: number | null;
  /** 记录版本号：编辑保存后版本变化即触发重新加载 */
  version?: number;
  /** summary 接口路径 */
  url: string;
}

export interface ContractSummaryResult<T> {
  summary: T | null;
  loading: boolean;
  /** 加载失败（与「无数据」区分，界面需展示重试入口） */
  loadError: boolean;
  reload: () => void;
}

/**
 * 合同详情 summary 加载（总包 / 分包共用）：
 * - 打开抽屉、切换合同或记录版本变化时重新拉取
 * - 加载失败与空数据分离，便于界面给出明确重试入口
 */
export function useContractSummary<T>({
  open,
  contractId,
  version,
  url,
}: ContractSummaryOptions): ContractSummaryResult<T> {
  const [summary, setSummary] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    if (!open || !contractId) return;
    setLoading(true);
    setLoadError(false);
    try {
      const res = await request<{ success: boolean; data: T }>(url, {
        method: 'GET',
      });
      setSummary(res.data ?? null);
    } catch {
      setSummary(null);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [open, contractId, url]);

  useEffect(() => {
    if (!open || !contractId) {
      setSummary(null);
      return;
    }
    setSummary(null);
    void load();
  }, [open, contractId, version, load]);

  return { summary, loading, loadError, reload: load };
}
