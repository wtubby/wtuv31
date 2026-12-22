import { useCallback, useEffect, useRef, useState } from 'react';
import type { FilePreviewTarget } from './index';

/**
 * 文件在线预览状态管理：对象 URL 创建、切换与卸载自动回收。
 * 调用方只负责取 Blob（或本地暂存 File）后调用 openPreview。
 */
export function useFilePreview() {
  const [preview, setPreview] = useState<FilePreviewTarget | null>(null);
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

  const openPreview = useCallback(
    (blob: Blob, name: string, kind: 'pdf' | 'image') => {
      revokePreviewUrl();
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreview({ kind, url, name });
    },
    [revokePreviewUrl],
  );

  useEffect(() => () => revokePreviewUrl(), [revokePreviewUrl]);

  return { preview, openPreview, closePreview };
}
