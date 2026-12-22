import 'dotenv/config';
import { SESSION_COOKIE_NAME } from '../server/constants/session.mjs';

/**
 * 核心接口只读冒烟测试：
 * - 仅调用 GET 只读接口；登录接口用于获取会话 Cookie（服务端会更新 last_login_at）
 * - 服务地址取 SMOKE_BASE_URL，缺省按 server/index.mjs 的默认端口 3050
 * - 凭证：SMOKE_TOKEN（作为会话 Cookie，支持 "wtu.sid=xxx" 或完整 Cookie 串）
 *   或 SMOKE_USER / SMOKE_PASSWORD（调用 /api/login/account 登录）
 * - 校验 HTTP 状态码、响应体为合法 JSON、关键字段结构；任一失败退出码 1
 */

const BASE_URL = (
  process.env.SMOKE_BASE_URL ||
  `http://localhost:${Number(process.env.API_PORT || 3050)}`
).replace(/\/+$/, '');

const REQUEST_TIMEOUT_MS = 10_000;
const PAGE_QUERY = '?current=1&pageSize=5';

let cookieHeader = '';
const results = [];

function normalizeTokenCookie(token) {
  const value = String(token ?? '').trim();
  if (!value) return '';
  // 传入完整 Cookie 串或 "wtu.sid=xxx" 时直接使用
  if (value.includes('=')) return value;
  return `${SESSION_COOKIE_NAME}=${value}`;
}

function extractSessionCookie(response) {
  const cookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean);
  for (const raw of cookies) {
    const firstPart = String(raw).split(';')[0].trim();
    if (firstPart.startsWith(`${SESSION_COOKIE_NAME}=`)) {
      return firstPart;
    }
  }
  return '';
}

function validateHealthBody(body) {
  if (!body || typeof body !== 'object') return '响应体不是 JSON 对象';
  if (body.success !== true) return 'success 不为 true';
  if (body.data?.status !== 'ok') return 'data.status 不为 ok';
  if (body.data?.db !== 'up') return 'data.db 不为 up';
  return null;
}

function validateCurrentUserBody(body) {
  if (!body || typeof body !== 'object') return '响应体不是 JSON 对象';
  if (body.success !== true) {
    return `success 不为 true（errorMessage=${body.errorMessage ?? '无'}）`;
  }
  const data = body.data;
  if (!data || typeof data !== 'object') return 'data 不是对象';
  if (typeof data.userid !== 'string' && typeof data.userid !== 'number') {
    return 'data.userid 缺失';
  }
  if (typeof data.name !== 'string') return 'data.name 缺失';
  if (!Array.isArray(data.permissions)) return 'data.permissions 不是数组';
  return null;
}

function validateListBody(body) {
  if (!body || typeof body !== 'object') return '响应体不是 JSON 对象';
  if (body.success !== true) {
    return `success 不为 true（errorMessage=${body.errorMessage ?? '无'}）`;
  }
  if (!Array.isArray(body.data)) return 'data 不是数组';
  if (typeof body.total !== 'number' || !Number.isFinite(body.total)) {
    return 'total 不是数字';
  }
  if (body.data.length > 0 && body.data[0]?.id === undefined) {
    return '列表首行缺少 id 字段';
  }
  return null;
}

function recordResult(
  name,
  method,
  path,
  { status, durationMs, error, detail },
) {
  results.push({
    name,
    method,
    path,
    status,
    durationMs,
    passed: !error && !detail,
    message: error || detail || '',
  });
}

/** 发起一次请求并校验状态码 / JSON / 关键字段；不会抛出异常 */
async function runCheck(name, { method = 'GET', path, auth = true, validate }) {
  const startedAt = Date.now();
  let status = null;
  let error = null;
  let detail = null;

  try {
    const headers = {};
    if (auth && cookieHeader) headers.Cookie = cookieHeader;
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    status = response.status;
    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }

    if (status !== 200) {
      error = `HTTP 状态码应为 200，实际 ${status}`;
    } else if (body === null) {
      error = '响应体不是合法 JSON';
    } else {
      detail = validate(body);
    }
  } catch (fetchError) {
    error = `请求异常：${fetchError.message}`;
  }

  const durationMs = Date.now() - startedAt;
  recordResult(name, method, path, { status, durationMs, error, detail });
  console.log(
    `[${!error && !detail ? 'PASS' : 'FAIL'}] ${String(results.length).padStart(2, '0')} ${name} (${method} ${path}) - HTTP ${status ?? '-'} - ${durationMs}ms`,
  );
  if (error || detail) {
    console.log(`       原因: ${error || detail}`);
  }
}

