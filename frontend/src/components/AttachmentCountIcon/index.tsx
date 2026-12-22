import { PaperClipOutlined } from '@ant-design/icons';
import { Tooltip, theme } from 'antd';
import type { CSSProperties } from 'react';

export interface AttachmentCountIconProps {
  /** 服务端统计的附件数（file_count） */
  count?: number | string | null;
  /** 附件所属单据名称，用于提示文案「已上传 N 个{label}附件」；不传则省略单据名 */
  label?: string;
  style?: CSSProperties;
}

/** 列表名称单元格的附件存在标识：有附件时展示回形针与数量提示 */
const AttachmentCountIcon: React.FC<AttachmentCountIconProps> = ({
  count,
  label,
  style,
}) => {
  const { token } = theme.useToken();
  const fileCount = Number(count) || 0;
  if (fileCount <= 0) {
    return null;
  }
  const hint = label
    ? `已上传 ${fileCount} 个${label}附件`
    : `已上传 ${fileCount} 个附件`;
  return (
    <Tooltip title={hint}>
      <PaperClipOutlined
        style={{ marginRight: 4, color: token.colorTextSecondary, ...style }}
      />
    </Tooltip>
  );
};

export default AttachmentCountIcon;
