/** 文件相关纯函数与常量：附件、文件管理面板、业务附件多处共用 */

export const IMAGE_PREVIEW_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);
export const PDF_PREVIEW_EXTENSIONS = new Set(['pdf']);

/** 从文件名取小写扩展名（不含点） */
export function extOfName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** 取文件的扩展名：优先 file_type，缺失时回退文件名解析 */
export function extOfFile(record: {
  file_type?: string | null;
  orig_filename?: string | null;
}): string {
  const fileType = (record.file_type || '').toLowerCase().trim();
  if (fileType) return fileType.replace(/^\./, '');
  return extOfName(record.orig_filename || '');
}

export function formatFileSize(size: number | string): string {
  const value = Number(size);
  if (!Number.isFinite(value) || value < 0) return '-';
  if (value >= 1024 * 1024) {
    return `${(value / 1024 / 1024).toFixed(1)} MB`;
  }
  return `${(value / 1024).toFixed(1)} KB`;
}
