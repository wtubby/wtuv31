import { BankOutlined, LockOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Flex, Form, Input, Typography } from 'antd';
import type { FC } from 'react';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { loginAccount } from '@/api/auth';
import SystemLogo from '@/components/SystemLogo';
import { useAppSettings } from '@/stores/appSettingsStore';
import { useAuth } from '@/stores/authStore';
import { getSafeRedirectUrl } from '@/utils/redirect';

interface LoginFormValues {
  username: string;
  password: string;
}

const LoginPage: FC = () => {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading, initialized, refreshUser } = useAuth();
  const { systemName, systemLogo } = useAppSettings();
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const redirectParam = new URLSearchParams(location.search).get('redirect');
  const redirectUrl = getSafeRedirectUrl(redirectParam, '/');

  useEffect(() => {
    if (initialized && !loading && user) {
      navigate(redirectUrl, { replace: true });
    }
  }, [initialized, loading, user, navigate, redirectUrl]);

  const handleFinish = async (values: LoginFormValues) => {
    setSubmitting(true);
    setErrorText(null);
    try {
      const res = await loginAccount({ ...values, type: 'account' });
      if (res.status === 'ok') {
        message.success('登录成功！');
        const current = await refreshUser();
        if (current) {
          navigate(redirectUrl, { replace: true });
        } else {
          setErrorText('登录成功但获取用户信息失败，请重试');
        }
        return;
      }
      setErrorText('错误的用户名或密码');
    } catch {
      setErrorText('登录失败，请重试！');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Flex
      align="center"
      justify="center"
      style={{ minHeight: '100vh', padding: 24, background: '#f5f7fa' }}
    >
      <Card style={{ width: 380 }}>
        <Flex
          align="center"
          justify="center"
          gap={12}
          wrap="nowrap"
          style={{ marginBottom: 24 }}
        >
          <Flex
            align="center"
            justify="center"
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: systemLogo ? 'transparent' : '#1677ff',
              color: '#fff',
              fontSize: 24,
            }}
          >
            {systemLogo ? (
              <SystemLogo
                src={systemLogo}
                size={48}
                color="#1677ff"
                style={{ borderRadius: 12 }}
              />
            ) : (
              <BankOutlined />
            )}
          </Flex>
          <Typography.Title level={3} style={{ margin: 0 }}>
            {systemName}
          </Typography.Title>
        </Flex>
        {errorText ? (
          <Alert
            type="error"
            showIcon
            title={errorText}
            style={{ marginBottom: 16 }}
          />
        ) : null}
        <Form<LoginFormValues>
          name="login"
          layout="horizontal"
          size="large"
          onFinish={handleFinish}
          autoComplete="off"
        >
          <Form.Item
            name="username"
            rules={[{ required: true, message: '请输入用户名' }]}
          >
            <Input
              prefix={<UserOutlined />}
              placeholder="用户名"
              autoComplete="username"
            />
          </Form.Item>
          <Form.Item
            name="password"
            rules={[{ required: true, message: '请输入密码' }]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="密码"
              autoComplete="current-password"
            />
          </Form.Item>
          <Form.Item style={{ marginBottom: 0 }}>
            <Button type="primary" htmlType="submit" block loading={submitting}>
              登录
            </Button>
          </Form.Item>
        </Form>
      </Card>
    </Flex>
  );
};

export default LoginPage;
