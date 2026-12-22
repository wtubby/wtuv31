import { FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons';
import { Button, Flex, Image, Modal, Tooltip, Typography } from 'antd';
import { useEffect, useState } from 'react';

export interface FilePreviewTarget {
  kind: 'pdf' | 'image';
  url: string;
  name: string;
}

export interface FilePreviewModalProps {
  preview: FilePreviewTarget | null;
  onClose: () => void;
}

/**
 * 文件在线预览：
 * - 图片复用 antd Image 预览遮罩（本身已铺满浏览器视口）
 * - PDF 使用 Modal + iframe，标题栏提供浏览器视口内全屏切换（不请求系统级全屏）
 */
const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  preview,
  onClose,
}) => {
  const [fullscreen, setFullscreen] = useState(false);

  // 每次切换预览文件或关闭时退出全屏，避免下一个文件打开即处于全屏态
  useEffect(() => {
    setFullscreen(false);
  }, [preview?.url]);

  const isPdf = preview?.kind === 'pdf';

  return (
    <>
      {preview?.kind === 'image' ? (
        <Image
          src={preview.url}
          alt={preview.name}
          style={{ display: 'none' }}
          preview={{
            open: true,
            onOpenChange: (open) => {
              if (!open) onClose();
            },
          }}
        />
      ) : null}

      <Modal
        title={
          isPdf ? (
            <Flex align="center" gap="small" style={{ paddingInlineEnd: 32 }}>
              <Typography.Text
                ellipsis={{ tooltip: preview.name }}
                style={{ flex: 1, minWidth: 0 }}
              >
                {preview.name}
              </Typography.Text>
              <Tooltip title={fullscreen ? '退出全屏' : '全屏预览'}>
                <Button
                  type="text"
                  size="small"
                  icon={
                    fullscreen ? (
                      <FullscreenExitOutlined />
                    ) : (
                      <FullscreenOutlined />
                    )
                  }
                  aria-label={fullscreen ? '退出全屏' : '全屏预览'}
                  onClick={() => setFullscreen((prev) => !prev)}
                />
              </Tooltip>
            </Flex>
          ) : (
            '文件预览'
          )
        }
        open={isPdf}
        width={fullscreen ? '100vw' : '80%'}
        footer={null}
        onCancel={onClose}
        destroyOnHidden
        mask={{ closable: false }}
        style={
          fullscreen
            ? { top: 0, margin: 0, maxWidth: '100vw', paddingBottom: 0 }
            : undefined
        }
        styles={
          fullscreen
            ? {
                container: {
                  height: '100vh',
                  maxHeight: '100vh',
                  borderRadius: 0,
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                },
                body: { flex: 1, minHeight: 0, display: 'flex' },
              }
            : undefined
        }
      >
        {isPdf ? (
          <iframe
            title={preview.name}
            src={preview.url}
            style={{
              width: '100%',
              height: fullscreen ? '100%' : '70vh',
              flex: fullscreen ? 1 : undefined,
              border: 0,
            }}
          />
        ) : null}
      </Modal>
    </>
  );
};

export default FilePreviewModal;
