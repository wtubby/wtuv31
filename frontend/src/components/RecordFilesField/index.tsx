import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  InboxOutlined,
  PaperClipOutlined,
  ScanOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { FormInstance, TableProps, UploadProps } from 'antd';
import {
  Alert,
  App,
  Button,
  Empty,
  Flex,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
  theme,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import type { ForwardedRef } from 'react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { queryOcrStatus, recognizeInvoiceOcr } from '@/api/ocr';
import type { RecordBiz, RecordFileItem } from '@/api/recordFiles';
import {
  deleteRecordFile,
  downloadRecordFile,
  fetchRecordFilePreview,
  queryRecordFiles,
  queryRecordFilesMeta,
  updateRecordFile,
  uploadRecordFile,
} from '@/api/recordFiles';
import { request } from '@/api/request';
import FilePreviewModal from '@/components/FilePreviewModal';

const { Dragger } = Upload;

const PREVIEW_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'bmp']);
const PREVIEW_PDF_EXTENSIONS = new Set(['pdf']);
const OCR_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'bmp', 'pdf', 'ofd']);

/** OCR 双方字段中文名：识别覆盖已有值（合同带出 / 手工填写）不一致时提示 */
const OCR_PARTY_LABELS: Record<string, string> = {
  buyer_name: '购买方名称',
  seller_name: '销售方名称',
};

