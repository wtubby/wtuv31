import { Typography } from 'antd';
import type { FC } from 'react';

/** 详情备注展示：空值显示「无备注」，长文本两行省略并悬停展示全文 */
const RemarkValue: FC<{ value?: string | null }> = ({ value }) => {
  if (!value?.trim()) {
    return <>无备注</>;
  }
  return (
    <Typography.Paragraph ellipsis={{ rows: 2, tooltip: value }}>
      {value}
    </Typography.Paragraph>
  );
};

export default RemarkValue;
