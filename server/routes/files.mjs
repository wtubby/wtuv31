import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import { Router } from 'express';
import multer from 'multer';
import { pool, query, queryOne } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { loadUploadSettings } from '../utils/fileSettings.mjs';
import { writeOpLog } from '../utils/opLog.mjs';
import {
  getModulePermissions,
  isOrgInScope,
  visibleOrgId,
} from '../utils/permissions.mjs';

const router = Router();
router.use(requireAuth);

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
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

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** 业务错误统一格式（JSON 接口默认 HTTP 200 + success:false） */
export function fail(res, errorMessage, errorCode = '400', httpStatus = 200) {
  res.status(httpStatus).send({
    success: false,
    data: null,
    errorCode,
    errorMessage,
  });
}

export function bizError(errorMessage, errorCode = '400', httpStatus = 200) {
  const error = new Error(errorMessage);
  error.isBiz = true;
  error.errorCode = errorCode;
  error.httpStatus = httpStatus;
  return error;
}

export function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function parseOptionalId(value) {
  if (value === undefined || value === null || value === '') return null;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : Number.NaN;
}

function normalizeText(raw, { maxLength, label, required = false } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    if (required) throw bizError(`请填写${label}`);
    return null;
  }
  const str = String(raw).trim();
  if (maxLength && str.length > maxLength) {
    throw bizError(`${label}不能超过 ${maxLength} 个字符`);
  }
  return str;
}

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

/** 解析物理文件绝对路径，禁止越出上传根目录 */
export function resolvePhysicalPath(uploadRoot, relativePath) {
  if (!relativePath) return null;
  const root = path.resolve(uploadRoot);
  const abs = path.resolve(root, String(relativePath));
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  return abs;
}

export async function unlinkQuiet(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.warn('[files] 删除物理文件失败:', filePath, error.message);
    }
  }
}

export async function cleanupList(paths) {
  await Promise.all(
    Array.from(new Set(paths.filter(Boolean))).map(unlinkQuiet),
  );
}

/** 模块权限：admin 全权，其余用户查 user_permissions(file) */
async function assertFilePermission(user, action) {
  const perms = await getModulePermissions(user, 'file');
  if (action === 'view' && !perms.canView) {
    throw bizError('没有「文件管理」的查看权限', '403');
  }
  if (action === 'edit' && !perms.canEdit) {
    throw bizError('没有「文件管理」的编辑权限', '403');
  }
  return perms;
}

function assertScope(user, orgId) {
  if (!isOrgInScope(user, orgId)) {
    throw bizError('无权访问该组织的文件', '403');
  }
}

function fileSnapshot(row) {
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
    remarks: row.remarks ?? null,
    creator_id: row.creator_id,
  };
}

