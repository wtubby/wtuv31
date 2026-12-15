import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { queryPublicSettings } from '@/api/settings';

export const DEFAULT_SYSTEM_NAME = '工程财务管理系统';

interface AppSettingsContextValue {
  systemName: string;
  systemLogo: string | null;
  refreshSettings: () => Promise<void>;
}

const AppSettingsContext = createContext<AppSettingsContextValue | null>(null);

function normalizeName(value: string | null | undefined): string {
  const text = value?.trim();
  return text ? text : DEFAULT_SYSTEM_NAME;
}

function normalizeLogo(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

export function AppSettingsProvider({ children }: { children: ReactNode }) {
  const [systemName, setSystemName] = useState(DEFAULT_SYSTEM_NAME);
  const [systemLogo, setSystemLogo] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await queryPublicSettings();
      if (!mountedRef.current) return;
      setSystemName(normalizeName(res.data?.system_name));
      setSystemLogo(normalizeLogo(res.data?.system_logo));
    } catch {
      // 基础信息读取失败时保持默认值，不打断页面使用
    }
  }, []);

  useEffect(() => {
    void refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    document.title = systemName;
  }, [systemName]);

  const value = useMemo<AppSettingsContextValue>(
    () => ({ systemName, systemLogo, refreshSettings }),
    [systemName, systemLogo, refreshSettings],
  );

  return (
    <AppSettingsContext.Provider value={value}>
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useAppSettings(): AppSettingsContextValue {
  const context = useContext(AppSettingsContext);
  if (!context) {
    throw new Error('useAppSettings 必须在 AppSettingsProvider 内使用');
  }
  return context;
}
