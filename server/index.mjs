import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
  SESSION_MAX_AGE_MS,
} from './constants/session.mjs';
import { pool } from './db.mjs';
import accountRouter from './routes/account.mjs';
import appSettingsRouter from './routes/appSettings.mjs';
import authRouter from './routes/auth.mjs';
import bankAccountsRouter from './routes/bankAccounts.mjs';
import bondDetailRouter from './routes/bondDetail.mjs';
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
import { MySqlSessionStore } from './sessionStore.mjs';

const app = express();
const PORT = Number(process.env.API_PORT || 3050);
const IS_PROD = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
if (IS_PROD) {
  // 生产环境通常位于 HTTPS 反向代理后，信任一层代理以识别 HTTPS（secure Cookie 依赖 req.secure）
  app.set('trust proxy', 1);
}
// 业务写接口均为 JSON，限制请求体体积挡住超大包；附件与 OCR 走 multipart 不受此限
app.use(express.json({ limit: '2mb' }));

// 生产环境必须显式配置会话密钥，禁止静默降级到本地开发默认值
const sessionSecret = process.env.SESSION_SECRET;
if (IS_PROD && !sessionSecret) {
  console.error('[server] 启动失败：生产环境必须设置 SESSION_SECRET');
  process.exit(1);
}

// 会话持久化到 MySQL（sessions 表），支持多进程与重启后保持登录态
app.use(
  session({
    name: SESSION_COOKIE_NAME,
    secret: sessionSecret || 'wtu-local-dev-secret',
    store: new MySqlSessionStore(),
    resave: false,
    saveUninitialized: false,
    // 空闲超时：每次响应刷新会话与 Cookie 有效期（连续 8 小时无操作才过期）；绝对上限在会话校验中检查
    rolling: true,
    cookie: {
      ...SESSION_COOKIE_OPTIONS,
      maxAge: SESSION_MAX_AGE_MS,
    },
  }),
);

/** 健康检查：免鉴权，仅暴露存活与数据库连通状态，不返回库名/主机/表数/用户数 */
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.send({ success: true, data: { status: 'ok', db: 'up' } });
  } catch (error) {
    console.error('[health] database error:', error);
    res.status(500).send({
      success: false,
      data: { status: 'degraded', db: 'down' },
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
// 担保详情/日志与登记/退还/续保流程先行挂载，其余路径交回通用 CRUD
app.use('/api/bond', bondDetailRouter);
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

app.use((error, _req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  // express.json 请求体超限（entity.too.large）
  if (error?.type === 'entity.too.large') {
    res.status(413).send({
      success: false,
      data: null,
      errorCode: '413',
      errorMessage: '请求体过大',
    });
    return;
  }
  // express.json 非法 JSON 请求体（entity.parse.failed）
  if (
    error?.type === 'entity.parse.failed' ||
    (error instanceof SyntaxError && Number(error.status) === 400)
  ) {
    res.status(400).send({
      success: false,
      data: null,
      errorCode: '400',
      errorMessage: '请求体不是合法的 JSON',
    });
    return;
  }
  console.error('[server] unhandled error:', error);
  res.status(500).send({
    success: false,
    data: null,
    errorCode: '500',
    errorMessage: '服务器内部错误',
  });
});

const DB_RETRY_LIMIT = 3;
const DB_RETRY_DELAY_MS = 500;

/** 启动前探活数据库，失败重试若干次（规避 DB 稍慢于进程启动的场景） */
async function ensureDatabase() {
  for (let attempt = 1; attempt <= DB_RETRY_LIMIT; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      console.log(
        `[server] MySQL connected: ${process.env.DB_USER}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`,
      );
      return true;
    } catch (error) {
      console.error(
        `[server] MySQL connection failed (${attempt}/${DB_RETRY_LIMIT}):`,
        error.message,
      );
      if (attempt < DB_RETRY_LIMIT) {
        await new Promise((resolve) => setTimeout(resolve, DB_RETRY_DELAY_MS));
      }
    }
  }
  return false;
}

/** 优雅退出：停止接收新请求后关闭连接池，超时则强制结束 */
function attachShutdown(server) {
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`[server] received ${signal}, shutting down...`);
    server.close(() => {
      pool
        .end()
        .catch((error) => {
          console.error('[server] failed to close database pool:', error);
        })
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

async function start() {
  // 连不上库就快速失败，不带着空连接池对外提供服务
  if (!(await ensureDatabase())) {
    console.error('[server] 启动失败：数据库不可用');
    process.exit(1);
  }
  const server = app.listen(PORT, () => {
    console.log(`[server] API listening on http://localhost:${PORT}`);
  });
  attachShutdown(server);
}

start();
