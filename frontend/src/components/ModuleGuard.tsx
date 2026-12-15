import { Button, Result } from 'antd';
import type { ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { MENU_ITEMS } from '@/constants/menu';
import { useAuth } from '@/stores/authStore';

interface ModuleGuardProps {
  moduleKey: string;
  children: ReactNode;
}

/** 路由级模块权限守卫：无权限时展示 403 页面 */
export const ModuleGuard = ({ moduleKey, children }: ModuleGuardProps) => {
  const { canAccessModule } = useAuth();
  const navigate = useNavigate();

  if (!canAccessModule(moduleKey)) {
    return (
      <Result
        status="403"
        title="403"
        subTitle="抱歉，你没有访问该页面的权限，请联系管理员授权。"
        extra={
          <Button type="primary" onClick={() => navigate('/')}>
            返回首页
          </Button>
        }
      />
    );
  }

  return <>{children}</>;
};

/** 根路径跳转到当前用户第一个可访问的业务模块 */
export const HomeRedirect = () => {
  const { canAccessModule } = useAuth();
  const firstAllowed = MENU_ITEMS.find((item) =>
    canAccessModule(item.moduleKey),
  );

  if (!firstAllowed) {
    return (
      <Result
        status="403"
        title="403"
        subTitle="暂无可访问的功能模块，请联系管理员分配权限。"
      />
    );
  }
  return <Navigate to={firstAllowed.path} replace />;
};
