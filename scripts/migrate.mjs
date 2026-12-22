import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, query, queryOne } from '../server/db.mjs';

/**
 * 数据库迁移执行器：
 * - 扫描 scripts/sql/*.sql，按文件名（YYYYMMDD-*.sql）字典序升序执行
 * - schema_migrations 记录已执行文件与 sha256 校验和（统一 LF 后计算）
 * - --dry-run  仅输出 已执行 / 待执行 / 校验和变化警告，不执行 SQL、不写表
 * - --baseline 将现有 SQL 直接标记为已执行（不运行 SQL），用于已有库首次接入
 * - 无参数     事务内逐个执行未跑过的 SQL，成功后写入 schema_migrations
 *
 * 数据库连接复用 server/db.mjs（dotenv 从当前工作目录加载 .env，请在项目根目录运行）。
 */

const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const SQL_DIR = path.join(ROOT_DIR, 'scripts', 'sql');

const CREATE_MIGRATIONS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS schema_migrations (
  filename VARCHAR(255) NOT NULL PRIMARY KEY,
  checksum VARCHAR(64) NOT NULL,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
)`;

const DB_TARGET = `${process.env.DB_USER}@${process.env.DB_HOST || '127.0.0.1'}:${process.env.DB_PORT || 3306}/${process.env.DB_NAME}`;

/** 列出 scripts/sql 下的全部 SQL 文件并按文件名升序排列 */
function listSqlFiles() {
  if (!fs.existsSync(SQL_DIR)) {
    throw new Error(`SQL 目录不存在：${SQL_DIR}`);
  }
  return fs
    .readdirSync(SQL_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.sql$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/** 校验和：换行统一为 LF，避免行尾符差异造成的误报 */
function checksumOf(content) {
  const normalized = content.replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * 拆分 SQL 文件为单条语句：
 * 处理单/双引号与反引号字符串、反斜杠转义、-- / # 行注释与块注释，
 * 避免字符串或注释中的分号被误切。
 */
function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let state = 'normal';
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (state === 'line-comment') {
      if (ch === '\n') {
        state = 'normal';
        current += '\n';
      }
      i += 1;
      continue;
    }

    if (state === 'block-comment') {
      if (ch === '*' && next === '/') {
        state = 'normal';
        current += ' ';
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    if (state === 'single' || state === 'double' || state === 'backtick') {
      current += ch;
      const quote = state === 'single' ? "'" : state === 'double' ? '"' : '`';
      if (ch === '\\' && state !== 'backtick' && i + 1 < sql.length) {
        current += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        if (next === quote) {
          current += next;
          i += 2;
          continue;
        }
        state = 'normal';
      }
      i += 1;
      continue;
    }

    if (
      ch === '-' &&
      next === '-' &&
      (i + 2 >= sql.length || /\s/.test(sql[i + 2]))
    ) {
      state = 'line-comment';
      i += 2;
      continue;
    }
    if (ch === '#') {
      state = 'line-comment';
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      state = 'block-comment';
      i += 2;
      continue;
    }
    if (ch === "'") {
      state = 'single';
      current += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      state = 'double';
      current += ch;
      i += 1;
      continue;
    }
    if (ch === '`') {
      state = 'backtick';
      current += ch;
      i += 1;
      continue;
    }
    if (ch === ';') {
      const stmt = current.trim();
      if (stmt) statements.push(stmt);
      current = '';
      i += 1;
      continue;
    }
    current += ch;
    i += 1;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

async function schemaMigrationsExists() {
  const row = await queryOne(
    `SELECT 1 AS ok
       FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = 'schema_migrations'
      LIMIT 1`,
  );
  return Boolean(row);
}

async function ensureSchemaMigrationsTable() {
  await query(CREATE_MIGRATIONS_TABLE_SQL);
}

/** 读取已执行记录，返回 Map<filename, { checksum, applied_at }> */
async function loadAppliedMigrations() {
  if (!(await schemaMigrationsExists())) {
    return new Map();
  }
  const rows = await query(
    'SELECT filename, checksum, applied_at FROM schema_migrations',
  );
  return new Map(
    rows.map((row) => [
      row.filename,
      { checksum: row.checksum, applied_at: row.applied_at },
    ]),
  );
}

function shortHash(hash) {
  return String(hash ?? '').slice(0, 12);
}

function printHeader(modeText) {
  console.log(`[migrate] 模式: ${modeText}`);
  console.log(`[migrate] 数据库: ${DB_TARGET}`);
  console.log(`[migrate] SQL 目录: ${SQL_DIR}`);
}

