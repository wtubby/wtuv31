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
import type { CurrentUser } from '@/api/auth';
import { logoutAccount, queryCurrentUser } from '@/api/auth';
import type { ModulePermission } from '@/constants/permissions';
import {
  resolveModuleAccess,
  resolveModuleEdit,
} from '@/constants/permissions';

interface AuthContextValue {
  user: CurrentUser | null;
  role: string | null;
  loading: boolean;
  initialized: boolean;
  canAdmin: boolean;
  /** 后端 /api/currentUser 返回的模块权限数组；null 表示尚未加载（登录态未知） */
  permissions: ModulePermission[] | null;
  refreshUser: (options?: { silent?: boolean }) => Promise<CurrentUser | null>;
  logout: () => Promise<void>;
  canAccessModule: (moduleKey: string) => boolean;
  /** 是否可以编辑指定模块（can_edit），用于控制写操作按钮可见性 */
  canEditModule: (moduleKey: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** 多标签页登出同步键（仅存时间戳，不含任何凭证） */
const LOGOUT_STORAGE_KEY = 'wtu:logout';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [permissions, setPermissions] = useState<ModulePermission[] | null>(
    null,
  );
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshUser = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent === true;
    if (!silent) setLoading(true);
    try {
      const res = await queryCurrentUser();
      const nextUser = res.data ?? null;
      if (mountedRef.current) {
        setUser(nextUser);
        setPermissions(nextUser?.permissions ?? []);
      }
      return nextUser;
    } catch {
      if (mountedRef.current) {
        setUser(null);
        setPermissions(null);
      }
      return null;
    } finally {
      if (mountedRef.current) {
        if (!silent) setLoading(false);
        setInitialized(true);
      }
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);
      setPermissions(null);
    };
    window.addEventListener('wtu:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('wtu:unauthorized', handleUnauthorized);
    };
  }, []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOGOUT_STORAGE_KEY && event.newValue) {
        setUser(null);
        setPermissions(null);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } catch {
      // 本地登录态仍需清理
    }
    setUser(null);
    setPermissions(null);
    try {
      // storage 事件不会触发当前标签页，仅通知其他标签页同步退出
      window.localStorage.setItem(LOGOUT_STORAGE_KEY, String(Date.now()));
    } catch {
      // 存储被禁用时忽略：仅影响多标签页同步
    }
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const role = user?.access ?? null;
    const canAdmin = role === 'admin';
    const canAccessModule = (moduleKey: string) =>
      resolveModuleAccess({ role, permissions }, moduleKey);
    const canEditModule = (moduleKey: string) =>
      resolveModuleEdit({ role, permissions }, moduleKey);
    return {
      user,
      role,
      loading,
      initialized,
      canAdmin,
      permissions,
      refreshUser,
      logout,
      canAccessModule,
      canEditModule,
    };
  }, [user, loading, initialized, permissions, refreshUser, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth 必须在 AuthProvider 内使用');
  }
  return context;
}
