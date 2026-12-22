import { Button, Flex, Popconfirm, Space } from 'antd';
import type { FC } from 'react';

interface DetailDrawerFooterProps {
  deleteTitle: string;
  onDelete?: () => void | Promise<void>;
  onEdit?: () => void;
  onClose: () => void;
}

/** 单据详情抽屉底部操作栏：左删除（带二次确认），右编辑/关闭 */
const DetailDrawerFooter: FC<DetailDrawerFooterProps> = ({
  deleteTitle,
  onDelete,
  onEdit,
  onClose,
}) => (
  <Flex align="center" justify="space-between" gap={12}>
    <div>
      {onDelete ? (
        <Popconfirm
          title={deleteTitle}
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
);

export default DetailDrawerFooter;
