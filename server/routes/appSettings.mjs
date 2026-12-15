import { Router } from 'express';
import { query } from '../db.mjs';

const router = Router();

/** 允许登录前后读取的系统基础信息（对应 sys_settings.is_public = 1） */
const PUBLIC_SETTING_KEYS = ['system_name', 'system_logo'];

/** GET /api/app-settings/public —— 供登录页与主布局展示系统名称、Logo */
router.get('/public', async (_req, res) => {
  try {
    const rows = await query(
      `SELECT setting_key, setting_value FROM sys_settings
       WHERE is_public = 1
         AND setting_key IN ('system_name', 'system_logo')`,
    );
    const map = new Map(
      rows.map((row) => [row.setting_key, row.setting_value ?? null]),
    );
    const data = {};
    for (const key of PUBLIC_SETTING_KEYS) {
      data[key] = map.get(key) ?? null;
    }
    res.send({ success: true, data });
  } catch (error) {
    console.error('[app-settings] public failed:', error);
    res.send({
      success: false,
      data: null,
      errorCode: '500',
      errorMessage: '获取系统设置失败',
    });
  }
});

export default router;