async function setupAuth() {
  const token = normalizeTokenCookie(process.env.SMOKE_TOKEN);
  if (token) {
    cookieHeader = token;
    console.log('[smoke] 凭证方式: SMOKE_TOKEN（会话 Cookie）');
    return;
  }

  const username = process.env.SMOKE_USER;
  const password = process.env.SMOKE_PASSWORD;
  if (username && password) {
    console.log(`[smoke] 凭证方式: SMOKE_USER=${username} 账号登录`);
  } else {
    console.log(
      '[smoke] 凭证方式: 未提供（请设置 SMOKE_TOKEN 或 SMOKE_USER / SMOKE_PASSWORD，受保护接口将失败）',
    );
    results.push({
      name: '认证凭证',
      method: '-',
      path: '-',
      status: null,
      durationMs: 0,
      passed: false,
      message: '未提供 SMOKE_TOKEN 或 SMOKE_USER / SMOKE_PASSWORD',
    });
    console.log(
      '[FAIL] 认证凭证 - 未提供 SMOKE_TOKEN 或 SMOKE_USER / SMOKE_PASSWORD',
    );
    return;
  }

  const startedAt = Date.now();
  const path = '/api/login/account';
  let status = null;
  let error = null;
  let detail = null;

  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, type: 'account' }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    status = response.status;
    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }

    if (status !== 200) {
      error = `HTTP 状态码应为 200，实际 ${status}`;
    } else if (body === null) {
      error = '响应体不是合法 JSON';
    } else if (body.status !== 'ok') {
      detail = `登录失败（status=${body.status ?? '无'}，currentAuthority=${body.currentAuthority ?? '无'}），请检查 SMOKE_USER / SMOKE_PASSWORD`;
    } else {
      cookieHeader = extractSessionCookie(response);
      if (!cookieHeader) {
        detail = '登录成功但未返回会话 Cookie';
      }
    }
  } catch (fetchError) {
    error = `请求异常：${fetchError.message}`;
  }

  const durationMs = Date.now() - startedAt;
  recordResult('账号登录', 'POST', path, {
    status,
    durationMs,
    error,
    detail,
  });
  console.log(
    `[${!error && !detail ? 'PASS' : 'FAIL'}] ${String(results.length).padStart(2, '0')} 账号登录 (POST ${path}) - HTTP ${status ?? '-'} - ${durationMs}ms`,
  );
  if (error || detail) {
    console.log(`       原因: ${error || detail}`);
  }
}

async function main() {
  console.log(`[smoke] 目标服务: ${BASE_URL}`);
  console.log(`[smoke] 请求超时: ${REQUEST_TIMEOUT_MS}ms`);

  // 健康检查免鉴权，先于登录执行
  await runCheck('健康检查', {
    path: '/api/health',
    auth: false,
    validate: validateHealthBody,
  });

  await setupAuth();

  // 登录状态校验
  await runCheck('登录状态校验', {
    path: '/api/currentUser',
    validate: validateCurrentUserBody,
  });

  // 核心业务列表（只读）
  const listChecks = [
    ['主合同列表', '/api/main'],
    ['分包合同列表', '/api/sub'],
    ['担保列表', '/api/bond'],
    ['收款列表', '/api/receive'],
    ['付款列表', '/api/pay'],
    ['文件列表', '/api/files'],
    ['操作日志列表（需管理员）', '/api/logs'],
  ];

  for (const [name, basePath] of listChecks) {
    await runCheck(name, {
      path: `${basePath}${PAGE_QUERY}`,
      validate: validateListBody,
    });
  }

  const passed = results.filter((item) => item.passed).length;
  const failed = results.length - passed;
  console.log(
    `\n[smoke] 汇总: 通过 ${passed} / 失败 ${failed} / 共 ${results.length}`,
  );

  if (failed > 0) {
    console.log('[smoke] 失败项:');
    for (const item of results.filter((entry) => !entry.passed)) {
      console.log(
        `  - ${item.name} (${item.method} ${item.path}): ${item.message}`,
      );
    }
  }

  return failed > 0 ? 1 : 0;
}

process.exitCode = await main();
