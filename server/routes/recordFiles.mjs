import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { pool, query, queryOne } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  assertBizPermission,
  attachmentError,
  FILE_MODULE_TO_BIZ,
  RECORD_BIZ_CONFIG,
  resolveAttachmentHost,
} from '../utils/attachmentHost.mjs';
import { loadUploadSettings } from '../utils/fileSettings.mjs';
import { writeOpLog } from '../utils/opLog.mjs';
import { isOrgInScope } from '../utils/permissions.mjs';
import {
  bizError,
  cleanupList,
  contentDisposition,
  contentTypeOf,
  decodeOriginalName,
  extOf,
  FILE_SELECT,
  fail,
  mapFileRow,
  moveFile,
  parseId,
  resolvePhysicalPath,
} from './files.mjs';

const router = Router();
router.use(requireAuth);

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function assertFileScope(user, orgId) {
  if (!isOrgInScope(user, orgId)) {
    throw attachmentError('无权访问该记录的附件', '403', 403);
  }
}

/** 按上传设置构建并按需执行 multer 上传中间件（临时落盘到 upload_root/.tmp） */
async function runUploadMiddleware(req, res, settings) {
  const tmpDir = path.join(settings.uploadRoot, '.tmp');
  await fs.promises.mkdir(tmpDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tmpDir),
    filename: (_req, _file, cb) => cb(null, `${randomUUID()}.upload`),
  });

  const upload = multer({
    storage,
    limits: { fileSize: settings.maxSizeBytes, files: 20 },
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
    { name: 'file', maxCount: 20 },
    { name: 'files', maxCount: 20 },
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

async function fetchFileRow(executor, id) {
  if (executor) {
    const [rows] = await executor.query(
      `${FILE_SELECT} WHERE f.id = ? LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }
  return queryOne(`${FILE_SELECT} WHERE f.id = ? LIMIT 1`, [id]);
}

/** 加载文件并校验其所属业务模块权限与组织范围 */
async function loadRecordFile(user, id, action) {
  const file = await queryOne('SELECT * FROM files WHERE id = ? LIMIT 1', [id]);
  if (!file) {
    throw attachmentError('文件不存在或已被删除', '404', 404);
  }
  const biz = FILE_MODULE_TO_BIZ[file.file_module];
  if (!biz) {
    throw attachmentError('该文件不属于业务单据附件', '403', 403);
  }
  await assertBizPermission(user, biz, action);
  assertFileScope(user, file.org_id);
  return { file, biz };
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
    version: row.version,
    remarks: row.remarks ?? null,
    creator_id: row.creator_id,
  };
}

/** 上传相关设置 GET /api/record-files/meta */
router.get('/meta', async (_req, res) => {
  try {
    const settings = await loadUploadSettings();
    res.send({
      success: true,
      data: {
        upload: {
          max_size_mb: settings.maxSizeMb,
          allowed_ext: settings.allowedExt,
        },
      },
    });
  } catch (error) {
    console.error('[record-files] meta failed:', error);
    fail(res, '获取上传设置失败', '500');
  }
});

/** 记录附件列表 GET /api/record-files?biz=receipt&record_id=1 */
router.get('/', async (req, res) => {
  try {
    const biz = typeof req.query.biz === 'string' ? req.query.biz.trim() : '';
    if (!RECORD_BIZ_CONFIG[biz]) {
      fail(res, '业务类型不合法');
      return;
    }
    const recordId = parseId(req.query.record_id);
    if (!recordId) {
      fail(res, '记录ID不合法');
      return;
    }
    await assertBizPermission(req.currentUser, biz, 'view');
    const host = await resolveAttachmentHost(biz, recordId);
    assertFileScope(req.currentUser, host.orgId);

    const rows = await query(
      `${FILE_SELECT} WHERE f.file_module = ? AND f.record_id = ?
       ORDER BY f.created_at DESC, f.id DESC`,
      [host.fileModule, recordId],
    );
    res.send({ success: true, data: rows.map(mapFileRow) });
  } catch (error) {
    if (error?.isBiz) {
      fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
      return;
    }
    console.error('[record-files] list failed:', error);
    fail(res, '查询附件列表失败', '500');
  }
});

/** 上传业务记录附件 POST /api/record-files/upload（multipart） */
router.post('/upload', async (req, res) => {
  let settings = null;
  const tempPaths = [];
  const finalPaths = [];
  let committed = false;

  try {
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
    const biz = typeof body.biz === 'string' ? body.biz.trim() : '';
    if (!RECORD_BIZ_CONFIG[biz]) {
      throw bizError('业务类型不合法');
    }
    const recordId = parseId(body.record_id);
    if (!recordId) {
      throw bizError('缺少业务记录ID');
    }
    await assertBizPermission(req.currentUser, biz, 'edit');
    const host = await resolveAttachmentHost(biz, recordId);
    assertFileScope(req.currentUser, host.orgId);

    let remarks = null;
    if (
      body.remarks !== undefined &&
      body.remarks !== null &&
      String(body.remarks).trim() !== ''
    ) {
      remarks = String(body.remarks).trim();
      if (remarks.length > 500) {
        throw bizError('备注不能超过 500 个字符');
      }
    }

    const mod = await queryOne(
      'SELECT file_module, dir_suffix FROM file_modules WHERE file_module = ? LIMIT 1',
      [host.fileModule],
    );
    if (!mod) {
      throw bizError('文件模块不存在');
    }
    const dirSuffix =
      String(mod.dir_suffix || 'other').replace(/[^a-zA-Z0-9_-]/g, '') ||
      'other';

    const now = new Date();
    const yyyymm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const baseDirs = [`org_${host.orgId}`, `main_${host.mainContractId}`];
    if (host.subContractId !== null) {
      baseDirs.push(`sub_${host.subContractId}`);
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
      if (!absPath) {
        throw bizError('文件存储路径不合法');
      }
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
           VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NOW(), NOW())`,
          [
            host.orgId,
            host.fileModule,
            recordId,
            host.mainContractId,
            host.subContractId,
            item.origName,
            item.size,
            item.ext,
            item.relPath,
            remarks,
            req.currentUser.id,
          ],
        );
        const id = result.insertId;
        const inserted = await fetchFileRow(conn, id);
        await writeOpLog(conn, {
          orgId: host.orgId,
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
    console.error('[record-files] upload failed:', error);
    fail(res, '上传附件失败', '500');
  }
});

/** 编辑附件资料类型/备注 PATCH /api/record-files/:id */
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
    const biz = FILE_MODULE_TO_BIZ[existing.file_module];
    if (!biz) {
      await conn.rollback();
      fail(res, '该文件不属于业务单据附件', '403');
      return;
    }
    try {
      await assertBizPermission(req.currentUser, biz, 'edit');
      assertFileScope(req.currentUser, existing.org_id);
    } catch (error) {
      await conn.rollback();
      if (error?.isBiz) {
        fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
        return;
      }
      throw error;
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
      const current = await fetchFileRow(conn, id);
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
    const updated = await fetchFileRow(conn, id);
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
      fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
      return;
    }
    console.error('[record-files] update failed:', error);
    fail(res, '更新附件信息失败', '500');
  } finally {
    if (conn) conn.release();
  }
});

