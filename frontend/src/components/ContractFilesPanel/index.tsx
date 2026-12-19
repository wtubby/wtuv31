import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import type { TableProps, UploadProps } from 'antd';
import {
  App,
  Button,
  Empty,
  Flex,
  Image,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  Upload,
} from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileItem, FilesMeta, HostScope } from '@/api/files';
import {
  deleteFile,
  downloadArchive,
  downloadFile,
  fetchPreviewBlob,
  queryFiles,
  queryFilesMeta,
  updateFile,
  uploadFileRequest,
} from '@/api/files';

export interface ContractFilesPanelProps {
  mainContractId: number;
  subContractId?: number | null;
  fileModule: string;
  recordId?: number | null;
  hostScope: HostScope;
  canEdit: boolean;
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
  onChanged,
}) => {
  const { message } = App.useApp();
  const [meta, setMeta] = useState<FilesMeta | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [filterTag, setFilterTag] = useState<string | undefined>(undefined);
  const [uploadTag, setUploadTag] = useState<string | undefined>(undefined);
  const [uploadRemarks, setUploadRemarks] = useState('');
  const [uploading, setUploading] = useState(false);
  const uploadCountRef = useRef(0);

  const [archiving, setArchiving] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<FileItem | null>(null);
  const [editTag, setEditTag] = useState<string | undefined>(undefined);
  const [editRemarks, setEditRemarks] = useState('');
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

  // 筛选条件或归属合同变化时重置资料类型筛选
  useEffect(() => {
    setFilterTag(undefined);
  }, [mainContractId, subContractId, fileModule, recordId]);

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
        file_tag: filterTag || undefined,
      });
      setFiles(res.data ?? []);
    } catch {
      setFiles([]);
    } finally {
      setLoadingList(false);
    }
  }, [mainContractId, subContractId, fileModule, recordId, filterTag]);

  useEffect(() => {
    loadList();
  }, [loadList]);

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

  const acceptExtensions = useMemo(
    () => (meta?.upload?.allowed_ext ?? []).map((ext) => `.${ext}`).join(','),
    [meta],
  );

  const customRequest: UploadProps['customRequest'] = async (options) => {
    const file = options.file as File;
    const formData = new FormData();
    formData.append('file', file, file.name);
    formData.append('main_contract_id', String(mainContractId));
    if (subContractId !== undefined && subContractId !== null) {
      formData.append('sub_contract_id', String(subContractId));
    }
    formData.append('file_module', fileModule);
    if (recordId !== undefined && recordId !== null) {
      formData.append('record_id', String(recordId));
    }
    if (uploadTag) {
      formData.append('file_tag', uploadTag);
    }
    if (uploadRemarks.trim()) {
      formData.append('remarks', uploadRemarks.trim());
    }

    uploadCountRef.current += 1;
    setUploading(true);
    try {
      const res = await uploadFileRequest(formData);
      options.onSuccess?.(res as unknown as Record<string, unknown>);
      message.success(`「${file.name}」上传成功`);
      await loadList();
      onChanged?.();
    } catch (error) {
      const err = error instanceof Error ? error : new Error('上传失败');
      options.onError?.(err);
      message.error(err.message);
    } finally {
      uploadCountRef.current = Math.max(uploadCountRef.current - 1, 0);
      if (uploadCountRef.current === 0) {
        setUploading(false);
      }
    }
  };

  const handleArchive = async () => {
    setArchiving(true);
    try {
      await downloadArchive(mainContractId, subContractId ?? undefined);
      message.success('打包下载已开始');
    } catch (error) {
      message.error(error instanceof Error ? error.message : '打包下载失败');
    } finally {
      setArchiving(false);
    }
  };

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
    setEditRemarks(record.remarks ?? '');
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    setEditSaving(true);
    try {
      await updateFile(editing.id, {
        file_tag: editTag ?? null,
        remarks: editRemarks.trim() ? editRemarks.trim() : null,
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
      title: '文件名与说明',
      dataIndex: 'orig_filename',
      render: (_, record) => (
        <Flex vertical gap={2}>
          <Typography.Link
            ellipsis
            onClick={() => handlePreview(record)}
            title={record.orig_filename}
          >
            {record.orig_filename}
          </Typography.Link>
          {record.remarks ? (
            <Typography.Text type="secondary" ellipsis>
              {record.remarks}
            </Typography.Text>
          ) : null}
        </Flex>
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
      width: editable ? 230 : 130,
      render: (_, record) => (
        <Space size="small">
          <Button
            type="link"
            size="small"
            onClick={() => handlePreview(record)}
          >
            预览
          </Button>
          <Button
            type="link"
            size="small"
            onClick={() => handleDownload(record)}
          >
            下载
          </Button>
          {editable ? (
            <>
              <Button type="link" size="small" onClick={() => openEdit(record)}>
                编辑
              </Button>
              <Popconfirm
                title="确定删除该文件吗？"
                description="将同时删除数据库记录与物理文件"
                okText="删除"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                onConfirm={() => handleDelete(record)}
              >
                <Button type="link" size="small" danger>
                  删除
                </Button>
              </Popconfirm>
            </>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Flex vertical gap="small">
      <Flex justify="space-between" align="center" gap="small" wrap="wrap">
        <Space size="small">
          <Select
            allowClear
            placeholder="按资料类型筛选"
            value={filterTag}
            onChange={(value) => setFilterTag(value)}
            options={tagOptions}
            style={{ width: 180 }}
          />
        </Space>
        <Space size="small" wrap>
          {editable ? (
            <>
              <Select
                allowClear
                placeholder="选择资料类型"
                value={uploadTag}
                onChange={(value) => setUploadTag(value)}
                options={tagOptions}
                style={{ width: 150 }}
              />
              <Input
                placeholder="备注说明(可选)"
                value={uploadRemarks}
                onChange={(event) => setUploadRemarks(event.target.value)}
                maxLength={500}
                style={{ width: 180 }}
              />
              <Upload
                customRequest={customRequest}
                showUploadList={false}
                multiple
                accept={acceptExtensions || undefined}
              >
                <Button icon={<UploadOutlined />} loading={uploading}>
                  上传文件
                </Button>
              </Upload>
            </>
          ) : null}
          <Button
            icon={<DownloadOutlined />}
            loading={archiving}
            onClick={handleArchive}
          >
            一键打包下载 (.zip)
          </Button>
        </Space>
      </Flex>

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

      {preview?.kind === 'image' ? (
        <Image
          src={preview.url}
          alt={preview.name}
          style={{ display: 'none' }}
          preview={{
            open: true,
            onOpenChange: (open) => {
              if (!open) closePreview();
            },
          }}
        />
      ) : null}

      <Modal
        title={preview?.kind === 'pdf' ? preview.name : '文件预览'}
        open={preview?.kind === 'pdf'}
        width="80%"
        footer={null}
        onCancel={closePreview}
        destroyOnHidden
        mask={{ closable: false }}
      >
        {preview?.kind === 'pdf' ? (
          <iframe
            title={preview.name}
            src={preview.url}
            style={{ width: '100%', height: '70vh', border: 0 }}
          />
        ) : null}
      </Modal>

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
          <Typography.Text type="secondary">备注说明</Typography.Text>
          <Input.TextArea
            rows={3}
            maxLength={500}
            showCount
            placeholder="请输入备注说明"
            value={editRemarks}
            onChange={(event) => setEditRemarks(event.target.value)}
          />
        </Flex>
      </Modal>
    </Flex>
  );
};

export default ContractFilesPanel;
