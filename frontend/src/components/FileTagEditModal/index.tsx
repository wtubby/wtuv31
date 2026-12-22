import { Flex, Modal, Select, Typography } from 'antd';
import type { FC } from 'react';

interface FileTagOption {
  value: string;
  label: string;
}

interface FileTagEditModalProps {
  open: boolean;
  title: string;
  fileName: string;
  tag?: string;
  tagOptions: FileTagOption[];
  saving: boolean;
  onTagChange: (value: string | undefined) => void;
  onOk: () => void;
  onCancel: () => void;
}

/** 修改文件资料类型弹窗（业务附件区与合同文件面板共用） */
const FileTagEditModal: FC<FileTagEditModalProps> = ({
  open,
  title,
  fileName,
  tag,
  tagOptions,
  saving,
  onTagChange,
  onOk,
  onCancel,
}) => (
  <Modal
    title={title}
    open={open}
    okText="保存"
    cancelText="取消"
    confirmLoading={saving}
    onOk={onOk}
    onCancel={onCancel}
    destroyOnHidden
    mask={{ closable: false }}
  >
    <Flex vertical gap="small">
      <Typography.Text type="secondary">文件名</Typography.Text>
      <Typography.Text>{fileName || '-'}</Typography.Text>
      <Typography.Text type="secondary">资料类型</Typography.Text>
      <Select
        allowClear
        placeholder="选择资料类型"
        value={tag}
        onChange={(value) => onTagChange(value)}
        options={tagOptions}
      />
    </Flex>
  </Modal>
);

export default FileTagEditModal;