function toText(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function extOfName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function formatFileSize(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '-';
  if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  return `${(size / 1024).toFixed(1)} KB`;
}

interface PendingFileItem {
  uid: string;
  file: File;
}

interface DisplayRow {
  key: string;
  name: string;
  size: number;
  created_at?: string | null;
}

interface PendingDisplayRow extends DisplayRow {
  kind: 'pending';
  pending: PendingFileItem;
}

interface SavedDisplayRow extends DisplayRow {
  kind: 'saved';
  saved: RecordFileItem;
}

type DisplayRowItem = PendingDisplayRow | SavedDisplayRow;

export interface RecordFilesFieldApi {
  /** 保存业务记录后，把新建态暂存的附件补传绑定到记录 */
  uploadPending: (recordId: number) => Promise<{
    uploaded: number;
    failed: number;
  }>;
  getPendingCount: () => number;
}

export interface RecordFilesFieldProps {
  biz: RecordBiz;
  recordId?: number | null;
  /** 发票 OCR 回填需要表单实例 */
  form?: FormInstance;
  enableOcr?: boolean;
  /** 表单场景下暂存文件，保存记录后再统一补传 */
  deferUpload?: boolean;
  /** 只读模式：保留下载与预览，隐藏全部写操作 */
  readOnly?: boolean;
  /** 附件上传使用拖拽区域（默认按钮式，按模块逐步启用） */
  dragUpload?: boolean;
  /** 附件展示形态：table 表格（默认）/ cards 紧凑卡片（详情页少量附件场景） */
  layout?: 'table' | 'cards';
  /** OCR 回填成功后回调，参数为实际写入的字段名（供表单联动区分 OCR 来源） */
  onOcrApplied?: (fields: string[]) => void;
}

/**
 * 业务单据通用附件区：
 * - 新建态（recordId 为空）：文件暂存于本地，保存记录后由 CrudPage 调用 uploadPending 补传
 * - 编辑态：上传立即入库，可预览/下载/编辑资料类型/删除
 * - enableOcr 仅发票使用，额外提供「上传发票识别」按钮
 */
const RecordFilesField = forwardRef<RecordFilesFieldApi, RecordFilesFieldProps>(
  (
    {
      biz,
      recordId,
      form,
      enableOcr = false,
      deferUpload = false,
      readOnly = false,
      dragUpload = false,
      layout = 'table',
      onOcrApplied,
    }: RecordFilesFieldProps,
    ref: ForwardedRef<RecordFilesFieldApi>,
  ) => {
    const { message, notification } = App.useApp();
    const { token } = theme.useToken();
    const [meta, setMeta] = useState<{
      maxSizeMb: number;
      allowedExt: string[];
    } | null>(null);
    const [tagOptions, setTagOptions] = useState<
      { value: string; label: string }[]
    >([]);
    const [files, setFiles] = useState<RecordFileItem[]>([]);
    const [loadError, setLoadError] = useState(false);
    const [pending, setPending] = useState<PendingFileItem[]>([]);
    const pendingRef = useRef<PendingFileItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [uploading, setUploading] = useState(false);
    const uploadCountRef = useRef(0);
    const [ocrEnabled, setOcrEnabled] = useState(false);
    const [ocrRunning, setOcrRunning] = useState(false);

    const [preview, setPreview] = useState<{
      kind: 'pdf' | 'image';
      url: string;
      name: string;
    } | null>(null);
    const previewUrlRef = useRef<string | null>(null);

    const [editOpen, setEditOpen] = useState(false);
    const [editing, setEditing] = useState<RecordFileItem | null>(null);
    const [editTag, setEditTag] = useState<string | undefined>(undefined);
    const [editSaving, setEditSaving] = useState(false);

    useEffect(() => {
      pendingRef.current = pending;
    }, [pending]);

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

    // 上传设置 / 资料类型字典 / OCR 开关
    useEffect(() => {
      let cancelled = false;
      queryRecordFilesMeta()
        .then((res) => {
          if (cancelled) return;
          setMeta({
            maxSizeMb: res.data?.upload?.max_size_mb ?? 0,
            allowedExt: res.data?.upload?.allowed_ext ?? [],
          });
        })
        .catch(() => {
          if (!cancelled) setMeta(null);
        });
      request<{
        success: boolean;
        data: { value: string; label: string }[];
      }>('/api/options/file-tags', { method: 'GET' })
        .then((res) => {
          if (!cancelled) setTagOptions(res.data ?? []);
        })
        .catch(() => {
          if (!cancelled) setTagOptions([]);
        });
      if (enableOcr) {
        queryOcrStatus()
          .then((res) => {
            if (!cancelled) setOcrEnabled(Boolean(res.data?.enabled));
          })
          .catch(() => {
            if (!cancelled) setOcrEnabled(false);
          });
      }
      return () => {
        cancelled = true;
      };
    }, [enableOcr]);

    const loadList = useCallback(async () => {
      if (!recordId) {
        setFiles([]);
        setLoadError(false);
        return;
      }
      setLoading(true);
      setLoadError(false);
      try {
        const res = await queryRecordFiles(biz, recordId);
        setFiles(res.data ?? []);
      } catch {
        // 加载失败不能伪装成「暂无附件」，需明确提示并支持重试
        setFiles([]);
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    }, [biz, recordId]);

    useEffect(() => {
      void loadList();
    }, [loadList]);

    // 切换记录/业务类型时清空暂存文件
    useEffect(() => {
      setPending([]);
    }, [biz, recordId]);

    const acceptExtensions = useMemo(
      () => (meta?.allowedExt ?? []).map((ext) => `.${ext}`).join(','),
      [meta],
    );

    const validateFile = useCallback(
      (file: File) => {
        const ext = extOfName(file.name);
        if (
          meta &&
          meta.allowedExt.length > 0 &&
          !meta.allowedExt.includes(ext)
        ) {
          message.warning(`不支持的文件类型：${ext ? `.${ext}` : '无后缀'}`);
          return false;
        }
        if (
          meta &&
          meta.maxSizeMb > 0 &&
          file.size > meta.maxSizeMb * 1024 * 1024
        ) {
          message.warning(`单个文件大小不能超过 ${meta.maxSizeMb} MB`);
          return false;
        }
        return true;
      },
      [meta, message],
    );

    const addPending = useCallback((file: File) => {
      const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      setPending((prev) => [...prev, { uid, file }]);
    }, []);

    const handleUpload: UploadProps['customRequest'] = async (options) => {
      const file = options.file as File;
      if (!validateFile(file)) {
        options.onError?.(new Error('文件校验未通过'));
        return;
      }
      if (!recordId || deferUpload) {
        addPending(file);
        options.onSuccess?.({});
        message.success(`「${file.name}」已添加，保存后上传`);
        return;
      }
      uploadCountRef.current += 1;
      setUploading(true);
      try {
        await uploadRecordFile(biz, recordId, file);
        options.onSuccess?.({});
        message.success(`「${file.name}」上传成功`);
        await loadList();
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

    const handleOcrUpload: UploadProps['customRequest'] = async (options) => {
      const file = options.file as File;
      const ext = extOfName(file.name);
      if (!OCR_EXTENSIONS.has(ext)) {
        message.warning('仅支持 jpg/jpeg/png/bmp 图片、PDF 或 OFD 发票文件');
        options.onError?.(new Error('文件类型不支持'));
        return;
      }
      if (biz !== 'in' && biz !== 'out') {
        options.onError?.(new Error('仅发票支持识别'));
        return;
      }
      setOcrRunning(true);
      try {
        // 附件保存与识别解耦：不支持保存的格式（如 bmp/ofd 未加入上传白名单）仍可识别
        const extAllowed =
          !meta ||
          meta.allowedExt.length === 0 ||
          meta.allowedExt.includes(ext);
        if (extAllowed) {
          try {
            if (recordId && !deferUpload) {
              await uploadRecordFile(biz, recordId, file);
              await loadList();
            } else {
              addPending(file);
            }
          } catch (error) {
            message.warning(
              `附件保存失败：${error instanceof Error ? error.message : '未知错误'}，继续识别发票`,
            );
          }
        } else {
          message.warning('该格式暂不支持保存为附件，仅执行发票识别');
        }
        const data = await recognizeInvoiceOcr(file, biz);
        const values: Record<string, unknown> = {};
        if (data.inv_no) values.inv_no = data.inv_no;
        if (data.inv_date) values.inv_date = dayjs(data.inv_date);
        if (data.inv_amt !== null && data.inv_amt !== undefined) {
          values.inv_amt = data.inv_amt;
        }
        if (data.tax_rate !== null && data.tax_rate !== undefined) {
          values.tax_rate = data.tax_rate;
        }
        if (data.buyer_name) values.buyer_name = data.buyer_name;
        if (data.seller_name) values.seller_name = data.seller_name;
        if (data.remarks) values.remarks = data.remarks;
        // 先选合同 / 已有填写内容时，识别会覆盖原值；双方不一致时逐项提示（仍以识别结果为准）
        const current = (form?.getFieldsValue() ?? {}) as Record<
          string,
          unknown
        >;
        const conflicts: string[] = [];
        for (const [name, label] of Object.entries(OCR_PARTY_LABELS)) {
          if (!Object.hasOwn(values, name)) continue;
          const prevText = toText(current[name]);
          const nextText = toText(values[name]);
          if (!prevText || !nextText || prevText === nextText) continue;
          conflicts.push(`${label}：原「${prevText}」→ 识别「${nextText}」`);
        }
        form?.setFieldsValue(values);
        onOcrApplied?.(Object.keys(values));
        options.onSuccess?.({});
        if (conflicts.length) {
          notification.warning({
            title: '识别结果与已填写内容不一致，已按识别结果更新',
            description: (
              <div>
                {conflicts.map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </div>
            ),
          });
        } else if (Object.keys(values).length > 0) {
          message.success(
            `识别完成，已自动填写 ${Object.keys(values).length} 项发票信息，请核对后保存`,
          );
        } else {
          message.info('识别完成，但未发现可回填的发票信息');
        }
      } catch (error) {
        const err = error instanceof Error ? error : new Error('发票识别失败');
        options.onError?.(err);
        message.error(err.message);
      } finally {
        setOcrRunning(false);
      }
    };

    const openPreviewBlob = (blob: Blob, name: string, ext: string) => {
      revokePreviewUrl();
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreview({
        kind: PREVIEW_PDF_EXTENSIONS.has(ext) ? 'pdf' : 'image',
        url,
        name,
      });
    };

    const handlePreview = async (row: DisplayRowItem) => {
      const ext = extOfName(row.name);
      const supported =
        PREVIEW_IMAGE_EXTENSIONS.has(ext) || PREVIEW_PDF_EXTENSIONS.has(ext);
      if (!supported) {
        message.warning('仅支持图片和 PDF 在线预览，请下载后查看');
        return;
      }
      if (row.kind === 'pending') {
        openPreviewBlob(row.pending.file, row.name, ext);
        return;
      }
      try {
        const blob = await fetchRecordFilePreview(row.saved.id);
        openPreviewBlob(blob, row.name, ext);
      } catch (error) {
        message.error(error instanceof Error ? error.message : '预览失败');
      }
    };

    const handleDownload = async (record: RecordFileItem) => {
      try {
        await downloadRecordFile(record.id, record.orig_filename);
      } catch (error) {
        message.error(error instanceof Error ? error.message : '下载失败');
      }
    };

    const removePending = (uid: string) => {
      setPending((prev) => prev.filter((item) => item.uid !== uid));
    };

    const openEdit = (record: RecordFileItem) => {
      setEditing(record);
      setEditTag(record.file_tag ?? undefined);
      setEditOpen(true);
    };

    const handleSaveEdit = async () => {
      if (!editing) return;
      setEditSaving(true);
      try {
        await updateRecordFile(editing.id, {
          file_tag: editTag ?? null,
          version: editing.version,
        });
        message.success('已保存');
        setEditOpen(false);
        await loadList();
      } catch {
        // 错误提示由 request errorHandler 统一处理
      } finally {
        setEditSaving(false);
      }
    };

    const handleDelete = async (record: RecordFileItem) => {
      try {
        await deleteRecordFile(record.id, record.version);
        message.success('已删除');
        await loadList();
      } catch {
        // 错误提示由 request errorHandler 统一处理
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        getPendingCount: () => pendingRef.current.length,
        uploadPending: async (targetRecordId: number) => {
          const items = [...pendingRef.current];
          let uploaded = 0;
          let failed = 0;
          for (const item of items) {
            try {
              await uploadRecordFile(biz, targetRecordId, item.file);
              uploaded += 1;
              setPending((prev) =>
                prev.filter((current) => current.uid !== item.uid),
              );
            } catch {
              failed += 1;
            }
          }
          return { uploaded, failed };
        },
      }),
      [biz],
    );

    const displayRows = useMemo<DisplayRowItem[]>(
      () => [
        ...pending.map((item) => ({
          key: `pending-${item.uid}`,
          kind: 'pending' as const,
          name: item.file.name,
          size: item.file.size,
          pending: item,
        })),
        ...files.map((file) => ({
          key: `saved-${file.id}`,
          kind: 'saved' as const,
          name: file.orig_filename,
          size: Number(file.size) || 0,
          created_at: file.created_at,
          saved: file,
        })),
      ],
      [pending, files],
    );

    const columns: TableProps<DisplayRowItem>['columns'] = [
      {
        title: '文件名',
        dataIndex: 'name',
        render: (_, row) => (
          <Space size={6} wrap>
            <Typography.Link
              ellipsis
              title={row.name}
              onClick={() => handlePreview(row)}
            >
              {row.name}
            </Typography.Link>
            {row.kind === 'pending' ? <Tag>待保存</Tag> : null}
          </Space>
        ),
      },
      {
        title: '大小',
        dataIndex: 'size',
        width: 96,
        align: 'right',
        render: (_, row) => formatFileSize(row.size),
      },
      {
        title: '上传时间',
        dataIndex: 'created_at',
        width: 170,
        render: (_, row) => row.created_at ?? '-',
      },
      {
        title: '操作',
        key: 'actions',
        width: 230,
        render: (_, row) => {
          if (row.kind === 'pending') {
            const { pending } = row;
            return (
              <Space size="small">
                <Button
                  type="link"
                  size="small"
                  onClick={() => handlePreview(row)}
                >
                  预览
                </Button>
                {!readOnly ? (
                  <Button
                    type="link"
                    size="small"
                    danger
                    onClick={() => removePending(pending.uid)}
                  >
                    移除
                  </Button>
                ) : null}
              </Space>
            );
          }
          const { saved } = row;
          return (
            <Space size="small">
              <Button
                type="link"
                size="small"
                onClick={() => handlePreview(row)}
              >
                预览
              </Button>
              <Button
                type="link"
                size="small"
                icon={<DownloadOutlined />}
                onClick={() => handleDownload(saved)}
              >
                下载
              </Button>
              {!readOnly ? (
                <>
                  <Button
                    type="link"
                    size="small"
                    onClick={() => openEdit(saved)}
                  >
                    编辑
                  </Button>
                  <Popconfirm
                    title="确定删除该附件吗？"
                    description="将同时删除数据库记录与物理文件"
                    okText="删除"
                    cancelText="取消"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => handleDelete(saved)}
                  >
                    <Button
                      type="link"
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                    >
                      删除
                    </Button>
                  </Popconfirm>
                </>
              ) : null}
            </Space>
          );
        },
      },
    ];

    const canOcr = enableOcr && ocrEnabled && (biz === 'in' || biz === 'out');

    const fileIconOf = (name: string) => {
      const ext = extOfName(name);
      if (ext === 'pdf') {
        return (
          <FilePdfOutlined style={{ color: token.colorError, fontSize: 16 }} />
        );
      }
      if (PREVIEW_IMAGE_EXTENSIONS.has(ext)) {
        return (
          <FileImageOutlined
            style={{ color: token.colorPrimary, fontSize: 16 }}
          />
        );
      }
      return (
        <PaperClipOutlined
          style={{ color: token.colorTextSecondary, fontSize: 16 }}
        />
      );
    };

    const cardsView = loading ? (
      <Flex justify="center" style={{ paddingBlock: 12 }}>
        <Spin />
      </Flex>
    ) : displayRows.length === 0 ? (
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无附件" />
    ) : (
      <Flex wrap gap="small">
        {displayRows.map((row) => {
          const createdAt = row.created_at
            ? dayjs(row.created_at).format('YYYY-MM-DD HH:mm')
            : '';
          const metaText = [formatFileSize(row.size), createdAt]
            .filter(Boolean)
            .join(' · ');
          return (
            <Flex
              key={row.key}
              vertical
              gap={6}
              style={{
                width: 280,
                maxWidth: '100%',
                padding: '8px 10px',
                border: `1px solid ${token.colorBorderSecondary}`,
                borderRadius: token.borderRadiusLG,
                background: token.colorFillQuaternary,
              }}
            >
              <Flex align="center" gap={6}>
                {fileIconOf(row.name)}
                <Typography.Link
                  ellipsis
                  title={row.name}
                  style={{ flex: 1, minWidth: 0 }}
                  onClick={() => handlePreview(row)}
                >
                  {row.name}
                </Typography.Link>
                {row.kind === 'pending' ? (
                  <Tag style={{ marginInlineEnd: 0 }}>待保存</Tag>
                ) : null}
              </Flex>
              <Flex align="center" justify="space-between" gap={4}>
                <Typography.Text
                  type="secondary"
                  ellipsis
                  style={{ fontSize: 12, flex: 1, minWidth: 0 }}
                >
                  {metaText}
                </Typography.Text>
                <Space size={0}>
                  {row.kind === 'pending' ? (
                    readOnly ? null : (
                      <Tooltip title="移除">
                        <Button
                          type="link"
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          aria-label="移除"
                          onClick={() => removePending(row.pending.uid)}
                        />
                      </Tooltip>
                    )
                  ) : (
                    <>
                      <Tooltip title="下载">
                        <Button
                          type="link"
                          size="small"
                          icon={<DownloadOutlined />}
                          aria-label="下载"
                          onClick={() => handleDownload(row.saved)}
                        />
                      </Tooltip>
                      {readOnly ? null : (
                        <>
                          <Tooltip title="编辑">
                            <Button
                              type="link"
                              size="small"
                              icon={<EditOutlined />}
                              aria-label="编辑"
                              onClick={() => openEdit(row.saved)}
                            />
                          </Tooltip>
                          <Popconfirm
                            title="确定删除该附件吗？"
                            description="将同时删除数据库记录与物理文件"
                            okText="删除"
                            cancelText="取消"
                            okButtonProps={{ danger: true }}
                            onConfirm={() => handleDelete(row.saved)}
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
                      )}
                    </>
                  )}
                </Space>
              </Flex>
            </Flex>
          );
        })}
      </Flex>
    );

    return (
      <Flex vertical gap="small">
        <Flex justify="space-between" align="center" wrap gap="small">
          <Typography.Text strong>附件资料</Typography.Text>
          {!readOnly && (canOcr || !dragUpload) ? (
            <Space size="small" wrap>
              {canOcr ? (
                <Upload
                  customRequest={handleOcrUpload}
                  showUploadList={false}
                  accept=".jpg,.jpeg,.png,.bmp,.pdf,.ofd"
                >
                  <Button
                    type="primary"
                    icon={<ScanOutlined />}
                    loading={ocrRunning}
                  >
                    上传发票识别（自动填表）
                  </Button>
                </Upload>
              ) : null}
              {dragUpload ? null : (
                <Upload
                  customRequest={handleUpload}
                  showUploadList={false}
                  multiple
                  accept={acceptExtensions || undefined}
                >
                  <Button icon={<UploadOutlined />} loading={uploading}>
                    上传附件
                  </Button>
                </Upload>
              )}
            </Space>
          ) : null}
        </Flex>
        {!readOnly && dragUpload ? (
          <Dragger
            customRequest={handleUpload}
            showUploadList={false}
            multiple
            accept={acceptExtensions || undefined}
            styles={{ root: { width: '100%' } }}
          >
            <p className="ant-upload-drag-icon" style={{ marginBottom: 4 }}>
              <InboxOutlined style={{ fontSize: 28 }} />
            </p>
            <p
              className="ant-upload-text"
              style={{ fontSize: 14, marginBottom: 2 }}
            >
              点击或将文件拖拽到此区域上传
            </p>
            <p className="ant-upload-hint" style={{ marginBottom: 0 }}>
              {uploading
                ? '正在上传，请稍候...'
                : deferUpload
                  ? '支持单个或批量上传，保存后自动上传'
                  : '支持单个或批量上传'}
            </p>
          </Dragger>
        ) : null}
        {loadError ? (
          <Alert
            type="error"
            showIcon
            title="附件列表加载失败，请重试"
            action={
              <Button size="small" onClick={() => void loadList()}>
                重试
              </Button>
            }
          />
        ) : layout === 'cards' ? (
          cardsView
        ) : (
          <Table<DisplayRowItem>
            rowKey="key"
            size="small"
            loading={loading}
            dataSource={displayRows}
            columns={columns}
            pagination={false}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="暂无附件"
                />
              ),
            }}
          />
        )}

        <FilePreviewModal preview={preview} onClose={closePreview} />

        <Modal
          title="编辑附件信息"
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
  },
);

RecordFilesField.displayName = 'RecordFilesField';

export default RecordFilesField;
