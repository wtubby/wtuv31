import { App as AntdApp } from 'antd';
import type { FC } from 'react';
import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import type { FeedbackApis } from '@/api/request';
import { setFeedbackApis } from '@/api/request';
import ErrorBoundary from '@/components/ErrorBoundary';
import OfflineBanner from '@/components/OfflineBanner';
import router from '@/router/routes';
import { AuthProvider } from '@/stores/authStore';

/** 将 App 上下文中的 message/notification 注入请求错误处理 */
const AntdFeedbackBridge: FC = () => {
  const apis = AntdApp.useApp();
  useEffect(() => {
    const feedback: FeedbackApis = {
      message: apis.message,
      notification: apis.notification,
    };
    setFeedbackApis(feedback);
    return () => setFeedbackApis(null);
  }, [apis.message, apis.notification]);
  return null;
};

const App = () => (
  <AntdApp>
    <AntdFeedbackBridge />
    <OfflineBanner />
    <ErrorBoundary>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ErrorBoundary>
  </AntdApp>
);

export default App;