function archiveSafeName(name) {
  return (
    String(name ?? '')
      // biome-ignore lint/suspicious/noControlCharactersInRegex: 打包文件名需清洗 Windows 保留字符与 C0 控制字符，范围是刻意写法
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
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

/** 按系统设置构建并按需执行 multer 上传中间件 */
async function runUploadMiddleware(req, res, settings) {
  const tmpDir = path.join(settings.uploadRoot, '.tmp');
  await fs.promises.mkdir(tmpDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tmpDir),
    filename: (_req, _file, cb) => cb(null, `${randomUUID()}.upload`),
  });

  const upload = multer({
    storage,
    limits: { fileSize: settings.maxSizeBytes, files: 50 },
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
    { name: 'file', maxCount: 50 },
    { name: 'files', maxCount: 50 },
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

function collectUploadedFiles(req) {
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

export const FILE_SELECT = `SELECT f.id, f.org_id, f.file_module, f.file_tag, f.record_id,
  f.main_contract_id, f.sub_contract_id, f.orig_filename, f.size, f.file_type,
  f.file_path, f.version, f.remarks, f.creator_id, f.created_at, f.updated_at,
  ft.tag_name, ft.sort_no AS tag_sort_no, u.full_name AS creator_name,
  fm.description AS file_module_label,
  mc.contract_name AS main_contract_name, sc.contract_name AS sub_contract_name
  FROM files f
  LEFT JOIN file_tags ft ON ft.tag_key = f.file_tag
  LEFT JOIN users u ON u.id = f.creator_id
  LEFT JOIN file_modules fm ON fm.file_module = f.file_module
  LEFT JOIN main_contracts mc ON mc.id = f.main_contract_id
  LEFT JOIN sub_contracts sc ON sc.id = f.sub_contract_id`;

async function fetchFileById(conn, id) {
  const [rows] = await conn.query(`${FILE_SELECT} WHERE f.id = ? LIMIT 1`, [
    id,
  ]);
  return rows[0] ?? null;
}

export function mapFileRow(row) {
  return {
    ...row,
    size: Number(row.size),
    version: Number(row.version),
  };
}

/** 资料类型字典与文件模块字典 GET /api/files/meta */
router.get('/meta', async (req, res) => {
  try {
    const permissions = await assertFilePermission(req.currentUser, 'view');
    const [tags, modules, settings] = await Promise.all([
      query(
        `SELECT tag_key, tag_name, host_scope, sort_no, is_active, description
         FROM file_tags WHERE is_active = 1
         ORDER BY sort_no ASC, tag_key ASC`,
      ),
      query(
        `SELECT file_module, host_scope, host_table, dir_suffix, description
         FROM file_modules ORDER BY file_module ASC`,
      ),
      loadUploadSettings(),
    ]);
    res.send({
      success: true,
      data: {
        tags,
        modules,
        permissions: {
          can_view: permissions.canView,
          can_edit: permissions.canEdit,
        },
        upload: {
          max_size_mb: settings.maxSizeMb,
          allowed_ext: settings.allowedExt,
        },
      },
    });
  } catch (error) {
    if (error?.isBiz) {
      fail(res, error.message, error.errorCode);
      return;
    }
    console.error('[files] meta failed:', error);
    fail(res, '获取文件字典失败', '500');
  }
});

/** 文件列表 GET /api/files */
router.get('/', async (req, res) => {
  try {
    await assertFilePermission(req.currentUser, 'view');
    const where = [];
    const params = [];

    const scope = visibleOrgId(req.currentUser);
    if (scope !== null) {
      where.push('f.org_id = ?');
      params.push(scope);
    }

    const mainContractId = parseOptionalId(req.query.main_contract_id);
    if (Number.isNaN(mainContractId)) {
      fail(res, '总包合同ID不合法');
      return;
    }
    if (mainContractId !== null) {
      where.push('f.main_contract_id = ?');
      params.push(mainContractId);
    }

    const subContractId = parseOptionalId(req.query.sub_contract_id);
    if (Number.isNaN(subContractId)) {
      fail(res, '分包合同ID不合法');
      return;
    }
    if (subContractId !== null) {
      where.push('f.sub_contract_id = ?');
      params.push(subContractId);
    }

    const recordId = parseOptionalId(req.query.record_id);
    if (Number.isNaN(recordId)) {
      fail(res, '关联业务记录ID不合法');
      return;
    }
    if (recordId !== null) {
      where.push('f.record_id = ?');
      params.push(recordId);
    }

    if (req.query.file_module) {
      where.push('f.file_module = ?');
      params.push(String(req.query.file_module));
    }

    if (hasOwn(req.query, 'file_tag') && req.query.file_tag !== undefined) {
      const rawTag = String(req.query.file_tag ?? '').trim();
      if (rawTag === '__NULL__' || rawTag === 'null') {
        where.push('f.file_tag IS NULL');
      } else if (rawTag) {
        where.push('f.file_tag = ?');
        params.push(rawTag);
      }
    }

    if (req.query.search) {
      where.push(
        '(f.orig_filename LIKE ? OR mc.contract_name LIKE ? OR sc.contract_name LIKE ?)',
      );
      const kw = `%${String(req.query.search).trim()}%`;
      params.push(kw, kw, kw);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    // 仅当显式传入分页参数时启用分页；合同附件面板等调用方不传分页仍返回全量
    const hasPaging =
      req.query.current !== undefined || req.query.pageSize !== undefined;
    if (hasPaging) {
      const current = Math.max(Number.parseInt(req.query.current, 10) || 1, 1);
      const pageSize = Math.min(
        Math.max(Number.parseInt(req.query.pageSize, 10) || 10, 1),
        100,
      );
      const [[countRow]] = await pool.query(
        `SELECT COUNT(*) AS total FROM files f
         LEFT JOIN main_contracts mc ON mc.id = f.main_contract_id
         LEFT JOIN sub_contracts sc ON sc.id = f.sub_contract_id
         ${whereSql}`,
        params,
      );
      const rows = await query(
        `${FILE_SELECT} ${whereSql} ORDER BY f.created_at DESC, f.id DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, (current - 1) * pageSize],
      );
      const data = rows.map(mapFileRow);
      res.send({
        success: true,
        data,
        total: Number(countRow?.total ?? 0),
      });
      return;
    }
    const rows = await query(
      `${FILE_SELECT} ${whereSql} ORDER BY f.created_at DESC, f.id DESC`,
      params,
    );
    const data = rows.map(mapFileRow);
    res.send({ success: true, data, total: data.length });
  } catch (error) {
    if (error?.isBiz) {
      fail(res, error.message, error.errorCode);
      return;
    }
    console.error('[files] list failed:', error);
    fail(res, '查询文件列表失败', '500');
  }
});

/** 单/多文件上传 POST /api/files/upload */
router.post('/upload', async (req, res) => {
  let settings = null;
  const tempPaths = [];
  const finalPaths = [];
  let committed = false;

  try {
    await assertFilePermission(req.currentUser, 'edit');
    settings = await loadUploadSettings();
    await runUploadMiddleware(req, res, settings);

    const uploadedFiles = collectUploadedFiles(req);
    for (const file of uploadedFiles) {
      tempPaths.push(file.path);
    }
    if (uploadedFiles.length === 0) {
      throw bizError('未接收到上传文件');
    }

    const body = req.body ?? {};
    const mainContractId = parseId(body.main_contract_id);
    if (!mainContractId) throw bizError('请选择归属总包合同');
    const subContractId = parseOptionalId(body.sub_contract_id);
    if (Number.isNaN(subContractId)) throw bizError('分包合同ID不合法');
    const recordId = parseOptionalId(body.record_id);
    if (Number.isNaN(recordId)) throw bizError('关联业务记录ID不合法');

    const fileModule =
      typeof body.file_module === 'string' ? body.file_module.trim() : '';
    if (!fileModule) throw bizError('请选择文件模块');

    const remarks = normalizeText(body.remarks, {
      maxLength: 500,
      label: '备注',
    });

    const main = await queryOne(
      'SELECT id, org_id, contract_name FROM main_contracts WHERE id = ? LIMIT 1',
      [mainContractId],
    );
    if (!main) throw bizError('所选总包合同不存在', '404');
    assertScope(req.currentUser, main.org_id);

    if (subContractId !== null) {
      const sub = await queryOne(
        'SELECT id, org_id, main_contract_id FROM sub_contracts WHERE id = ? LIMIT 1',
        [subContractId],
      );
      if (
        !sub ||
        Number(sub.main_contract_id) !== mainContractId ||
        Number(sub.org_id) !== Number(main.org_id)
      ) {
        throw bizError('所选分包合同不属于该总包合同');
      }
    }

    const mod = await queryOne(
      `SELECT file_module, host_scope, dir_suffix, description
       FROM file_modules WHERE file_module = ? LIMIT 1`,
      [fileModule],
    );
    if (!mod) throw bizError('文件模块不存在');

    if (mod.host_scope === 'MAIN' && subContractId !== null) {
      throw bizError('该文件模块仅支持总包合同，不能指定分包合同');
    }
    if (mod.host_scope === 'SUB' && subContractId === null) {
      throw bizError('该文件模块仅支持分包合同，请指定分包合同');
    }

    let fileTag = null;
    if (
      body.file_tag !== undefined &&
      body.file_tag !== null &&
      String(body.file_tag).trim() !== ''
    ) {
      fileTag = String(body.file_tag).trim();
      const tag = await queryOne(
        'SELECT tag_key, tag_name, host_scope, is_active FROM file_tags WHERE tag_key = ? LIMIT 1',
        [fileTag],
      );
      if (!tag || Number(tag.is_active) !== 1) {
        throw bizError('资料类型不存在或已停用');
      }
      if (tag.host_scope === 'MAIN' && subContractId !== null) {
        throw bizError('该资料类型仅适用于总包合同');
      }
      if (tag.host_scope === 'SUB' && subContractId === null) {
        throw bizError('该资料类型仅适用于分包合同');
      }
    }

    // 计算最终路径并落盘
    const now = new Date();
    const yyyymm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const dirSuffix =
      String(mod.dir_suffix || 'other').replace(/[^a-zA-Z0-9_-]/g, '') ||
      'other';
    const baseDirs = [`org_${main.org_id}`, `main_${mainContractId}`];
    if (subContractId !== null) {
      baseDirs.push(`sub_${subContractId}`);
    }
    baseDirs.push(dirSuffix);

    const prepared = [];
    for (const file of uploadedFiles) {
      const origName = decodeOriginalName(file.originalname);
      const ext = extOf(origName);
      if (!ext || !settings.allowedExtSet.has(ext)) {
        throw bizError(`不支持的文件类型：${ext ? `.${ext}` : '无后缀'}`);
      }
      if (Number(file.size) > settings.maxSizeBytes) {
        throw bizError(`单个文件大小不能超过 ${settings.maxSizeMb} MB`);
      }
      const relPath = [...baseDirs, `${yyyymm}_${randomUUID()}.${ext}`].join(
        '/',
      );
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

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const createdRows = [];
      for (const item of prepared) {
        const [result] = await conn.query(
          `INSERT INTO files
             (org_id, file_module, file_tag, record_id, main_contract_id, sub_contract_id,
              orig_filename, size, file_type, file_path, version, remarks, creator_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NOW(), NOW())`,
          [
            main.org_id,
            fileModule,
            fileTag,
            recordId,
            mainContractId,
            subContractId,
            item.origName,
            item.size,
            item.ext,
            item.relPath,
            remarks,
            req.currentUser.id,
          ],
        );
        const id = result.insertId;
        const inserted = await fetchFileById(conn, id);
        await writeOpLog(conn, {
          orgId: main.org_id,
          module: 'file',
          recordId: id,
          recordLabel: item.origName.slice(0, 200),
          action: 'create',
          operator: req.currentUser,
          changes: inserted
            ? {
                ...fileSnapshot(inserted),
                tag_name: inserted.tag_name ?? null,
                main_contract_name: inserted.main_contract_name ?? null,
                sub_contract_name: inserted.sub_contract_name ?? null,
              }
            : { id, file_path: item.relPath, orig_filename: item.origName },
        });
        if (inserted) createdRows.push(mapFileRow(inserted));
      }
      await conn.commit();
      committed = true;
      res.send({ success: true, data: createdRows });
    } catch (error) {
      await conn.rollback().catch(() => {});
      throw error;
    } finally {
      conn.release();
    }
  } catch (error) {
    if (!committed) {
      await cleanupList([...tempPaths, ...finalPaths]);
    }
    if (error?.isBiz) {
      fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
      return;
    }
    console.error('[files] upload failed:', error);
    fail(res, '上传文件失败', '500');
  }
});

/** 一键打包下载 GET /api/files/archive */
router.get('/archive', async (req, res) => {
  try {
    await assertFilePermission(req.currentUser, 'view');
    const mainContractId = parseId(req.query.main_contract_id);
    if (!mainContractId) {
      fail(res, '请选择归属总包合同', '400', 400);
      return;
    }
    const subContractId = parseOptionalId(req.query.sub_contract_id);
    if (Number.isNaN(subContractId)) {
      fail(res, '分包合同ID不合法', '400', 400);
      return;
    }

    const main = await queryOne(
      'SELECT id, org_id, contract_name FROM main_contracts WHERE id = ? LIMIT 1',
      [mainContractId],
    );
    if (!main) {
      fail(res, '总包合同不存在', '404', 404);
      return;
    }
    assertScope(req.currentUser, main.org_id);

    if (subContractId !== null) {
      const sub = await queryOne(
        'SELECT id, org_id, main_contract_id FROM sub_contracts WHERE id = ? LIMIT 1',
        [subContractId],
      );
      if (
        !sub ||
        Number(sub.main_contract_id) !== mainContractId ||
        Number(sub.org_id) !== Number(main.org_id)
      ) {
        fail(res, '分包合同不属于该总包合同', '400', 400);
        return;
      }
    }

    const where = ['f.main_contract_id = ?', 'f.org_id = ?'];
    const params = [mainContractId, main.org_id];
    if (subContractId !== null) {
      where.push('f.sub_contract_id = ?');
      params.push(subContractId);
    }
    const rows = await query(
      `SELECT f.id, f.file_path, f.orig_filename, f.file_tag,
              ft.tag_name, ft.sort_no AS tag_sort_no
       FROM files f
       LEFT JOIN file_tags ft ON ft.tag_key = f.file_tag
       WHERE ${where.join(' AND ')}
       ORDER BY COALESCE(ft.sort_no, 99) ASC, ft.tag_name ASC, f.orig_filename ASC, f.id ASC`,
      params,
    );

    const settings = await loadUploadSettings();
    const zipName = `${charSafeZipBase(main.contract_name || `contract_${mainContractId}`)}_资料归档.zip`;

    await writeOpLog(pool, {
      orgId: main.org_id,
      module: 'file',
      recordId: mainContractId,
      recordLabel: String(
        main.contract_name || `contract_${mainContractId}`,
      ).slice(0, 200),
      action: 'export',
      operator: req.currentUser,
      changes: {
        scope: subContractId !== null ? 'sub' : 'main',
        contract_id: mainContractId,
        file_count: rows.length,
        ...(subContractId !== null
          ? { filters: { sub_contract_id: subContractId } }
          : {}),
      },
    });

    res.status(200);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      contentDisposition('attachment', zipName),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');

    const archive = new ZipArchive({ zlib: { level: 6 } });
    archive.on('warning', (error) => {
      console.warn('[files] archive warning:', error?.message || error);
    });
    archive.on('error', (error) => {
      console.error('[files] archive error:', error);
      res.destroy(error);
    });
    archive.pipe(res);

    const usedNames = new Set();
    let appended = 0;
    for (const row of rows) {
      const absPath = resolvePhysicalPath(settings.uploadRoot, row.file_path);
      if (!absPath || !fs.existsSync(absPath)) {
        console.warn(
          '[files] archive skip missing physical file:',
          row.id,
          row.file_path,
        );
        continue;
      }
      const hasTag = Boolean(row.file_tag && row.tag_name);
      const sortNo =
        hasTag && row.tag_sort_no !== null && row.tag_sort_no !== undefined
          ? Number(row.tag_sort_no)
          : 99;
      const folderBase = hasTag
        ? `${sortNo}_${archiveSafeName(row.tag_name)}`
        : '99_普通附件';
      const folder = archiveSafeName(folderBase) || '99_普通附件';
      const rawName = archiveSafeName(row.orig_filename) || `file_${row.id}`;
      const dot = rawName.lastIndexOf('.');
      const baseName = dot > 0 ? rawName.slice(0, dot) : rawName;
      const extName = dot > 0 ? rawName.slice(dot) : '';
      let candidate = rawName;
      if (usedNames.has(`${folder}/${candidate}`)) {
        candidate = `${baseName}_${row.id}${extName}`;
        let suffix = 1;
        while (usedNames.has(`${folder}/${candidate}`)) {
          candidate = `${baseName}_${row.id}_${suffix}${extName}`;
          suffix += 1;
        }
      }
      usedNames.add(`${folder}/${candidate}`);
      archive.append(fs.createReadStream(absPath), {
        name: `${folder}/${candidate}`,
      });
      appended += 1;
    }
    console.log(
      `[files] archive main=${mainContractId} sub=${subContractId ?? '-'} files=${appended}`,
    );
    await archive.finalize();
  } catch (error) {
    if (error?.isBiz) {
      if (!res.headersSent) {
        fail(res, error.message, error.errorCode, 403);
      } else {
        res.destroy(error);
      }
      return;
    }
    console.error('[files] archive failed:', error);
    if (!res.headersSent) {
      fail(res, '打包下载失败', '500', 500);
    } else {
      res.destroy(error);
    }
  }
});

function charSafeZipBase(name) {
  return (
    String(name)
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim()
      .slice(0, 100) || 'archive'
  );
}

async function loadVisibleFileOrFail(req, res, id, action) {
  await assertFilePermission(req.currentUser, action);
  const row = await queryOne('SELECT * FROM files WHERE id = ? LIMIT 1', [id]);
  if (!row) {
    fail(res, '文件不存在或已被删除', '404', 404);
    return null;
  }
  if (visibleOrgId(req.currentUser) !== null) {
    assertScope(req.currentUser, row.org_id);
  }
  return row;
}

/** 下载 GET /api/files/:id/download */
router.get('/:id/download', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, '文件ID无效', '400', 400);
      return;
    }
    const row = await loadVisibleFileOrFail(req, res, id, 'view');
    if (!row) return;
    const settings = await loadUploadSettings();
    const absPath = resolvePhysicalPath(settings.uploadRoot, row.file_path);
    if (!absPath || !fs.existsSync(absPath)) {
      fail(res, '物理文件丢失，请联系管理员', '404', 404);
      return;
    }
    res.status(200);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      contentDisposition('attachment', row.orig_filename),
    );
    res.setHeader('Content-Length', String(fs.statSync(absPath).size));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const stream = fs.createReadStream(absPath);
    stream.on('error', (error) => {
      console.error('[files] download stream failed:', error);
      if (!res.headersSent) {
        fail(res, '读取文件失败', '500', 500);
      } else {
        res.destroy(error);
      }
    });
    stream.pipe(res);
  } catch (error) {
    if (error?.isBiz) {
      if (!res.headersSent) fail(res, error.message, error.errorCode, 403);
      return;
    }
    console.error('[files] download failed:', error);
    if (!res.headersSent) fail(res, '下载文件失败', '500', 500);
  }
});

/** 预览 GET /api/files/:id/preview */
router.get('/:id/preview', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, '文件ID无效', '400', 400);
      return;
    }
    const row = await loadVisibleFileOrFail(req, res, id, 'view');
    if (!row) return;
    const settings = await loadUploadSettings();
    const absPath = resolvePhysicalPath(settings.uploadRoot, row.file_path);
    if (!absPath || !fs.existsSync(absPath)) {
      fail(res, '物理文件丢失，请联系管理员', '404', 404);
      return;
    }
    const ext = (row.file_type || extOf(row.orig_filename)).toLowerCase();
    res.status(200);
    res.setHeader('Content-Type', contentTypeOf(ext));
    res.setHeader(
      'Content-Disposition',
      contentDisposition('inline', row.orig_filename),
    );
    res.setHeader('Content-Length', String(fs.statSync(absPath).size));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const stream = fs.createReadStream(absPath);
    stream.on('error', (error) => {
      console.error('[files] preview stream failed:', error);
      if (!res.headersSent) {
        fail(res, '读取文件失败', '500', 500);
      } else {
        res.destroy(error);
      }
    });
    stream.pipe(res);
  } catch (error) {
    if (error?.isBiz) {
      if (!res.headersSent) fail(res, error.message, error.errorCode, 403);
      return;
    }
    console.error('[files] preview failed:', error);
    if (!res.headersSent) fail(res, '预览文件失败', '500', 500);
  }
});

/** 修改资料类型/备注 PATCH /api/files/:id（version 乐观锁 + op_logs 同事务） */
router.patch('/:id', async (req, res) => {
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
    await assertFilePermission(req.currentUser, 'edit');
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
    if (visibleOrgId(req.currentUser) !== null) {
      assertScope(req.currentUser, existing.org_id);
    }
    if (Number(existing.version) !== version) {
      await conn.rollback();
      fail(res, '数据已被其他操作修改，请刷新后重试', '409');
      return;
    }

    const updates = [];
    const params = [];
    const changes = {};

    if (hasOwn(body, 'file_tag')) {
      let nextTag = null;
      if (
        body.file_tag !== null &&
        body.file_tag !== undefined &&
        String(body.file_tag).trim() !== ''
      ) {
        nextTag = String(body.file_tag).trim();
        const [tagRows] = await conn.query(
          'SELECT tag_key, tag_name, host_scope, is_active FROM file_tags WHERE tag_key = ? LIMIT 1',
          [nextTag],
        );
        const tag = tagRows[0];
        if (!tag || Number(tag.is_active) !== 1) {
          await conn.rollback();
          fail(res, '资料类型不存在或已停用');
          return;
        }
        if (tag.host_scope === 'MAIN' && existing.sub_contract_id !== null) {
          await conn.rollback();
          fail(res, '该资料类型仅适用于总包合同');
          return;
        }
        if (tag.host_scope === 'SUB' && existing.sub_contract_id === null) {
          await conn.rollback();
          fail(res, '该资料类型仅适用于分包合同');
          return;
        }
      }
      if ((existing.file_tag ?? null) !== nextTag) {
        updates.push('file_tag = ?');
        params.push(nextTag);
        changes.file_tag = { from: existing.file_tag ?? null, to: nextTag };
      }
    }

    if (hasOwn(body, 'remarks')) {
      let nextRemarks = null;
      if (
        body.remarks !== null &&
        body.remarks !== undefined &&
        String(body.remarks).trim() !== ''
      ) {
        nextRemarks = String(body.remarks).trim();
        if (nextRemarks.length > 500) {
          await conn.rollback();
          fail(res, '备注不能超过 500 个字符');
          return;
        }
      }
      if ((existing.remarks ?? null) !== nextRemarks) {
        updates.push('remarks = ?');
        params.push(nextRemarks);
        changes.remarks = { from: existing.remarks ?? null, to: nextRemarks };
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
    res.send({ success: true, data: updated ? mapFileRow(updated) : null });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    if (error?.isBiz) {
      fail(res, error.message, error.errorCode);
      return;
    }
    console.error('[files] update failed:', error);
    fail(res, '更新文件信息失败', '500');
  } finally {
    if (conn) conn.release();
  }
});

/** 删除文件 DELETE /api/files/:id?version=x（事务提交后再异步清理物理文件） */
router.delete('/:id', async (req, res) => {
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
  let settings = null;
  try {
    await assertFilePermission(req.currentUser, 'edit');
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
    if (visibleOrgId(req.currentUser) !== null) {
      assertScope(req.currentUser, existing.org_id);
    }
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
      changes: fileSnapshot(existing),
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
      fail(res, error.message, error.errorCode);
      return;
    }
    console.error('[files] delete failed:', error);
    fail(res, '删除文件失败', '500');
    return;
  } finally {
    if (conn) conn.release();
  }

  // 事务已成功提交：异步清理磁盘文件，失败不影响接口结果
  try {
    settings = await loadUploadSettings();
    const absPath = resolvePhysicalPath(settings.uploadRoot, physicalToRemove);
    if (absPath) {
      fs.promises.unlink(absPath).catch((error) => {
        if (error?.code !== 'ENOENT') {
          console.warn('[files] 清理物理文件失败:', absPath, error.message);
        }
      });
    }
  } catch (error) {
    console.warn('[files] 解析物理文件路径失败:', error.message);
  }

  res.send({ success: true, data: {} });
});

export default router;
