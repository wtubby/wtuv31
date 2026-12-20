import path from 'node:path';
import { query } from '../db.mjs';

export const DEFAULT_UPLOAD_ROOT = 'uploads';
export const DEFAULT_MAX_SIZE_MB = 100;
export const DEFAULT_ALLOWED_EXTENSIONS = [
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'xls',
  'xlsx',
  'doc',
  'docx',
  'zip',
];

/**
 * 读取上传相关系统设置（sys_settings）：
 * - upload_root：物理存储根目录（相对项目根目录或绝对路径）
 * - upload_max_size_mb：单文件大小上限（MB）
 * - upload_allowed_ext：允许上传的后缀白名单（逗号/空格分隔）
 */
export async function loadUploadSettings() {
  const map = new Map();
  try {
    const rows = await query(
      `SELECT setting_key, setting_value FROM sys_settings
       WHERE setting_key IN ('upload_root', 'upload_max_size_mb', 'upload_allowed_ext')`,
    );
    for (const row of rows) {
      map.set(row.setting_key, row.setting_value);
    }
  } catch (error) {
    console.warn('[files] 读取上传设置失败，使用默认值:', error.message);
  }

  const rawRoot =
    String(
      map.get('upload_root') ?? process.env.UPLOAD_ROOT ?? DEFAULT_UPLOAD_ROOT,
    ).trim() || DEFAULT_UPLOAD_ROOT;
  const uploadRoot = path.resolve(process.cwd(), rawRoot);

  const maxSizeMbNum = Number(map.get('upload_max_size_mb'));
  const maxSizeMb =
    Number.isFinite(maxSizeMbNum) && maxSizeMbNum > 0
      ? maxSizeMbNum
      : DEFAULT_MAX_SIZE_MB;

  let allowedExt = DEFAULT_ALLOWED_EXTENSIONS;
  const rawExt = map.get('upload_allowed_ext');
  if (typeof rawExt === 'string' && rawExt.trim()) {
    const parsed = rawExt
      .split(/[,\s;]+/)
      .map((item) => item.trim().replace(/^\./, '').toLowerCase())
      .filter((item) => /^[a-z0-9]+$/.test(item));
    if (parsed.length > 0) {
      allowedExt = Array.from(new Set(parsed));
    }
  }

  return {
    uploadRoot,
    maxSizeMb,
    maxSizeBytes: Math.round(maxSizeMb * 1024 * 1024),
    allowedExt,
    allowedExtSet: new Set(allowedExt),
  };
}
