import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { pool } from '../db.mjs';
import { loadUploadSettings } from './fileSettings.mjs';
import { bizError, fail, parseId } from './http.mjs';
import { writeOpLog } from './opLog.mjs';
import { resolvePhysicalPath } from './paths.mjs';

/**
 * 文件存储公共层：files（文件管理）与 recordFiles（业务单据附件）共用
 * 上传接收、落盘、落库写日志、资料类型修改、删除、文件流响应等逻辑。
 */

const CONTENT_TYPES = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
};

const hasOwn = (obj, key) => Object.hasOwn(obj, key);

export const FILE_SELECT = `SELECT f.id, f.org_id, f.file_module, f.file_tag, f.record_id,
  f.main_contract_id, f.sub_contract_id, f.orig_filename, f.size, f.file_type,
  f.file_path, f.version, f.creator_id, f.created_at, f.updated_at,
  ft.tag_name, ft.sort_no AS tag_sort_no, u.full_name AS creator_name,
  fm.description AS file_module_label,
  mc.contract_name AS main_contract_name, sc.contract_name AS sub_contract_name
  FROM files f
  LEFT JOIN file_tags ft ON ft.tag_key = f.file_tag
  LEFT JOIN users u ON u.id = f.creator_id
  LEFT JOIN file_modules fm ON fm.file_module = f.file_module
  LEFT JOIN main_contracts mc ON mc.id = f.main_contract_id
  LEFT JOIN sub_contracts sc ON sc.id = f.sub_contract_id`;

/** 数据库/浏览器上传文件名可能是 latin1 乱码，尽力还原为 UTF-8 中文 */
export function decodeOriginalName(rawName) {
  const raw = String(rawName ?? '');
  if (!raw) return 'unnamed';
  let name = raw;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: 需按码点区间判定 latin1 乱码字节，控制字符范围是刻意写法
  if (/[\u0080-\u00ff]/.test(raw) && !/[^\u0000-\u00ff]/.test(raw)) {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (!decoded.includes('\ufffd')) {
      name = decoded;
    }
  }
  name = name.replace(/\\/g, '/');
  name = path.basename(name).trim();
  return name.slice(0, 255) || 'unnamed';
}

export function extOf(filename) {
  return path.extname(filename).toLowerCase().slice(1);
}

export function contentTypeOf(ext) {
  return CONTENT_TYPES[ext] || 'application/octet-stream';
}

export function contentDisposition(type, filename) {
  const fallback = String(filename || 'download')
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(String(filename || 'download'));
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export async function unlinkQuiet(filePath, tag = 'files') {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.warn(`[${tag}] 删除物理文件失败:`, filePath, error.message);
    }
  }
}

export async function cleanupList(paths) {
  await Promise.all(
    Array.from(new Set(paths.filter(Boolean))).map((filePath) =>
      unlinkQuiet(filePath),
    ),
  );
}

/** 将 multer 临时文件移动到最终物理路径（同盘 rename，跨盘回退 copy+unlink） */
export async function moveFile(src, dest) {
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  try {
    await fs.promises.rename(src, dest);
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error;
    await fs.promises.copyFile(src, dest);
    await unlinkQuiet(src);
  }
}

export function mapFileRow(row) {
  return {
    ...row,
    size: Number(row.size),
    version: Number(row.version),
  };
}

/** 操作日志文件快照；recordFiles 额外记录 version */
export function fileSnapshot(row, { includeVersion = false } = {}) {
  return {
    id: row.id,
    org_id: row.org_id,
    file_module: row.file_module,
    file_tag: row.file_tag ?? null,
    record_id: row.record_id ?? null,
    main_contract_id: row.main_contract_id,
    sub_contract_id: row.sub_contract_id ?? null,
    orig_filename: row.orig_filename,
    size: Number(row.size),
    file_type: row.file_type,
    file_path: row.file_path,
    ...(includeVersion ? { version: row.version } : {}),
    creator_id: row.creator_id,
  };
}

export async function fetchFileById(executor, id) {
  const [rows] = await executor.query(`${FILE_SELECT} WHERE f.id = ? LIMIT 1`, [
    id,
  ]);
  return rows[0] ?? null;
}

