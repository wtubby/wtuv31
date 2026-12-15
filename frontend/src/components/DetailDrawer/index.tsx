import type { DescriptionsProps } from 'antd';
import { Descriptions, Drawer } from 'antd';
import type { ReactNode } from 'react';

export interface DetailDrawerProps<T> {
  open: boolean;
  title: string;
  record: T | null;
  items: (record: T) => DescriptionsProps['items'];
  onClose: () => void;
  width?: number;
  extra?: ReactNode;
}

/** 通用详情抽屉：以 Descriptions 展示单条记录 */
function DetailDrawer<T>({
  open,
  title,
  record,
  items,
  onClose,
  width = 640,
  extra,
}: DetailDrawerProps<T>) {
  return (
    <Drawer
      title={title}
      open={open}
      size={width}
      onClose={onClose}
      destroyOnHidden
      extra={extra}
    >
      {record ? (
        <Descriptions column={1} bordered size="small" items={items(record)} />
      ) : null}
    </Drawer>
  );
}

export default DetailDrawer;
