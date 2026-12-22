import {
  LogoutOutlined,
  SettingOutlined,
  UserOutlined,
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import {
  Avatar,
  Badge,
  Button,
  Flex,
  Layout,
  Menu,
  Tooltip,
  Typography,
  theme,
} from 'antd';
import type { FC } from 'react';
import { Suspense, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import PageLoading from '@/components/PageLoading';
import PersonalSettingsDrawer from '@/components/PersonalSettingsDrawer';
import SystemLogo from '@/components/SystemLogo';
import { USER_ROLE } from '@/constants/enums';
import { MENU_ITEMS } from '@/constants/menu';
import { useAppSettings } from '@/stores/appSettingsStore';
import { useAuth } from '@/stores/authStore';

const { Sider, Content } = Layout;

/** 侧栏折叠按钮箭头（与 wtu_v2 ProLayout 内置样式一致） */
const SiderArrowIcon: FC = () => (
  <svg
    width="1em"
    height="1em"
    viewBox="0 0 12 12"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M6.432 7.967a.448.448 0 01-.318.133h-.228a.46.46 0 01-.318-.133L2.488 4.85a.305.305 0 010-.43l.427-.43a.293.293 0 01.42 0L6 6.687l2.665-2.699a.299.299 0 01.426 0l.42.431a.305.305 0 010 .43L6.432 7.967z" />
  </svg>
);

const MainLayout: FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { token } = theme.useToken();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, canAccessModule, logout } = useAuth();
  const { systemName, systemLogo } = useAppSettings();

  const visibleItems = useMemo(
    () => MENU_ITEMS.filter((item) => canAccessModule(item.moduleKey)),
    [canAccessModule],
  );

  const menuItems: MenuProps['items'] = useMemo(
    () =>
      visibleItems.map((item) => {
        const Icon = item.icon;
        return {
          key: item.path,
          icon: <Icon />,
          label: item.label,
        };
      }),
    [visibleItems],
  );

  const activeItem = visibleItems.find(
    (item) =>
      location.pathname === item.path ||
      location.pathname.startsWith(`${item.path}/`),
  );

  const roleLabel = user ? (USER_ROLE[user.access]?.label ?? '用户') : '用户';

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <>
      <Layout style={{ minHeight: '100vh' }}>
        <Sider
          collapsible
          collapsed={collapsed}
          trigger={null}
          width={200}
          collapsedWidth={64}
          theme="light"
          style={{
            borderInlineEnd: `1px solid ${token.colorBorderSecondary}`,
            background: token.colorBgContainer,
            height: '100vh',
            position: 'sticky',
            top: 0,
          }}
        >
          <Flex vertical style={{ height: '100%' }}>
            <Flex
              align="center"
              justify={collapsed ? 'center' : 'flex-start'}
              gap={8}
              style={{
                height: 56,
                paddingInline: collapsed ? 0 : 16,
                color: token.colorPrimary,
                fontWeight: 600,
                fontSize: 16,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
              }}
            >
              <SystemLogo src={systemLogo} size={24} />
              {collapsed ? null : <span>{systemName}</span>}
            </Flex>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
              <Menu
                mode="inline"
                selectedKeys={activeItem ? [activeItem.path] : []}
                items={menuItems}
                onClick={({ key }) => navigate(key)}
                style={{ borderInlineEnd: 0 }}
              />
            </div>
            <div
              style={{
                borderTop: `1px solid ${token.colorBorderSecondary}`,
                padding: collapsed ? '8px 0' : '12px',
              }}
            >
              {collapsed ? (
                <Flex vertical align="center" gap={4}>
                  <Tooltip title={user?.name || '用户'} placement="right">
                    <Avatar
                      size={32}
                      src={user?.avatar || undefined}
                      icon={<UserOutlined />}
                    />
                  </Tooltip>
                  <Tooltip title="个人设置" placement="right">
                    <Button
                      type="text"
                      size="small"
                      icon={<SettingOutlined />}
                      onClick={() => setSettingsOpen(true)}
                      aria-label="个人设置"
                    />
                  </Tooltip>
                  <Tooltip title="退出登录" placement="right">
                    <Button
                      type="text"
                      size="small"
                      icon={<LogoutOutlined />}
                      loading={loggingOut}
                      onClick={() => void handleLogout()}
                      aria-label="退出登录"
                    />
                  </Tooltip>
                </Flex>
              ) : (
                <Flex vertical gap={8}>
                  <Flex align="center" gap={8} style={{ minWidth: 0 }}>
                    <Avatar
                      size={32}
                      src={user?.avatar || undefined}
                      icon={<UserOutlined />}
                    />
                    <Flex vertical style={{ minWidth: 0, flex: 1 }}>
                      <Typography.Text
                        strong
                        ellipsis
                        style={{ lineHeight: '18px' }}
                      >
                        {user?.name || '用户'}
                      </Typography.Text>
                      <Badge
                        status="success"
                        text={
                          <Typography.Text
                            type="secondary"
                            style={{ fontSize: 12 }}
                            ellipsis
                          >
                            {roleLabel}
                          </Typography.Text>
                        }
                      />
                    </Flex>
                  </Flex>
                  <Flex gap={4}>
                    <Button
                      type="text"
                      size="small"
                      icon={<SettingOutlined />}
                      onClick={() => setSettingsOpen(true)}
                      style={{ flex: 1 }}
                    >
                      个人设置
                    </Button>
                    <Button
                      type="text"
                      size="small"
                      icon={<LogoutOutlined />}
                      loading={loggingOut}
                      onClick={() => void handleLogout()}
                      style={{ flex: 1 }}
                    >
                      退出
                    </Button>
                  </Flex>
                </Flex>
              )}
            </div>
          </Flex>
          <Button
            type="text"
            shape="circle"
            size="small"
            aria-label={collapsed ? '展开菜单' : '收起菜单'}
            onClick={() => setCollapsed((value) => !value)}
            style={{
              position: 'absolute',
              top: 18,
              insetInlineEnd: -13,
              zIndex: 101,
              width: 24,
              height: 24,
              minWidth: 24,
              padding: 0,
              color: token.colorTextSecondary,
              backgroundColor: token.colorBgContainer,
              boxShadow:
                '0 2px 8px -2px rgba(0,0,0,0.05), 0 1px 4px -1px rgba(25,15,15,0.07), 0 0 1px 0 rgba(0,0,0,0.08)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                transition: 'transform 0.3s',
                transform: collapsed ? 'rotate(-90deg)' : 'rotate(90deg)',
              }}
            >
              <SiderArrowIcon />
            </span>
          </Button>
        </Sider>
        <Layout>
          {/* 主内容区留白对齐 wtu_v2：ProLayout/PageContainer 默认上下 32px、左右 40px，且只保留这一层内边距 */}
          <Content style={{ padding: '32px 40px', minHeight: 0 }}>
            <Suspense fallback={<PageLoading />}>
              <Outlet />
            </Suspense>
          </Content>
        </Layout>
      </Layout>
      <PersonalSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
};

export default MainLayout;
