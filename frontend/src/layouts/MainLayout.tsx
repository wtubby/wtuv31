import {
  BankOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  UserOutlined,
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import {
  Avatar,
  Button,
  Dropdown,
  Flex,
  Layout,
  Menu,
  Typography,
  theme,
} from 'antd';
import type { FC } from 'react';
import { Suspense, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import PageLoading from '@/components/PageLoading';
import { MENU_ITEMS } from '@/constants/menu';
import { useAuth } from '@/stores/authStore';

const { Header, Sider, Content } = Layout;

const MainLayout: FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const { token } = theme.useToken();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, canAccessModule, logout } = useAuth();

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

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const userMenu: MenuProps = {
    items: [
      {
        key: 'logout',
        icon: <LogoutOutlined />,
        label: '退出登录',
      },
    ],
    onClick: ({ key }) => {
      if (key === 'logout') {
        void handleLogout();
      }
    },
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        trigger={null}
        width={208}
        collapsedWidth={64}
        theme="light"
        style={{
          borderInlineEnd: `1px solid ${token.colorBorderSecondary}`,
          background: token.colorBgContainer,
        }}
      >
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
          <BankOutlined style={{ fontSize: 20, flexShrink: 0 }} />
          {collapsed ? null : <span>工程财务管理系统</span>}
        </Flex>
        <Menu
          mode="inline"
          selectedKeys={activeItem ? [activeItem.path] : []}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
          style={{ borderInlineEnd: 0 }}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            height: 56,
            lineHeight: '56px',
            paddingInline: 16,
            background: token.colorBgContainer,
            borderBottom: `1px solid ${token.colorBorderSecondary}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Flex align="center" gap={12}>
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed((value) => !value)}
              aria-label={collapsed ? '展开菜单' : '收起菜单'}
            />
            <Typography.Text strong style={{ fontSize: 16 }}>
              {activeItem?.label ?? ''}
            </Typography.Text>
          </Flex>
          <Dropdown menu={userMenu} placement="bottomRight" trigger={['click']}>
            <Button type="text" style={{ height: 40, paddingInline: 8 }}>
              <Flex align="center" gap={8}>
                <Avatar size="small" icon={<UserOutlined />} />
                <span>{user?.name || '用户'}</span>
              </Flex>
            </Button>
          </Dropdown>
        </Header>
        <Content style={{ padding: 24, minHeight: 0 }}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </Content>
      </Layout>
    </Layout>
  );
};

export default MainLayout;
