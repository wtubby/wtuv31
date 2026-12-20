import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import { pool } from './db.mjs';
import accountRouter from './routes/account.mjs';
import appSettingsRouter from './routes/appSettings.mjs';
import authRouter from './routes/auth.mjs';
import bankAccountsRouter from './routes/bankAccounts.mjs';
import { registerBusinessRoutes } from './routes/business.mjs';
import {
  paymentDetailRouter,
  receiptDetailRouter,
} from './routes/cashDetail.mjs';
import {
  mainContractDetailRouter,
  subContractDetailRouter,
} from './routes/contractDetail.mjs';
import filesRouter from './routes/files.mjs';
import {
  inInvoiceDetailRouter,
  outInvoiceDetailRouter,
} from './routes/invoiceDetail.mjs';
import logsRouter from './routes/logs.mjs';
import ocrRouter from './routes/ocr.mjs';
import optionsRouter from './routes/options.mjs';
import recordFilesRouter from './routes/recordFiles.mjs';
import usersRouter from './routes/users.mjs';

const app = express();
const PORT = Number(process.env.API_PORT || 3050);

app.disable('x-powered-by');
app.use(express.json());

// 本地开发使用的内存 session；生产环境需替换为 Redis / MySQL store
app.use(
  session({
    name: 'wtu.sid',
    secret: process.env.SESSION_SECRET || 'wtu-local-dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 8,
    },
  }),
);

/** 健康检查：同时验证数据库连通性 */
app.get('/api/health', async (_req, res) => {
  try {
    const [[{ tables }]] = await pool.query(
      'SELECT COUNT(*) AS tables FROM information_schema.tables WHERE table_schema = ?',
      [process.env.DB_NAME],
    );
    const [[{ users }]] = await pool.query(
      'SELECT COUNT(*) AS users FROM users',
    );
    res.send({
      success: true,
      data: {
        database: process.env.DB_NAME,
        host: `${process.env.DB_HOST}:${process.env.DB_PORT}`,
        tables,
        users,
      },
    });
  } catch (error) {
    console.error('[health] database error:', error);
    res.status(500).send({
      success: false,
      data: null,
      errorCode: '500',
      errorMessage: '数据库连接失败',
    });
  }
});

app.use('/api', authRouter);
app.use('/api/account', accountRouter);
app.use('/api/app-settings', appSettingsRouter);
app.use('/api/users', usersRouter);
app.use('/api/options', optionsRouter);
app.use('/api/logs', logsRouter);
app.use('/api/bank-accounts', bankAccountsRouter);
app.use('/api/files', filesRouter);
app.use('/api/record-files', recordFilesRouter);
app.use('/api/ocr', ocrRouter);
app.use('/api/main', mainContractDetailRouter);
app.use('/api/sub', subContractDetailRouter);
app.use('/api/out', outInvoiceDetailRouter);
app.use('/api/in', inInvoiceDetailRouter);
app.use('/api/receive', receiptDetailRouter);
app.use('/api/pay', paymentDetailRouter);
registerBusinessRoutes(app);

// 未实现的接口统一返回 JSON，避免前端拿到 HTML
app.use('/api', (_req, res) => {
  res.status(404).send({
    success: false,
    data: null,
    errorCode: '404',
    errorMessage: '接口不存在',
  });
});

app.use((error, _req, res, _next) => {
  console.error('[server] unhandled error:', error);
  res.status(500).send({
    success: false,
    data: null,
    errorCode: '500',
    errorMessage: '服务器内部错误',
  });
});

async function start() {
  try {
    await pool.query('SELECT 1');
    console.log(
      `[server] MySQL connected: ${process.env.DB_USER}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`,
    );
  } catch (error) {
    console.error('[server] MySQL connection failed:', error.message);
  }
  app.listen(PORT, () => {
    console.log(`[server] API listening on http://localhost:${PORT}`);
  });
}

start();