/** 按系统设置构建并按需执行 multer 上传中间件（临时落盘到 upload_root/.tmp） */
export async function runUploadMiddleware(
  req,
  res,
  settings,
  { maxFiles = 50 } = {},
) {
  const tmpDir = path.join(settings.uploadRoot, '.tmp');
  await fs.promises.mkdir(tmpDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tmpDir),
    filename: (_req, _file, cb) => cb(null, `${randomUUID()}.upload`),
  });

  const upload = multer({
    storage,
    limits: { fileSize: settings.maxSizeBytes, files: maxFiles },
    fileFilter: (_req, file, cb) => {
      const ext = extOf(decodeOriginalName(file.originalname));
      if (!ext || !settings.allowedExtSet.has(ext)) {
        cb(bizError(`不支持的文件类型：${ext ? `.${ext}` : '无后缀'}`));
        return;
      }
      cb(null, true);
    },
  });

  const handler = upload.fields([
    { name: 'file', maxCount: maxFiles },
    { name: 'files', maxCount: maxFiles },
  ]);

  await new Promise((resolve, reject) => {
    handler(req, res, (error) => {
      if (!error) {
        resolve();
        return;
      }
      if (error?.code === 'LIMIT_FILE_SIZE') {
        reject(
          bizError(`单个文件大小不能超过 ${settings.maxSizeMb} MB`, '413', 413),
        );
        return;
      }
      if (
        error?.code === 'LIMIT_FILE_COUNT' ||
        error?.code === 'LIMIT_UNEXPECTED_FILE'
      ) {
        reject(bizError('上传文件数量过多或字段不合法'));
        return;
      }
      reject(error);
    });
  });
}

export function collectUploadedFiles(req) {
  const files = [];
  if (Array.isArray(req.files)) {
    files.push(...req.files);
  } else if (req.files && typeof req.files === 'object') {
    for (const list of Object.values(req.files)) {
      if (Array.isArray(list)) files.push(...list);
    }
  } else if (req.file) {
    files.push(req.file);
  }
  return files;
}

export function normalizeDirSuffix(raw) {
  return String(raw || 'other').replace(/[^a-zA-Z0-9_-]/g, '') || 'other';
}

export function buildUploadBaseDirs(
  orgId,
  mainContractId,
  subContractId,
  dirSuffix,
) {
  const dirs = [`org_${orgId}`, `main_${mainContractId}`];
  if (subContractId !== null && subContractId !== undefined) {
    dirs.push(`sub_${subContractId}`);
  }
  dirs.push(dirSuffix);
  return dirs;
}

/** 校验并落盘上传文件，返回待入库记录与最终物理路径列表 */
export async function prepareUploadedFiles(uploadedFiles, settings, baseDirs) {
  const now = new Date();
  const yyyymm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const prepared = [];
  const finalPaths = [];
  for (const file of uploadedFiles) {
    const origName = decodeOriginalName(file.originalname);
    const ext = extOf(origName);
    if (!ext || !settings.allowedExtSet.has(ext)) {
      throw bizError(`不支持的文件类型：${ext ? `.${ext}` : '无后缀'}`);
    }
    if (Number(file.size) > settings.maxSizeBytes) {
      throw bizError(`单个文件大小不能超过 ${settings.maxSizeMb} MB`);
    }
    const relPath = [...baseDirs, `${yyyymm}_${randomUUID()}.${ext}`].join('/');
    const absPath = resolvePhysicalPath(settings.uploadRoot, relPath);
    if (!absPath) throw bizError('文件存储路径不合法');
    await moveFile(file.path, absPath);
    finalPaths.push(absPath);
    prepared.push({
      origName,
      ext,
      size: Number(file.size),
      relPath,
    });
  }
  return { prepared, finalPaths };
}

