import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import type { UploadProps } from 'antd';
import { App, Button, Space, Upload } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  downloadArchive,
  queryFilesMeta,
  uploadFileRequest,
} from '@/api/files';

export interface ContractFilesActionsProps {
  mainContractId: number;
  subContractId?: number | null;
  /** 上传时写入的 file_module（与合同附件 Tab 一致） */
  fileModule: string;
  canEdit: boolean;
  /** 上传成功后回调（供外层刷新合同摘要计数与文件列表） */
  onChanged?: () => void;
}

/**
 * 合同附件操作按钮（渲染在详情 Tabs 标签栏右侧）：
 * - 上传文件（多选，扩展名限制取自 /api/files/meta）
 * - 一键打包下载 (.zip)
 */
const ContractFilesActions: React.FC<ContractFilesActionsProps> = ({
  mainContractId,
  subContractId,
  fileModule,
  canEdit,
  onChanged,
}) => {
  const { message } = App.useApp();
  const [allowedExt, setAllowedExt] = useState<string[]>([]);
  const [metaEditable, setMetaEditable] = useState(false);
  const [uploading, setUploading] = useState(false);
  const uploadCountRef = useRef(0);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    queryFilesMeta()
      .then((res) => {
        if (cancelled) return;
        setAllowedExt(res.data?.upload?.allowed_ext ?? []);
        setMetaEditable(Boolean(res.data?.permissions?.can_edit));
      })
      .catch(() => {
        if (!cancelled) {
          setAllowedExt([]);
          setMetaEditable(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const editable = canEdit && metaEditable;

  const acceptExtensions = useMemo(
    () => allowedExt.map((ext) => `.${ext}`).join(','),
    [allowedExt],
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

    uploadCountRef.current += 1;
    setUploading(true);
    try {
      const res = await uploadFileRequest(formData);
      options.onSuccess?.(res as unknown as Record<string, unknown>);
      message.success(`「${file.name}」上传成功`);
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

  return (
    <Space size="small">
      {editable ? (
        <Upload
          customRequest={customRequest}
          showUploadList={false}
          multiple
          accept={acceptExtensions || undefined}
        >
          <Button icon={<UploadOutlined />} loading={uploading}>
            上传
          </Button>
        </Upload>
      ) : null}
      <Button
        icon={<DownloadOutlined />}
        loading={archiving}
        onClick={handleArchive}
      >
        打包
      </Button>
    </Space>
  );
};

export default ContractFilesActions;
