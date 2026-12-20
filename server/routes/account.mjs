import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import multer from 'multer';
import { pool, queryOne } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { loadUploadSettings } from '../utils/fileSettings.mjs';
import { writeOpLog } from '../utils/opLog.mjs';

const router = Router();
router.use(requireAuth);

const AVATAR_EXT_SET = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_CONTENT_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

/** 业务错误统一格式（JSON 接口默认 HTTP 200 + success:false） */
function fail(res, errorMessage, errorCode = '400') {
  res.send({
    success: false,
    data: null,
    errorCode,
    errorMessage,
  });
}

function bizError(errorMessage, errorCode = '400') {
  const error = new Error(errorMessage);
  error.isBiz = true;
  error.errorCode = errorCode;
  return error;
}

function extOf(filename) {
  return path
    .extname(String(filename ?? ''))
    .toLowerCase()
    .slice(1);
}

/** 解析物理文件绝对路径，禁止越出上传根目录 */
function resolvePhysicalPath(uploadRoot, relativePath) {
  if (!relativePath) return null;
  const root = path.resolve(uploadRoot);
  const abs = path.resolve(root, String(relativePath));
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  return abs;
}

async function unlinkQuiet(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.warn('[account] 删除物理文件失败:', filePath, error.message);
    }
  }
}

/** 修改当前用户密码 PUT /api/account/password */
router.put('/password', async (req, res) => {
  const { oldPassword, newPassword } = req.body ?? {};
  if (typeof oldPassword !== 'string' || oldPassword === '') {
    fail(res, '请输入当前密码');
    return;
  }
  if (typeof newPassword !== 'string' || newPassword === '') {
    fail(res, '请输入新密码');
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 50) {
    fail(res, '新密码长度需为 6-50 位');
    return;
  }
  if (newPassword === oldPassword) {
    fail(res, '新密码不能与当前密码相同');
    return;
  }

  let conn;
  try {
    const user = await queryOne(
      'SELECT id, username, password FROM users WHERE id = ? LIMIT 1',
      [req.currentUser.id],
    );
    if (!user) {
      fail(res, '用户不存在', '404');
      return;
    }
    const matched = await bcrypt.compare(oldPassword, user.password);
    if (!matched) {
      fail(res, '当前密码不正确');
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    conn = await pool.getConnection();
    await conn.beginTransaction();
    await conn.query(
      `UPDATE users
       SET password = ?, token_version = token_version + 1, version = version + 1, updated_at = NOW()
       WHERE id = ?`,
      [passwordHash, user.id],
    );
    await writeOpLog(conn, {
      module: 'user',
      recordId: user.id,
      recordLabel: user.username,
      action: 'update',
      operator: req.currentUser,
      // 修改密码：仅保留脱敏审计，不落明文与 hash
      changes: { password: { from: '***', to: '已修改' } },
    });
    await conn.commit();
    res.send({ success: true, data: {} });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('[account] change password failed:', error);
    fail(res, '修改密码失败', '500');
  } finally {
    if (conn) conn.release();
  }
});

/** 上传/更换当前用户头像 POST /api/account/avatar（multipart 字段名 file） */
router.post('/avatar', async (req, res) => {
  let settings;
  let newAbsPath = null;
  try {
    settings = await loadUploadSettings();

    const upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
      fileFilter: (_req, file, cb) => {
        const ext = extOf(file.originalname);
        if (!ext || !AVATAR_EXT_SET.has(ext)) {
          cb(bizError('头像仅支持 JPG、PNG、WebP、GIF 格式'));
          return;
        }
        cb(null, true);
      },
    });

    await new Promise((resolve, reject) => {
      upload.single('file')(req, res, (error) => {
        if (!error) {
          resolve();
          return;
        }
        if (error?.code === 'LIMIT_FILE_SIZE') {
          reject(bizError('头像大小不能超过 2MB'));
          return;
        }
        if (error?.code === 'LIMIT_UNEXPECTED_FILE') {
          reject(bizError('上传文件字段不合法'));
          return;
        }
        reject(error);
      });
    });

    const file = req.file;
    if (!file) {
      fail(res, '请选择头像图片');
      return;
    }

    const ext = extOf(file.originalname);
    const existing = await queryOne(
      'SELECT id, username, avatar FROM users WHERE id = ? LIMIT 1',
      [req.currentUser.id],
    );
    if (!existing) {
      fail(res, '用户不存在', '404');
      return;
    }

    const relPath = `avatars/user_${existing.id}_${Date.now()}_${randomUUID().slice(0, 8)}.${ext}`;
    newAbsPath = resolvePhysicalPath(settings.uploadRoot, relPath);
    if (!newAbsPath) throw bizError('头像存储路径不合法');
    await fs.promises.mkdir(path.dirname(newAbsPath), { recursive: true });
    await fs.promises.writeFile(newAbsPath, file.buffer);

    let oldAbsPath = null;
    let nextVersion = null;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query(
        `UPDATE users SET avatar = ?, version = version + 1, updated_at = NOW() WHERE id = ?`,
        [relPath, existing.id],
      );
      if (result.affectedRows === 0) {
        throw new Error('update avatar affectedRows=0');
      }
      const [[row]] = await conn.query(
        'SELECT version FROM users WHERE id = ? LIMIT 1',
        [existing.id],
      );
      nextVersion = Number(row?.version ?? 0);
      await writeOpLog(conn, {
        module: 'user',
        recordId: existing.id,
        recordLabel: existing.username,
        action: 'update',
        operator: req.currentUser,
        changes: {
          avatar: { from: existing.avatar ?? null, to: relPath },
        },
      });
      await conn.commit();
    } catch (error) {
      await conn.rollback().catch(() => {});
      throw error;
    } finally {
      conn.release();
    }

    newAbsPath = null;
    oldAbsPath = resolvePhysicalPath(settings.uploadRoot, existing.avatar);
    if (oldAbsPath) {
      await unlinkQuiet(oldAbsPath);
    }

    res.send({
      success: true,
      data: { avatar: `/api/account/avatar?v=${nextVersion ?? Date.now()}` },
    });
  } catch (error) {
    if (newAbsPath) {
      await unlinkQuiet(newAbsPath);
    }
    if (error?.isBiz) {
      fail(res, error.message, error.errorCode);
      return;
    }
    console.error('[account] upload avatar failed:', error);
    fail(res, '上传头像失败', '500');
  }
});