/** 删除附件 DELETE /api/record-files/:id?version=x */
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
    const biz = FILE_MODULE_TO_BIZ[existing.file_module];
    if (!biz) {
      await conn.rollback();
      fail(res, '该文件不属于业务单据附件', '403');
      return;
    }
    try {
      await assertBizPermission(req.currentUser, biz, 'edit');
      assertFileScope(req.currentUser, existing.org_id);
    } catch (error) {
      await conn.rollback();
      if (error?.isBiz) {
        fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
        return;
      }
      throw error;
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
      fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
      return;
    }
    console.error('[record-files] delete failed:', error);
    fail(res, '删除附件失败', '500');
    return;
  } finally {
    if (conn) conn.release();
  }

  try {
    const settings = await loadUploadSettings();
    const absPath = resolvePhysicalPath(settings.uploadRoot, physicalToRemove);
    if (absPath) {
      fs.promises.unlink(absPath).catch((error) => {
        if (error?.code !== 'ENOENT') {
          console.warn(
            '[record-files] 清理物理文件失败:',
            absPath,
            error.message,
          );
        }
      });
    }
  } catch (error) {
    console.warn('[record-files] 解析物理文件路径失败:', error.message);
  }

  res.send({ success: true, data: {} });
});

/** 预览/下载共用处理 */
async function sendRecordFile(req, res, id, download) {
  const fileId = parseId(id);
  if (!fileId) {
    fail(res, '文件ID无效', '400', 400);
    return;
  }
  const { file } = await loadRecordFile(req.currentUser, fileId, 'view');
  const settings = await loadUploadSettings();
  const absPath = resolvePhysicalPath(settings.uploadRoot, file.file_path);
  if (!absPath || !fs.existsSync(absPath)) {
    fail(res, '物理文件丢失，请联系管理员', '404', 404);
    return;
  }
  const ext = (file.file_type || extOf(file.orig_filename)).toLowerCase();
  res.status(200);
  res.setHeader(
    'Content-Type',
    download ? 'application/octet-stream' : contentTypeOf(ext),
  );
  res.setHeader(
    'Content-Disposition',
    contentDisposition(download ? 'attachment' : 'inline', file.orig_filename),
  );
  res.setHeader('Content-Length', String(fs.statSync(absPath).size));
  res.setHeader('Cache-Control', download ? 'no-store' : 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const stream = fs.createReadStream(absPath);
  stream.on('error', (error) => {
    console.error('[record-files] stream failed:', error);
    if (!res.headersSent) {
      fail(res, '读取文件失败', '500', 500);
    } else {
      res.destroy(error);
    }
  });
  stream.pipe(res);
}

/** 预览 GET /api/record-files/:id/preview */
router.get('/:id/preview', async (req, res) => {
  try {
    await sendRecordFile(req, res, req.params.id, false);
  } catch (error) {
    if (error?.isBiz) {
      if (!res.headersSent) {
        fail(res, error.message, error.errorCode, error.httpStatus ?? 403);
      }
      return;
    }
    console.error('[record-files] preview failed:', error);
    if (!res.headersSent) fail(res, '预览附件失败', '500', 500);
  }
});

/** 下载 GET /api/record-files/:id/download */
router.get('/:id/download', async (req, res) => {
  try {
    await sendRecordFile(req, res, req.params.id, true);
  } catch (error) {
    if (error?.isBiz) {
      if (!res.headersSent) {
        fail(res, error.message, error.errorCode, error.httpStatus ?? 403);
      }
      return;
    }
    console.error('[record-files] download failed:', error);
    if (!res.headersSent) fail(res, '下载附件失败', '500', 500);
  }
});

export default router;
