import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.mjs';
import {
  loadOcrSettings,
  OCR_EXT_SET,
  recognizeInvoice,
} from '../utils/ocr.mjs';
import { getModulePermissions, MODULE_LABELS } from '../utils/permissions.mjs';

const router = Router();
router.use(requireAuth);

const MAX_OCR_FILE_BYTES = 8 * 1024 * 1024;

function extOf(filename) {
  return path
    .extname(String(filename ?? ''))
    .toLowerCase()
    .slice(1);
}

function fail(res, errorMessage, errorCode = '400', httpStatus = 200) {
  res.status(httpStatus).send({
    success: false,
    data: null,
    errorCode,
    errorMessage,
  });
}

function bizError(message, errorCode = '400', httpStatus = 200) {
  const error = new Error(message);
  error.isBiz = true;
  error.errorCode = errorCode;
  error.httpStatus = httpStatus;
  return error;
}

/** 内存接收单个识别文件（不落盘） */
async function runOcrUpload(req, res) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_OCR_FILE_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
      const ext = extOf(file.originalname);
      if (!OCR_EXT_SET.has(ext)) {
        cb(bizError('仅支持 jpg/jpeg/png/bmp 图片、PDF 或 OFD 发票文件'));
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
        reject(bizError('文件过大，发票识别要求文件不超过 8MB'));
        return;
      }
      if (
        error?.code === 'LIMIT_UNEXPECTED_FILE' ||
        error?.code === 'LIMIT_FILE_COUNT'
      ) {
        reject(bizError('一次只能识别一个发票文件'));
        return;
      }
      reject(error);
    });
  });
}

/** OCR 是否启用 GET /api/ocr/status（仅返回开关，不暴露密钥） */
router.get('/status', async (_req, res) => {
  try {
    const settings = await loadOcrSettings();
    res.send({ success: true, data: { enabled: settings.enabled } });
  } catch (error) {
    console.error('[ocr] status failed:', error);
    res.send({ success: true, data: { enabled: false } });
  }
});

/** 发票识别 POST /api/ocr/invoice（multipart: file + biz=in|out） */
router.post('/invoice', async (req, res) => {
  try {
    const settings = await loadOcrSettings();
    if (!settings.enabled) {
      throw bizError(
        '发票识别未开启，请先在系统设置中启用并配置识别凭据',
        'OCR_DISABLED',
      );
    }
    await runOcrUpload(req, res);
    if (!req.file || req.file.size <= 0) {
      throw bizError('请选择要识别的发票文件');
    }
    const ext = extOf(req.file.originalname);
    if (!OCR_EXT_SET.has(ext)) {
      throw bizError('仅支持 jpg/jpeg/png/bmp 图片、PDF 或 OFD 发票文件');
    }
    const biz = String(req.body?.biz ?? '').trim();
    if (biz !== 'in' && biz !== 'out') {
      throw bizError('发票类型不合法');
    }
    const perms = await getModulePermissions(req.currentUser, biz);
    if (!perms.canEdit) {
      const label = MODULE_LABELS.get(biz) || biz;
      throw bizError(`没有「${label}」的编辑权限`, '403', 403);
    }
    const data = await recognizeInvoice({
      buffer: req.file.buffer,
      ext,
    });
    res.send({ success: true, data });
  } catch (error) {
    if (error?.isBiz) {
      fail(res, error.message, error.errorCode, error.httpStatus ?? 200);
      return;
    }
    console.error('[ocr] invoice recognize failed:', error);
    fail(res, '发票识别失败，请稍后重试', '500');
  }
});

export default router;