/** 读取当前用户头像 GET /api/account/avatar */
router.get('/avatar', async (req, res) => {
  try {
    const user = await queryOne(
      'SELECT avatar FROM users WHERE id = ? LIMIT 1',
      [req.currentUser.id],
    );
    if (!user?.avatar) {
      res.status(404).send({
        success: false,
        data: null,
        errorCode: '404',
        errorMessage: '未设置头像',
      });
      return;
    }
    const settings = await loadUploadSettings();
    const absPath = resolvePhysicalPath(settings.uploadRoot, user.avatar);
    if (!absPath || !fs.existsSync(absPath)) {
      res.status(404).send({
        success: false,
        data: null,
        errorCode: '404',
        errorMessage: '头像文件不存在',
      });
      return;
    }

    const ext = extOf(user.avatar);
    res.status(200);
    res.setHeader(
      'Content-Type',
      AVATAR_CONTENT_TYPES[ext] || 'application/octet-stream',
    );
    res.setHeader('Content-Length', String(fs.statSync(absPath).size));
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const stream = fs.createReadStream(absPath);
    stream.on('error', (error) => {
      console.error('[account] avatar stream failed:', error);
      if (!res.headersSent) {
        fail(res, '读取头像失败', '500');
      } else {
        res.destroy(error);
      }
    });
    stream.pipe(res);
  } catch (error) {
    console.error('[account] get avatar failed:', error);
    if (!res.headersSent) {
      fail(res, '读取头像失败', '500');
    }
  }
});

export default router;