/** 事务内批量写入 files 并记录创建日志，返回已映射的新建行 */
export async function insertUploadedFiles(conn, target, prepared) {
  const createdRows = [];
  for (const item of prepared) {
    const [result] = await conn.query(
      `INSERT INTO files
         (org_id, file_module, file_tag, record_id, main_contract_id, sub_contract_id,
          orig_filename, size, file_type, file_path, version, creator_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NOW(), NOW())`,
      [
        target.orgId,
        target.fileModule,
        target.fileTag ?? null,
        target.recordId ?? null,
        target.mainContractId,
        target.subContractId ?? null,
        item.origName,
        item.size,
        item.ext,
        item.relPath,
        target.operator.id,
      ],
    );
    const id = result.insertId;
    const inserted = await fetchFileById(conn, id);
    await writeOpLog(conn, {
      orgId: target.orgId,
      module: 'file',
      recordId: id,
      recordLabel: item.origName.slice(0, 200),
      action: 'create',
      operator: target.operator,
      changes: inserted
        ? {
            ...fileSnapshot(inserted, {
              includeVersion: target.snapshotIncludesVersion ?? false,
            }),
            tag_name: inserted.tag_name ?? null,
            main_contract_name: inserted.main_contract_name ?? null,
            sub_contract_name: inserted.sub_contract_name ?? null,
          }
        : { id, file_path: item.relPath, orig_filename: item.origName },
    });
    if (inserted) createdRows.push(mapFileRow(inserted));
  }
  return createdRows;
}

/** 响应文件流（下载 / 预览共用），自动处理流错误 */
export function sendFileStream(res, absPath, options) {
  const {
    contentType,
    dispositionType,
    filename,
    cacheControl,
    streamErrorLabel,
  } = options;
  res.status(200);
  res.setHeader('Content-Type', contentType);
  res.setHeader(
    'Content-Disposition',
    contentDisposition(dispositionType, filename),
  );
  res.setHeader('Content-Length', String(fs.statSync(absPath).size));
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const stream = fs.createReadStream(absPath);
  stream.on('error', (error) => {
    console.error(streamErrorLabel, error);
    if (!res.headersSent) {
      fail(res, '读取文件失败', '500', 500);
    } else {
      res.destroy(error);
    }
  });
  stream.pipe(res);
}

/** 校验资料类型（存在、启用、与合同范围匹配）；失败抛 bizError */
async function validateFileTagForUpdate(conn, rawTag, existing) {
  if (rawTag === null || rawTag === undefined || String(rawTag).trim() === '') {
    return null;
  }
  const nextTag = String(rawTag).trim();
  const [tagRows] = await conn.query(
    'SELECT tag_key, tag_name, host_scope, is_active FROM file_tags WHERE tag_key = ? LIMIT 1',
    [nextTag],
  );
  const tag = tagRows[0];
  if (!tag || Number(tag.is_active) !== 1) {
    throw bizError('资料类型不存在或已停用');
  }
  if (tag.host_scope === 'MAIN' && existing.sub_contract_id !== null) {
    throw bizError('该资料类型仅适用于总包合同');
  }
  if (tag.host_scope === 'SUB' && existing.sub_contract_id === null) {
    throw bizError('该资料类型仅适用于分包合同');
  }
  return nextTag;
}

/**
 * 修改资料类型 PATCH /:id 公用处理器（乐观锁 + op_logs 同事务）
 * authorize(req, existing) 负责模块/组织范围校验，失败抛 bizError
 */
