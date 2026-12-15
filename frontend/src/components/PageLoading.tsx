import { Spin } from 'antd';

const PageLoading = ({ fullscreen = false }: { fullscreen?: boolean }) => (
  <div
    style={{
      minHeight: fullscreen ? '100vh' : 240,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    <Spin size="large" />
  </div>
);

export default PageLoading;
