import 'dotenv/config';
import mysql from 'mysql2/promise';

const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  charset: 'utf8mb4',
});

const rows = [
  [
    'upload_root',
    'uploads',
    'string',
    '文件存储根目录',
    '上传文件的物理根目录（相对项目根目录或绝对路径），file_path 存相对该目录的路径',
    0,
    40,
  ],
  [
    'upload_max_size_mb',
    '100',
    'number',
    '单文件大小上限(MB)',
    '单个上传文件允许的最大体积，默认 100MB',
    0,
    50,
  ],
  [
    'upload_allowed_ext',
    'pdf,jpg,jpeg,png,webp,xls,xlsx,doc,docx,zip',
    'string',
    '允许上传的文件后缀',
    '逗号分隔的白名单后缀（不含点）',
    0,
    60,
  ],
];

for (const r of rows) {
  await conn.query(
    `INSERT INTO sys_settings
      (setting_key, setting_value, value_type, label, description, is_public, sort_order, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, NOW(), NOW())
     ON DUPLICATE KEY UPDATE
       setting_value = VALUES(setting_value),
       value_type = VALUES(value_type),
       label = VALUES(label),
       description = VALUES(description),
       sort_order = VALUES(sort_order)`,
    r,
  );
}
const [res] = await conn.query(
  "SELECT setting_key, setting_value, label, description, sort_order FROM sys_settings WHERE setting_key LIKE 'upload\\_%' ORDER BY sort_order",
);
console.log(res);
await conn.end();
