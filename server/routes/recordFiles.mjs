import fs from 'node:fs';
import { Router } from 'express';
import { pool, query, queryOne } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  assertBizPermission,
  FILE_MODULE_TO_BIZ,
  RECORD_BIZ_CONFIG,
  resolveAttachmentHost,
} from '../utils/attachmentHost.mjs';
import { loadUploadSettings } from '../utils/fileSettings.mjs';
import {
  buildUploadBaseDirs,
  cleanupList,
  collectUploadedFiles,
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
import { resolvePhysicalPath } from '../utils/paths.mjs';
import { isOrgInScope } from '../utils/permissions.mjs';

const router = Router();
router.use(requireAuth);

function assertFileScope(user, orgId) {
  if (!isOrgInScope(user, orgId)) {
    throw bizError('无权访问该记录的附件', '403', 403);
  }
}

/** 加载文件并校验其所属业务模块权限与组织范围 */
async function loadRecordFile(user, id, action) {
  const file = await queryOne('SELECT * FROM files WHERE id = ? LIMIT 1', [id]);
  if (!file) {
    throw bizError('文件不存在或已被删除', '404', 404);
  }
  const biz = FILE_MODULE_TO_BIZ[file.file_module];
  if (!biz) {
    throw bizError('该文件不属于业务单据附件', '403', 403);
  }
  await assertBizPermission(user, biz, action);
  assertFileScope(user, file.org_id);
  return { file, biz };
}

/** 校验当前用户对记录附件的编辑权限（PATCH/DELETE 共用） */
async function authorizeRecordFileEdit(req, existing) {
  const biz = FILE_MODULE_TO_BIZ[existing.file_module];
  if (!biz) {
    throw bizError('该文件不属于业务单据附件', '403');
  }
  await assertBizPermission(req.currentUser, biz, 'edit');
  assertFileScope(req.currentUser, existing.org_id);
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
  let finalPaths = [];
  let committed = false;

  try {
    settings = await loadUploadSettings();
    await runUploadMiddleware(req, res, settings, { maxFiles: 20 });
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

    const mod = await queryOne(
      'SELECT file_module, dir_suffix FROM file_modules WHERE file_module = ? LIMIT 1',
      [host.fileModule],
    );
    if (!mod) {
      throw bizError('文件模块不存在');
    }
    const baseDirs = buildUploadBaseDirs(
      host.orgId,
      host.mainContractId,
      host.subContractId,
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
          orgId: host.orgId,
          fileModule: host.fileModule,
          fileTag: null,
          recordId,
          mainContractId: host.mainContractId,
          subContractId: host.subContractId,
          operator: req.currentUser,
          snapshotIncludesVersion: true,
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
    console.error('[record-files] upload failed:', error);
    fail(res, '上传附件失败', '500');
  }
});

/** 编辑附件资料类型 PATCH /api/record-files/:id */
router.patch(
  '/:id',
  createFileTagPatchHandler({
    authorize: authorizeRecordFileEdit,
    failMessage: '更新附件信息失败',
    logPrefix: '[record-files]',
  }),
);

/** 删除附件 DELETE /api/record-files/:id?version=x */
router.delete(
  '/:id',
  createFileDeleteHandler({
    authorize: authorizeRecordFileEdit,
    failMessage: '删除附件失败',
    logPrefix: '[record-files]',
    snapshotIncludesVersion: true,
  }),
);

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
  sendFileStream(res, absPath, {
    contentType: download ? 'application/octet-stream' : contentTypeOf(ext),
    dispositionType: download ? 'attachment' : 'inline',
    filename: file.orig_filename,
    cacheControl: download ? 'no-store' : 'private, no-store',
    streamErrorLabel: '[record-files] stream failed:',
  });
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
