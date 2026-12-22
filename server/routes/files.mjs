import fs from 'node:fs';
import { ZipArchive } from 'archiver';
import { Router } from 'express';
import { pool, query, queryOne } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { loadUploadSettings } from '../utils/fileSettings.mjs';
import {
  buildUploadBaseDirs,
  cleanupList,
  collectUploadedFiles,
  contentDisposition,
  contentTypeOf,
  createFileDeleteHandler,
  createFileTagPatchHandler,
  extOf,
  FILE_SELECT,
  insertUploadedFiles,
  mapFileRow,
  normalizeDirSuffix,
  prepareUploadedFiles,
  runUploadMiddleware,
  sendFileStream,
} from '../utils/fileStore.mjs';
import { bizError, fail, parseId } from '../utils/http.mjs';
import { escapeLikeKeyword } from '../utils/normalize.mjs';
import { writeOpLog } from '../utils/opLog.mjs';
import { resolvePhysicalPath } from '../utils/paths.mjs';
import {
  getModulePermissions,
  isOrgInScope,
  visibleOrgId,
} from '../utils/permissions.mjs';

const router = Router();
router.use(requireAuth);

const hasOwn = (obj, key) => Object.hasOwn(obj, key);

function parseOptionalId(value) {
  if (value === undefined || value === null || value === '') return null;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : Number.NaN;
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

function archiveSafeName(name) {
  return (
    String(name ?? '')
      // biome-ignore lint/suspicious/noControlCharactersInRegex: 打包文件名需清洗 Windows 保留字符与 C0 控制字符，范围是刻意写法
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
  );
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
      const kw = escapeLikeKeyword(req.query.search);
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
  let finalPaths = [];
  let committed = false;

  try {
    await assertFilePermission(req.currentUser, 'edit');
    settings = await loadUploadSettings();
    await runUploadMiddleware(req, res, settings, { maxFiles: 50 });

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

    const baseDirs = buildUploadBaseDirs(
      main.org_id,
      mainContractId,
      subContractId,
      normalizeDirSuffix(mod.dir_suffix),
    );
    const { prepared, finalPaths: preparedPaths } = await prepareUploadedFiles(
      uploadedFiles,
      settings,
      baseDirs,
    );
    finalPaths = preparedPaths;

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const createdRows = await insertUploadedFiles(
        conn,
        {
          orgId: main.org_id,
          fileModule,
          fileTag,
          recordId,
          mainContractId,
          subContractId,
          operator: req.currentUser,
        },
        prepared,
      );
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
    sendFileStream(res, absPath, {
      contentType: 'application/octet-stream',
      dispositionType: 'attachment',
      filename: row.orig_filename,
      cacheControl: 'no-store',
      streamErrorLabel: '[files] download stream failed:',
    });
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
    sendFileStream(res, absPath, {
      contentType: contentTypeOf(ext),
      dispositionType: 'inline',
      filename: row.orig_filename,
      cacheControl: 'private, no-store',
      streamErrorLabel: '[files] preview stream failed:',
    });
  } catch (error) {
    if (error?.isBiz) {
      if (!res.headersSent) fail(res, error.message, error.errorCode, 403);
      return;
    }
    console.error('[files] preview failed:', error);
    if (!res.headersSent) fail(res, '预览文件失败', '500', 500);
  }
});

/** 修改资料类型 PATCH /api/files/:id（version 乐观锁 + op_logs 同事务） */
router.patch(
  '/:id',
  createFileTagPatchHandler({
    authorize: async (req, existing) => {
      await assertFilePermission(req.currentUser, 'edit');
      if (visibleOrgId(req.currentUser) !== null) {
        assertScope(req.currentUser, existing.org_id);
      }
    },
    failMessage: '更新文件信息失败',
    logPrefix: '[files]',
  }),
);

/** 删除文件 DELETE /api/files/:id?version=x（事务提交后再异步清理物理文件） */
router.delete(
  '/:id',
  createFileDeleteHandler({
    authorize: async (req, existing) => {
      await assertFilePermission(req.currentUser, 'edit');
      if (visibleOrgId(req.currentUser) !== null) {
        assertScope(req.currentUser, existing.org_id);
      }
    },
    failMessage: '删除文件失败',
    logPrefix: '[files]',
  }),
);

export default router;