export function createFileTagPatchHandler({
  authorize,
  failMessage,
  logPrefix,
}) {
  return async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, '文件ID无效');
      return;
    }
    const body = req.body ?? {};
    const version = Number(body.version);
    if (!Number.isInteger(version) || version < 0) {
      fail(res, '缺少版本号');
      return;
    }

    let conn;
    try {
      conn = await pool.getConnection();
      await conn.beginTransaction();
      const [rows] = await conn.query(
        'SELECT * FROM files WHERE id = ? FOR UPDATE',
        [id],
      );
      const existing = rows[0];
      if (!existing) {
        await conn.rollback();
        fail(res, '文件不存在或已被删除', '404');
        return;
      }
      await authorize(req, existing);
      if (Number(existing.version) !== version) {
        await conn.rollback();
        fail(res, '数据已被其他操作修改，请刷新后重试', '409');
        return;
      }

      const updates = [];
      const params = [];
      const changes = {};

      if (hasOwn(body, 'file_tag')) {
        const nextTag = await validateFileTagForUpdate(
          conn,
          body.file_tag,
          existing,
        );
        if ((existing.file_tag ?? null) !== nextTag) {
          updates.push('file_tag = ?');
          params.push(nextTag);
          changes.file_tag = { from: existing.file_tag ?? null, to: nextTag };
        }
      }

      if (updates.length === 0) {
        const current = await fetchFileById(conn, id);
        await conn.rollback();
        res.send({ success: true, data: current ? mapFileRow(current) : null });
        return;
      }

      const [result] = await conn.query(
        `UPDATE files SET ${updates.join(', ')}, version = version + 1, updated_at = NOW()
         WHERE id = ? AND version = ?`,
        [...params, id, version],
      );
      if (result.affectedRows === 0) {
        await conn.rollback();
        fail(res, '数据已被其他操作修改，请刷新后重试', '409');
        return;
      }
      const updated = await fetchFileById(conn, id);
      await writeOpLog(conn, {
        orgId: existing.org_id ?? null,
        module: 'file',
        recordId: id,
        recordLabel: existing.orig_filename,
        action: 'update',
        operator: req.currentUser,
        changes,
      });
      await conn.commit();
      res.send({
        success: true,
        data: updated ? mapFileRow(updated) : null,
      });
    } catch (error) {
      if (conn) await conn.rollback().catch(() => {});
      if (error?.isBiz) {
        fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
        return;
      }
      console.error(`${logPrefix} update failed:`, error);
      fail(res, failMessage, '500');
    } finally {
      if (conn) conn.release();
    }
  };
}

/**
 * 删除文件 DELETE /:id 公用处理器（事务提交后异步清理物理文件）
 * authorize(req, existing) 负责模块/组织范围校验，失败抛 bizError
 */
export function createFileDeleteHandler({
  authorize,
  failMessage,
  logPrefix,
  snapshotIncludesVersion = false,
}) {
  return async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, '文件ID无效');
      return;
    }
    const rawVersion = req.query.version ?? req.body?.version;
    const version = Number(rawVersion);
    if (
      rawVersion === undefined ||
      rawVersion === null ||
      rawVersion === '' ||
      !Number.isInteger(version) ||
      version < 0
    ) {
      fail(res, '缺少版本号');
      return;
    }

    let conn;
    let physicalToRemove = null;
    try {
      conn = await pool.getConnection();
      await conn.beginTransaction();
      const [rows] = await conn.query(
        'SELECT * FROM files WHERE id = ? FOR UPDATE',
        [id],
      );
      const existing = rows[0];
      if (!existing) {
        await conn.rollback();
        fail(res, '文件不存在或已被删除', '404');
        return;
      }
      await authorize(req, existing);
      if (Number(existing.version) !== version) {
        await conn.rollback();
        fail(res, '数据已被其他操作修改，请刷新后重试', '409');
        return;
      }

      await writeOpLog(conn, {
        orgId: existing.org_id ?? null,
        module: 'file',
        recordId: existing.id,
        recordLabel: existing.orig_filename,
        action: 'delete',
        operator: req.currentUser,
        changes: fileSnapshot(existing, {
          includeVersion: snapshotIncludesVersion,
        }),
      });

      const [result] = await conn.query(
        'DELETE FROM files WHERE id = ? AND version = ?',
        [id, version],
      );
      if (result.affectedRows === 0) {
        await conn.rollback();
        fail(res, '数据已被其他操作修改，请刷新后重试', '409');
        return;
      }
      await conn.commit();
      physicalToRemove = existing.file_path;
    } catch (error) {
      if (conn) await conn.rollback().catch(() => {});
      if (error?.isBiz) {
        fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
        return;
      }
      console.error(`${logPrefix} delete failed:`, error);
      fail(res, failMessage, '500');
      return;
    } finally {
      if (conn) conn.release();
    }

    // 事务已成功提交：异步清理磁盘文件，失败不影响接口结果
    try {
      const settings = await loadUploadSettings();
      const absPath = resolvePhysicalPath(
        settings.uploadRoot,
        physicalToRemove,
      );
      if (absPath) {
        fs.promises.unlink(absPath).catch((error) => {
          if (error?.code !== 'ENOENT') {
            console.warn(
              `${logPrefix} 清理物理文件失败:`,
              absPath,
              error.message,
            );
          }
        });
      }
    } catch (error) {
      console.warn(`${logPrefix} 解析物理文件路径失败:`, error.message);
    }

    res.send({ success: true, data: {} });
  };
}
