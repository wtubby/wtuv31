import type { DescriptionsProps } from 'antd';
import { Button, Descriptions, Drawer, Flex, Popconfirm, Space } from 'antd';
import type { ReactNode } from 'react';

export interface DetailDrawerProps<T> {
  open: boolean;
  title: ReactNode;
  record: T | null;
  items: (record: T) => DescriptionsProps['items'];
  onClose: () => void;
  width?: number | string;
  extra?: ReactNode;
  /** 编辑入口：传入后底部操作栏显示「编辑」按钮 */
  onEdit?: () => void;
  /** 删除入口：传入后底部操作栏显示「删除」按钮（带二次确认） */
  onDelete?: () => void | Promise<void>;
  deleteTitle?: string;
  /** Descriptions 列数，默认 1 */
  column?: DescriptionsProps['column'];
  /** Descriptions 是否带边框，默认 true */
  bordered?: boolean;
  /** 基本信息下方的自定义内容（如关联列表、账号管理等） */
  children?: ReactNode;
}

/** 通用详情抽屉：以 Descriptions 展示单条记录，可选底部编辑/删除操作 */
function DetailDrawer<T>({
  open,
  title,
  record,
  items,
  onClose,
  width,
  extra,
  onEdit,
  onDelete,
  deleteTitle,
  column = 1,
  bordered = true,
  children,
}: DetailDrawerProps<T>) {
  const hasActions = Boolean(onEdit || onDelete);
  return (
    <Drawer
      title={title}
      open={open}
      size={width}
      onClose={onClose}
      destroyOnHidden
      extra={extra}
      footer={
        hasActions ? (
          <Flex align="center" justify="space-between" gap={12}>
            <div>
              {onDelete ? (
                <Popconfirm
                  title={deleteTitle ?? '确定删除该记录吗？'}
                  okText="删除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => onDelete()}
                >
                  <Button danger>删除</Button>
                </Popconfirm>
              ) : null}
            </div>
            <Space>
              {onEdit ? (
                <Button type="primary" onClick={onEdit}>
                  编辑
                </Button>
              ) : null}
              <Button onClick={onClose}>关闭</Button>
            </Space>
          </Flex>
        ) : undefined
      }
    >
      {record ? (
        <Flex vertical gap={16}>
          <Descriptions
            column={column}
            bordered={bordered}
            size="small"
            items={items(record)}
          />
          {children}
        </Flex>
      ) : null}
    </Drawer>
  );
}

export default DetailDrawer;