async function runDryRun(files) {
  printHeader('--dry-run（仅检查，不执行 SQL、不写入 schema_migrations）');
  const applied = await loadAppliedMigrations();

  const appliedList = [];
  const pendingList = [];
  const changedList = [];

  for (const filename of files) {
    const sql = fs.readFileSync(path.join(SQL_DIR, filename), 'utf8');
    const checksum = checksumOf(sql);
    const record = applied.get(filename);
    if (!record) {
      pendingList.push({ filename, checksum });
      continue;
    }
    if (record.checksum !== checksum) {
      changedList.push({
        filename,
        recorded: record.checksum,
        current: checksum,
      });
    }
    appliedList.push({ filename, appliedAt: record.applied_at, checksum });
  }

  console.log(`\n已执行（${appliedList.length}）：`);
  if (appliedList.length === 0) {
    console.log('  （无）');
  }
  for (const item of appliedList) {
    console.log(
      `  [APPLIED] ${item.filename}  applied_at=${item.appliedAt}  sha256=${shortHash(item.checksum)}…`,
    );
  }

  console.log(`\n待执行（${pendingList.length}）：`);
  if (pendingList.length === 0) {
    console.log('  （无）');
  }
  for (const item of pendingList) {
    console.log(
      `  [PENDING] ${item.filename}  sha256=${shortHash(item.checksum)}…`,
    );
  }

  console.log(`\n校验和变化警告（${changedList.length}）：`);
  if (changedList.length === 0) {
    console.log('  （无）');
  }
  for (const item of changedList) {
    console.log(
      `  [WARN] ${item.filename}: 已记录 checksum=${shortHash(item.recorded)}…，当前 checksum=${shortHash(item.current)}…（不会自动重跑）`,
    );
  }

  console.log(
    `\n[migrate] 检查完成：共 ${files.length} 个文件，已执行 ${appliedList.length}，待执行 ${pendingList.length}，校验和警告 ${changedList.length}`,
  );
  return 0;
}

async function runBaseline(files) {
  printHeader('--baseline（将现有 SQL 标记为已执行，不运行 SQL）');
  await ensureSchemaMigrationsTable();
  const applied = await loadAppliedMigrations();

  let marked = 0;
  let skipped = 0;
  let warnings = 0;

  for (const filename of files) {
    const sql = fs.readFileSync(path.join(SQL_DIR, filename), 'utf8');
    const checksum = checksumOf(sql);
    const record = applied.get(filename);
    if (record) {
      skipped += 1;
      if (record.checksum !== checksum) {
        warnings += 1;
        console.warn(
          `  [WARN] ${filename}: 已存在记录但校验和变化（保留原记录 ${shortHash(record.checksum)}…，当前 ${shortHash(checksum)}…）`,
        );
      } else {
        console.log(`  [SKIP] ${filename} 已存在迁移记录`);
      }
      continue;
    }
    await query(
      'INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)',
      [filename, checksum],
    );
    marked += 1;
    console.log(`  [MARK] ${filename} 已标记为已执行`);
  }

  console.log(
    `\n[migrate] baseline 完成：新标记 ${marked}，已存在跳过 ${skipped}，校验和警告 ${warnings}`,
  );
  return 0;
}

/** 在单连接事务内执行一个迁移文件并写入迁移记录 */
async function applyMigrationFile(filename) {
  const startedAt = Date.now();
  const sql = fs.readFileSync(path.join(SQL_DIR, filename), 'utf8');
  const checksum = checksumOf(sql);
  const statements = splitSqlStatements(sql);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (let index = 0; index < statements.length; index += 1) {
      const statement = statements[index];
      try {
        await conn.query(statement);
      } catch (error) {
        const preview = statement.replace(/\s+/g, ' ').slice(0, 120);
        throw new Error(
          `第 ${index + 1}/${statements.length} 条语句失败：${error.message}；SQL 片段：${preview}`,
        );
      }
    }
    // DDL 在 MySQL 中会隐式提交，因此迁移记录放在全部语句执行成功之后写入
    await conn.query(
      'INSERT INTO schema_migrations (filename, checksum) VALUES (?, ?)',
      [filename, checksum],
    );
    await conn.commit();
    return {
      statements: statements.length,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

async function runApply(files) {
  printHeader('迁移执行（逐个执行待执行的 SQL 文件）');
  await ensureSchemaMigrationsTable();
  const applied = await loadAppliedMigrations();

  let executed = 0;
  let skipped = 0;
  let warnings = 0;

  for (const filename of files) {
    const sql = fs.readFileSync(path.join(SQL_DIR, filename), 'utf8');
    const checksum = checksumOf(sql);
    const record = applied.get(filename);

    if (record) {
      skipped += 1;
      if (record.checksum !== checksum) {
        warnings += 1;
        console.warn(
          `  [WARN] ${filename}: 文件内容 checksum 已变化（已记录 ${shortHash(record.checksum)}…，当前 ${shortHash(checksum)}…），已跳过不自动重跑`,
        );
      } else {
        console.log(`  [SKIP] ${filename} 已执行，跳过`);
      }
      continue;
    }

    console.log(`  [RUN ] ${filename} 执行中…`);
    const result = await applyMigrationFile(filename);
    executed += 1;
    console.log(
      `  [OK  ] ${filename} 执行成功（${result.statements} 条语句，${result.durationMs}ms）`,
    );
  }

  console.log(
    `\n[migrate] 完成：本次执行 ${executed}，跳过 ${skipped}，校验和警告 ${warnings}`,
  );
  return 0;
}

async function main() {
  const args = process.argv.slice(2);
  const known = new Set(['--dry-run', '--baseline']);
  const unknown = args.filter((arg) => !known.has(arg));
  if (unknown.length > 0) {
    console.error(
      `[migrate] 未知参数：${unknown.join(' ')}\n用法：node scripts/migrate.mjs [--dry-run] [--baseline]`,
    );
    return 1;
  }

  const dryRun = args.includes('--dry-run');
  const baseline = args.includes('--baseline');
  const files = listSqlFiles();

  if (dryRun) {
    return runDryRun(files);
  }
  if (baseline) {
    return runBaseline(files);
  }
  return runApply(files);
}

let exitCode = 0;
try {
  exitCode = await main();
} catch (error) {
  console.error(`[migrate] 执行失败：${error.message}`);
  exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
process.exitCode = exitCode;
