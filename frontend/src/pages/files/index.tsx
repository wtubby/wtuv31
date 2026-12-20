import {
  DeleteOutlined,
  DownloadOutlined,
  FileOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { TableProps } from 'antd';
import {
  Alert,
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
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileItem, FilesMeta } from '@/api/files';
import {
  deleteFile,
  downloadFile,
  fetchPreviewBlob,
  queryFiles,
  queryFilesMeta,
} from '@/api/files';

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

/** 文件管理：全局文件列表，按模块筛选/搜索文件名，支持预览、下载与删除 */
const FilePage: React.FC = () => {
  const { message } = App.useApp();
  const [meta, setMeta] = useState<FilesMeta | null>(null);
  const [fileModule, setFileModule] = useState<string | undefined>(undefined);
  const [keyword, setKeyword] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [page, setPage] = useState({ current: 1, pageSize: 10 });
  const [files, setFiles] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const [preview, setPreview] = useState<{
    kind: 'pdf' | 'image';
    url: string;
    name: string;
  } | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const keywordTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    queryFilesMeta()
      .then((res) => setMeta(res.data ?? null))
      .catch(() => setMeta(null));
  }, []);

  useEffect(
    () => () => {
      if (keywordTimer.current) clearTimeout(keywordTimer.current);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    },
    [],
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await queryFiles({
        file_module: fileModule || undefined,
        search: searchKeyword || undefined,
        current: page.current,
        pageSize: page.pageSize,
      });
      setFiles(res.data ?? []);
      setTotal(res.total ?? 0);
    } catch {
      // 保留上一次成功加载的数据，避免请求失败被误认为无数据
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [fileModule, searchKeyword, page]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const moduleOptions = useMemo(
    () =>
      (meta?.modules ?? []).map((item) => ({
        value: item.file_module,
        label: item.description || item.file_module,
      })),
    [meta],
  );

  const moduleNameMap = useMemo(
    () =>
      new Map(
        (meta?.modules ?? []).map((item) => [
          item.file_module,
          item.description || item.file_module,
        ]),
      ),
    [meta],
  );

  const canEdit = Boolean(meta?.permissions?.can_edit);

  const handleModuleChange = (value: string | undefined) => {
    setFileModule(value || undefined);
    setPage((prev) => ({ ...prev, current: 1 }));
  };

  const handleKeywordChange = (value: string) => {
    setKeyword(value);
    if (keywordTimer.current) clearTimeout(keywordTimer.current);
    keywordTimer.current = setTimeout(() => {
      setSearchKeyword(value.trim());
      setPage((prev) => ({ ...prev, current: 1 }));
    }, 300);
  };

  const revokePreviewUrl = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  const closePreview = () => {
    setPreview(null);
    revokePreviewUrl();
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

  const handleDownload = async (record: FileItem) => {
    try {
      await downloadFile(record.id, record.orig_filename);
    } catch (error) {
      message.error(error instanceof Error ? error.message : '下载失败');
    }
  };

  const handleDelete = async (record: FileItem) => {
    try {
      await deleteFile(record.id, record.version);
      message.success('已删除');
      if (files.length === 1 && page.current > 1) {
        setPage((prev) => ({ ...prev, current: prev.current - 1 }));
      } else {
        void loadList();
      }
    } catch {
      // 错误提示由 request errorHandler 统一处理
    }
  };

  const hasActiveFilter = Boolean(fileModule || keyword.trim());

  const columns: TableProps<FileItem>['columns'] = [
    {
      title: '文件',
      dataIndex: 'orig_filename',
      render: (_, record) => (
        <Flex align="flex-start" gap={6} style={{ minWidth: 0 }}>
          <FileOutlined style={{ marginTop: 4 }} />
          <Typography.Paragraph
            ellipsis={{ rows: 2, tooltip: record.orig_filename }}
            style={{
              flex: 1,
              minWidth: 0,
              marginBottom: 0,
              fontSize: 'inherit',
              lineHeight: 'inherit',
            }}
          >
            <Typography.Link
              onClick={() => handlePreview(record)}
              title={record.orig_filename}
            >
              {record.orig_filename || '-'}
            </Typography.Link>
          </Typography.Paragraph>
        </Flex>
      ),
    },
    {
      title: '模块',
      dataIndex: 'file_module',
      width: 110,
      render: (_, record) =>
        record.file_module_label ||
        moduleNameMap.get(record.file_module) ||
        record.file_module ||
        '-',
    },
    {
      title: '关联合同',
      dataIndex: 'main_contract_name',
      width: 300,
      render: (_, record) => {
        const name =
          record.sub_contract_name || record.main_contract_name || '-';
        return <span title={name}>{name}</span>;
      },
    },
    {
      title: '大小',
      dataIndex: 'size',
      width: 90,
      align: 'right',
      render: (_, record) => formatFileSize(record.size),
    },
    {
      title: '上传人',
      dataIndex: 'creator_name',
      width: 100,
      render: (_, record) => record.creator_name || '-',
    },
    {
      title: '上传日期',
      dataIndex: 'created_at',
      width: 110,
      render: (_, record) =>
        record.created_at ? dayjs(record.created_at).format('YYYY-MM-DD') : '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: canEdit ? 110 : 70,
      render: (_, record) => (
        <Space size={0}>
          <Button
            type="link"
            size="small"
            icon={<DownloadOutlined />}
            onClick={() => handleDownload(record)}
          />
          {canEdit ? (
            <Popconfirm
              title="确定删除该文件吗？"
              description="将同时删除数据库记录与物理文件"
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true }}
              onConfirm={() => handleDelete(record)}
            >
              <Button
                type="link"
                size="small"
                danger
                icon={<DeleteOutlined />}
              />
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Flex vertical gap="middle">
      <Typography.Title level={4} style={{ margin: 0 }}>
        文件管理
      </Typography.Title>
      <Flex gap={12} wrap="wrap" align="center">
        <Select
          allowClear
          placeholder="全部模块"
          value={fileModule}
          onChange={(value) => handleModuleChange(value)}
          options={moduleOptions}
          showSearch={{ optionFilterProp: 'label' }}
          style={{ width: 180 }}
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="搜索文件名 / 关联合同"
          value={keyword}
          onChange={(event) => handleKeywordChange(event.target.value)}
          style={{ width: 260 }}
        />
      </Flex>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title={
            files.length > 0
              ? '文件列表加载失败，当前展示上次成功加载的数据'
              : '文件列表加载失败，请重试'
          }
          action={
            <Button
              size="small"
              loading={loading}
              onClick={() => void loadList()}
            >
              重试
            </Button>
          }
        />
      ) : null}
      <Table<FileItem>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={files}
        columns={columns}
        scroll={{ x: 1100 }}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                hasActiveFilter
                  ? '没有符合条件的文件，试试调整筛选条件'
                  : '还没有文件，请在各业务单据中上传附件后在此查看'
              }
            />
          ),
        }}
        pagination={{
          current: page.current,
          pageSize: page.pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: ['10', '20', '50', '100'],
          showTotal: (count) => `共 ${count} 个`,
          onChange: (current, pageSize) => setPage({ current, pageSize }),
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
    </Flex>
  );
};

export default FilePage;
