import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
} from '@ant-design/icons';
import type { TableProps } from 'antd';
import {
  App,
  Button,
  Empty,
  Flex,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileItem, FilesMeta, HostScope } from '@/api/files';
import {
  deleteFile,
  downloadFile,
  fetchPreviewBlob,
  queryFiles,
  queryFilesMeta,
  updateFile,
} from '@/api/files';
import FilePreviewModal from '@/components/FilePreviewModal';

export interface ContractFilesPanelProps {
  mainContractId: number;
  subContractId?: number | null;
  fileModule: string;
  recordId?: number | null;
  hostScope: HostScope;
  canEdit: boolean;
  /** 变化时重新拉取文件列表（供外层上传动作触发刷新） */
  refreshToken?: number;
  /** 上传、编辑或删除成功后回调（供外层刷新合同摘要计数） */
  onChanged?: () => void;
}

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

function formatFileSize(size: number | string): string {
  const value = Number(size);
  if (!Number.isFinite(value) || value < 0) return '-';
  if (value >= 1024 * 1024) {
    return `${(value / 1024 / 1024).toFixed(1)} MB`;
  }
  return `${(value / 1024).toFixed(1)} KB`;
}

function extOf(record: FileItem): string {
  const ext = (record.file_type || '').toLowerCase().trim();
  if (ext) return ext.replace(/^\./, '');
  const name = record.orig_filename || '';
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

const ContractFilesPanel: React.FC<ContractFilesPanelProps> = ({
  mainContractId,
  subContractId,
  fileModule,
  recordId,
  hostScope,
  canEdit,
  refreshToken,
  onChanged,
}) => {
  const { message } = App.useApp();
  const [meta, setMeta] = useState<FilesMeta | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<FileItem | null>(null);
  const [editTag, setEditTag] = useState<string | undefined>(undefined);
  const [editSaving, setEditSaving] = useState(false);

  const [preview, setPreview] = useState<{
    kind: 'pdf' | 'image';
    url: string;
    name: string;
  } | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const closePreview = useCallback(() => {
    setPreview(null);
    revokePreviewUrl();
  }, [revokePreviewUrl]);

  useEffect(() => () => revokePreviewUrl(), [revokePreviewUrl]);

  // 加载资料类型/文件模块字典
  useEffect(() => {
    let cancelled = false;
    queryFilesMeta()
      .then((res) => {
        if (!cancelled) setMeta(res.data ?? null);
      })
      .catch(() => {
        if (!cancelled) setMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadList = useCallback(async () => {
    if (!mainContractId) {
      setFiles([]);
      return;
    }
    setLoadingList(true);
    try {
      const res = await queryFiles({
        main_contract_id: mainContractId,
        sub_contract_id:
          subContractId === undefined || subContractId === null
            ? undefined
            : subContractId,
        file_module: fileModule || undefined,
        record_id:
          recordId === undefined || recordId === null ? undefined : recordId,
      });
      setFiles(res.data ?? []);
    } catch {
      setFiles([]);
    } finally {
      setLoadingList(false);
    }
  }, [mainContractId, subContractId, fileModule, recordId]);

  useEffect(() => {
    loadList();
  }, [loadList, refreshToken]);

  const scopedTags = useMemo(() => {
    const tags = meta?.tags ?? [];
    return tags.filter(
      (tag) =>
        hostScope === 'BOTH' ||
        tag.host_scope === 'BOTH' ||
        tag.host_scope === hostScope,
    );
  }, [meta, hostScope]);

  const tagOptions = useMemo(
    () =>
      scopedTags.map((tag) => ({ value: tag.tag_key, label: tag.tag_name })),
    [scopedTags],
  );

  const editable = canEdit && Boolean(meta?.permissions?.can_edit);

  const handleDownload = async (record: FileItem) => {
    try {
      await downloadFile(record.id, record.orig_filename);
    } catch (error) {
      message.error(error instanceof Error ? error.message : '下载失败');
    }
  };

  const handlePreview = async (record: FileItem) => {
    const ext = extOf(record);
    const isImage = IMAGE_EXTENSIONS.has(ext);
    const isPdf = ext === 'pdf';
    if (!isImage && !isPdf) {
      message.warning('仅支持图片和 PDF 在线预览，请下载后查看');
      return;
    }
    try {
      const blob = await fetchPreviewBlob(record.id);
      revokePreviewUrl();
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreview({
        kind: isPdf ? 'pdf' : 'image',
        url,
        name: record.orig_filename,
      });
    } catch (error) {
      message.error(error instanceof Error ? error.message : '预览失败');
    }
  };

  const openEdit = (record: FileItem) => {
    setEditing(record);
    setEditTag(record.file_tag ?? undefined);
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    setEditSaving(true);
    try {
      await updateFile(editing.id, {
        file_tag: editTag ?? null,
        version: editing.version,
      });
      message.success('已保存');
      setEditOpen(false);
      await loadList();
      onChanged?.();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async (record: FileItem) => {
    try {
      await deleteFile(record.id, record.version);
      message.success('已删除');
      await loadList();
      onChanged?.();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    }
  };

  const columns: TableProps<FileItem>['columns'] = [
    {
      title: '资料类型',
      dataIndex: 'file_tag',
      width: 140,
      render: (_, record) =>
        record.file_tag && record.tag_name ? (
          <Tag color="blue">{record.tag_name}</Tag>
        ) : (
          <Tag>普通附件</Tag>
        ),
    },
    {
      title: '文件名',
      dataIndex: 'orig_filename',
      render: (_, record) => (
        <Typography.Link
          ellipsis
          onClick={() => handlePreview(record)}
          title={record.orig_filename}
        >
          {record.orig_filename}
        </Typography.Link>
      ),
    },
    {
      title: '大小',
      dataIndex: 'size',
      width: 100,
      align: 'right',
      render: (_, record) => formatFileSize(record.size),
    },
    {
      title: '上传时间',
      dataIndex: 'created_at',
      width: 170,
      render: (_, record) => record.created_at ?? '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: editable ? 120 : 60,
      render: (_, record) => (
        <Space size={0}>
          <Tooltip title="下载">
            <Button
              type="link"
              size="small"
              icon={<DownloadOutlined />}
              aria-label="下载"
              onClick={() => handleDownload(record)}
            />
          </Tooltip>
          {editable ? (
            <>
              <Tooltip title="编辑">
                <Button
                  type="link"
                  size="small"
                  icon={<EditOutlined />}
                  aria-label="编辑"
                  onClick={() => openEdit(record)}
                />
              </Tooltip>
              <Popconfirm
                title="确定删除该文件吗？"
                description="将同时删除数据库记录与物理文件"
                okText="删除"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                onConfirm={() => handleDelete(record)}
              >
                <Tooltip title="删除">
                  <Button
                    type="link"
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    aria-label="删除"
                  />
                </Tooltip>
              </Popconfirm>
            </>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Flex vertical gap="small">
      <Table<FileItem>
        rowKey="id"
        size="small"
        loading={loadingList}
        dataSource={files}
        columns={columns}
        pagination={
          files.length > 10 ? { pageSize: 10, showSizeChanger: false } : false
        }
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="暂无文件"
            />
          ),
        }}
      />

      <FilePreviewModal preview={preview} onClose={closePreview} />

      <Modal
        title="编辑资料信息"
        open={editOpen}
        okText="保存"
        cancelText="取消"
        confirmLoading={editSaving}
        onOk={handleSaveEdit}
        onCancel={() => setEditOpen(false)}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Flex vertical gap="small">
          <Typography.Text type="secondary">文件名</Typography.Text>
          <Typography.Text>{editing?.orig_filename ?? '-'}</Typography.Text>
          <Typography.Text type="secondary">资料类型</Typography.Text>
          <Select
            allowClear
            placeholder="选择资料类型"
            value={editTag}
            onChange={(value) => setEditTag(value)}
            options={tagOptions}
          />
        </Flex>
      </Modal>
    </Flex>
  );
};

export default ContractFilesPanel;
