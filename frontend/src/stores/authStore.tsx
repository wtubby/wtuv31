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
import { resetUnauthorizedNotice } from '@/api/request';
import type { ModulePermission } from '@/constants/permissions';
import {
  resolveModuleAccess,
  resolveModuleEdit,
} from '@/constants/permissions';

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  initialized: boolean;
  refreshUser: (options?: { silent?: boolean }) => Promise<CurrentUser | null>;
  logout: () => Promise<void>;
  canAccessModule: (moduleKey: string) => boolean;
  /** 是否可以编辑指定模块（can_edit），用于控制写操作按钮可见性 */
  canEditModule: (moduleKey: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** 多标签页登出同步键（仅存时间戳，不含任何凭证） */
const LOGOUT_STORAGE_KEY = 'wtu:logout';

/** 收到 403 后刷新权限的最小间隔，避免并发 403 触发多次请求 */
const FORBIDDEN_REFRESH_INTERVAL_MS = 3000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const mountedRef = useRef(true);
  const lastForbiddenRefreshRef = useRef(0);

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
        if (nextUser) {
          resetUnauthorizedNotice();
        }
      }
      return nextUser;
    } catch {
      if (mountedRef.current) {
        setUser(null);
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
    };
    window.addEventListener('wtu:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('wtu:unauthorized', handleUnauthorized);
    };
  }, []);

  // 权限被收回 / 变更后（接口返回 403）节流刷新当前用户，同步菜单与按钮显隐
  useEffect(() => {
    if (!user) return;
    const handleForbidden = () => {
      const now = Date.now();
      if (
        now - lastForbiddenRefreshRef.current <
        FORBIDDEN_REFRESH_INTERVAL_MS
      ) {
        return;
      }
      lastForbiddenRefreshRef.current = now;
      void refreshUser({ silent: true });
    };
    window.addEventListener('wtu:forbidden', handleForbidden);
    return () => {
      window.removeEventListener('wtu:forbidden', handleForbidden);
    };
  }, [user, refreshUser]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOGOUT_STORAGE_KEY && event.newValue) {
        setUser(null);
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
    try {
      // storage 事件不会触发当前标签页，仅通知其他标签页同步退出
      window.localStorage.setItem(LOGOUT_STORAGE_KEY, String(Date.now()));
    } catch {
      // 存储被禁用时忽略：仅影响多标签页同步
    }
  }, []);

  const role = user?.access ?? null;
  const permissions = useMemo<ModulePermission[] | null>(
    () => (user ? (user.permissions ?? []) : null),
    [user],
  );
  const canAccessModule = useCallback(
    (moduleKey: string) =>
      resolveModuleAccess({ role, permissions }, moduleKey),
    [role, permissions],
  );
  const canEditModule = useCallback(
    (moduleKey: string) => resolveModuleEdit({ role, permissions }, moduleKey),
    [role, permissions],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      initialized,
      refreshUser,
      logout,
      canAccessModule,
      canEditModule,
    }),
    [
      user,
      loading,
      initialized,
      refreshUser,
      logout,
      canAccessModule,
      canEditModule,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth 必须在 AuthProvider 内使用');
  }
  return context;
}
