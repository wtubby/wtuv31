import path from 'node:path';

/** 解析物理文件绝对路径，禁止越出上传根目录（根目录本身也不视为合法文件路径） */
export function resolvePhysicalPath(uploadRoot, relativePath) {
  if (!relativePath) return null;
  const root = path.resolve(uploadRoot);
  const abs = path.resolve(root, String(relativePath));
  if (!abs.startsWith(root + path.sep)) return null;
  return abs;
}
