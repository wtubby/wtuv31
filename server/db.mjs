import 'dotenv/config';
import mysql from 'mysql2/promise';

/**
 * MySQL 连接池。连接参数来自项目根目录 .env。
 * dateStrings: 让 DATE/DATETIME 以字符串返回，避免时区偏移直接透传给前端。
 */
export const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true,
  charset: 'utf8mb4',
});

/** 执行查询并直接返回结果行 */
export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

/** 执行查询并只返回第一行 */
export async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0];
}
