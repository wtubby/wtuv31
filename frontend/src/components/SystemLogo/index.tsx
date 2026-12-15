import { BankOutlined } from '@ant-design/icons';
import type { CSSProperties, FC } from 'react';
import { useEffect, useState } from 'react';

interface SystemLogoProps {
  src: string | null;
  size?: number;
  color?: string;
  style?: CSSProperties;
}

/** 系统 Logo：配置了图片地址则展示图片，未配置或加载失败时回退为内置图标 */
const SystemLogo: FC<SystemLogoProps> = ({ src, size = 24, color, style }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        onError={() => setFailed(true)}
        style={{
          width: size,
          height: size,
          objectFit: 'contain',
          flexShrink: 0,
          ...style,
        }}
      />
    );
  }
  return (
    <BankOutlined style={{ fontSize: size, color, flexShrink: 0, ...style }} />
  );
};

export default SystemLogo;
