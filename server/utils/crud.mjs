import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { pool } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  RECORD_BIZ_CONFIG,
  resolveAttachmentHost,
} from './attachmentHost.mjs';
import { loadUploadSettings } from './fileSettings.mjs';
import {
  buildChanges,
  buildSnapshot,
  OP_LOG_IGNORE_FIELDS,
  writeOpLog,
} from './opLog.mjs';
import {
  forbidden,
  isOrgInScope,
  requireModulePermission,
  visibleOrgId,
} from './permissions.mjs';

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** 业务错误统一以 HTTP 200 + success:false 返回，前端 errorThrower 弹 errorMessage */
function fail(res, errorMessage, errorCode = '400') {
  res.send({ success: false, data: null, errorCode, errorMessage });
}

function isValidDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

/** 按字段类型校验并规范化提交值，返回 { value } 或 { error } */
function normalizeFieldValue(field, raw) {
  const empty = raw === undefined || raw === null || raw === '';

  if (field.type === 'boolean') {
    if (empty) {
      if (field.default !== undefined) return { value: field.default };
      if (field.required) return { error: `请选择${field.label}` };
      return { value: null };
    }
    const truthy =
      raw === true || raw === 1 || raw === '1' || raw === 'true';
    return { value: truthy ? 1 : 0 };
  }

  if (empty) {
    if (field.required) {
      const verb =
        field.type === 'string' || field.type === 'textarea'
          ? '请填写'
          : '请选择';
      return { error: `${verb}${field.label}` };
    }
    if (field.default !== undefined) return { value: field.default };
    return { value: null };
  }

  switch (field.type) {
    case 'string':
    case 'textarea': {
      const str = String(raw).trim();
      if (!str) {
        if (field.required) return { error: `请填写${field.label}` };
        if (field.default !== undefined) return { value: field.default };
        return { value: null };
      }
      if (field.maxLength && str.length > field.maxLength) {
        return { error: `${field.label}不能超过 ${field.maxLength} 个字符` };
      }
      return { value: str };
    }
    case 'decimal': {
      const str = String(raw).trim();
      if (!/^-?\d+(\.\d+)?$/.test(str)) {
        return { error: `${field.label}需为数字` };
      }
      const num = Number(str);
      if (!Number.isFinite(num)) return { error: `${field.label}需为数字` };
      if (field.min !== undefined && num < field.min) {
        return { error: `${field.label}不能小于 ${field.min}` };
      }
      if (field.max !== undefined && num > field.max) {
        return { error: `${field.label}不能大于 ${field.max}` };
      }
      return { value: num };
    }
    case 'int': {
      const str = String(raw).trim();
      if (!/^-?\d+$/.test(str)) return { error: `${field.label}需为整数` };
      const num = Number(str);
      if (field.min !== undefined && num < field.min) {
        return { error: `${field.label}不能小于 ${field.min}` };
      }
      if (field.max !== undefined && num > field.max) {
        return { error: `${field.label}不能大于 ${field.max}` };
      }
      return { value: num };
    }
    case 'date': {
      const str = String(raw).trim();
      if (!isValidDate(str)) return { error: `${field.label}日期格式不正确` };
      return { value: str };
    }
    case 'enum': {
      const str = String(raw);
      if (!field.enumValues.includes(str)) {
        return { error: `${field.label}取值不合法` };
      }
      return { value: str };
    }
    case 'ref': {
      const isIdRef = !field.ref.valueColumn || field.ref.valueColumn === 'id';
      const str = String(raw).trim();
      if (isIdRef) {
        if (!/^\d+$/.test(str)) return { error: `${field.label}不合法` };
        return { value: Number(str) };
      }
      if (field.maxLength && str.length > field.maxLength) {
        return { error: `${field.label}不能超过 ${field.maxLength} 个字符` };
      }
      return { value: str };
    }
    default:
      return { error: `${field.label}类型不受支持` };
  }
}

function refExpr(ref) {
  return {
    valueColumn: ref.valueColumn || 'id',
    labelColumn: ref.labelColumn || 'name',
  };
}

/** 查询外键引用行（返回 { v, label } 或 null） */
async function findRef(conn, ref, value) {
  const { valueColumn, labelColumn } = refExpr(ref);
  let sql = `SELECT \`${valueColumn}\` AS v, \`${labelColumn}\` AS label FROM \`${ref.table}\` WHERE \`${valueColumn}\` = ?`;
  if (ref.activeColumn) {
    sql += ` AND \`${ref.activeColumn}\` = 1`;
  }
  const [rows] = await conn.query(`${sql} LIMIT 1`, [value]);
  return rows[0] ?? null;
}

function isChanged(field, before, after) {
  const b = before ?? null;
  const a = after ?? null;
  if (b === null || a === null) return b !== a;
  if (
    field.type === 'decimal' ||
    field.type === 'int' ||
    field.type === 'boolean'
  ) {
    return Number(b) !== Number(a);
  }
  return String(b) !== String(a);
}

function labelOf(config, row) {
  if (typeof config.labelFn === 'function') {
    const value = config.labelFn(row);
    return value === null || value === undefined || value === ''
      ? String(row.id)
      : String(value).slice(0, 200);
  }
  if (!config.labelField) return String(row.id);
  const value = row[config.labelField];
  return value === null || value === undefined
    ? String(row.id)
    : String(value).slice(0, 200);
}

function snapshotOf(config, row) {
  const out = { id: row.id };
  for (const field of config.fields) {
    if (OP_LOG_IGNORE_FIELDS.includes(field.name)) continue;
    out[field.name] = row[field.name] ?? null;
  }
  for (const autoFill of config.autoFill ?? []) {
    if (OP_LOG_IGNORE_FIELDS.includes(autoFill.target)) continue;
    out[autoFill.target] = row[autoFill.target] ?? null;
  }
  return out;
}

function mapDuplicateError(config, error) {
  if (error?.code !== 'ER_DUP_ENTRY') return null;
  const msg = String(error.sqlMessage || '');
  for (const rule of config.uniqueRules ?? []) {
    if (msg.includes(rule.key)) return rule.message;
  }
  return '记录已存在，请检查唯一字段';
}

/** 数据库 CHECK 约束对应的中文提示 */
const CHECK_MESSAGES = {
  ck_pay_paid_has_date: '付款状态为“已付款”时必须填写实际付款日期',
  ck_rec_received_has_date: '收款状态为“已到账”时必须填写实际到账日期',
  ck_bank_owner_exclusive: '银行账户必须且只能归属单位或组织之一',
};

function mapCheckConstraintError(error) {
  if (error?.code !== 'ER_CHECK_CONSTRAINT_VIOLATED') return null;
  const msg = String(error.sqlMessage || '');
  for (const [key, text] of Object.entries(CHECK_MESSAGES)) {
    if (msg.includes(key)) return text;
  }
  return '数据不满足业务约束条件';
}

function resolveUploadAbsPath(uploadRoot, relativePath) {
  if (!relativePath) return null;
  const root = path.resolve(uploadRoot);
  const abs = path.resolve(root, String(relativePath));
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  return abs;
}

/** 删除业务记录前，事务内清理其附件记录（files）并返回待清理的物理路径 */
async function cleanupRecordAttachments(conn, moduleKey, recordId, operator) {
  const bizConfig = RECORD_BIZ_CONFIG[moduleKey];
  if (!bizConfig) return [];
  const [rows] = await conn.query(
    `SELECT id, org_id, file_module, file_tag, record_id, main_contract_id, sub_contract_id,
            orig_filename, size, file_type, file_path, version, remarks, creator_id
     FROM files WHERE file_module = ? AND record_id = ? FOR UPDATE`,
    [bizConfig.fileModule, recordId],
  );
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  await conn.query('DELETE FROM files WHERE id IN (?)', [ids]);
  for (const row of rows) {
    await writeOpLog(conn, {
      orgId: row.org_id ?? null,
      module: 'file',
      recordId: row.id,
      recordLabel: String(row.orig_filename ?? '').slice(0, 200),
      action: 'delete',
      operator,
      changes: {
        ...buildSnapshot(row),
        size: Number(row.size),
      },
    });
  }
  return rows.map((row) => row.file_path).filter(Boolean);
}

/** 事务提交后异步清理附件物理文件（失败不影响接口结果） */
async function removePhysicalFiles(paths) {
  if (!paths || paths.length === 0) return;
  try {
    const settings = await loadUploadSettings();
    for (const relPath of paths) {
      const absPath = resolveUploadAbsPath(settings.uploadRoot, relPath);
      if (!absPath) continue;
      fs.promises.unlink(absPath).catch((error) => {
        if (error?.code !== 'ENOENT') {
          console.warn(
            '[crud] 清理业务记录附件物理文件失败:',
            absPath,
            error.message,
          );
        }
      });
    }
  } catch (error) {
    console.warn('[crud] 解析业务记录附件物理路径失败:', error.message);
  }
}

/** 编辑保存后同步迁移该记录附件的宿主列（关联合同/组织变更） */
async function syncRecordAttachmentHost(conn, moduleKey, recordId) {
  const bizConfig = RECORD_BIZ_CONFIG[moduleKey];
  if (!bizConfig) return;
  const [[countRow]] = await conn.query(
    'SELECT COUNT(*) AS cnt FROM files WHERE file_module = ? AND record_id = ?',
    [bizConfig.fileModule, recordId],
  );
  if (Number(countRow?.cnt ?? 0) === 0) return;
  const host = await resolveAttachmentHost(moduleKey, recordId, {
    executor: conn,
  });
  await conn.query(
    `UPDATE files
     SET main_contract_id = ?, sub_contract_id = ?, org_id = ?
     WHERE file_module = ? AND record_id = ?`,
    [
      host.mainContractId,
      host.subContractId,
      host.orgId,
      bizConfig.fileModule,
      recordId,
    ],
  );
}

/** 生成带 JOIN 的 SELECT 前缀，返回 { selectSql, fromSql } */
function buildQueryParts(config) {
  const joins = (config.joins ?? []).map((j) => j.sql).join(' ');
  const extraCols = [];
  for (const join of config.joins ?? []) {
    for (const [alias, expr] of Object.entries(join.columns ?? {})) {
      extraCols.push(`${expr} AS \`${alias}\``);
    }
  }
  // 额外计算列（如按合同汇总的收款/开票金额）
  for (const column of config.extraColumns ?? []) {
    extraCols.push(`${column.expr} AS \`${column.alias}\``);
  }
  // 自动计算字段（如合同状态）：先以临时别名返回，查询后覆盖同名列
  for (const computed of config.computedFields ?? []) {
    extraCols.push(`(${computed.expr}) AS \`__computed_${computed.name}\``);
  }
  const selectSql = `SELECT t.*${extraCols.length ? `, ${extraCols.join(', ')}` : ''} FROM \`${config.table}\` t ${joins}`;
  const fromSql = `FROM \`${config.table}\` t ${joins}`;
  return { selectSql, fromSql };
}

/** 用查询返回的临时计算列覆盖记录上的同名字段 */
function applyComputedFields(config, row) {
  if (!row) return row;
  for (const computed of config.computedFields ?? []) {
    const tempKey = `__computed_${computed.name}`;
    if (hasOwn(row, tempKey)) {
      row[computed.name] = row[tempKey];
      delete row[tempKey];
    }
  }
  return row;
}

/** 列表排序：仅允许按配置字段排序，空值始终排在最后 */
function resolveOrderBy(config, query) {
  const defaultOrder = config.orderBy || 't.id DESC';
  const sortField =
    typeof query.sort_field === 'string' ? query.sort_field : '';
  const sortOrder =
    query.sort_order === 'asc'
      ? 'ASC'
      : query.sort_order === 'desc'
        ? 'DESC'
        : null;
  if (
    !sortField ||
    !sortOrder ||
    !(config.fields ?? []).some((field) => field.name === sortField)
  ) {
    return defaultOrder;
  }
  return `(t.\`${sortField}\` IS NULL) ASC, t.\`${sortField}\` ${sortOrder}, t.id DESC`;
}

async function fetchRowById(conn, config, id) {
  const { selectSql } = buildQueryParts(config);
  const [rows] = await conn.query(`${selectSql} WHERE t.id = ? LIMIT 1`, [
    id,
  ]);
  return applyComputedFields(config, rows[0] ?? null);
}

/**
 * 模块自定义写入前校验（opt-in，仅声明 beforeWrite 的模块触发）：
 * - create 与 update 共用同一份规则，避免新增路径漏校验
 * - ctx.values 为写入后的完整记录（update 时为 existing 与本次变更合并结果）
 * - 返回 { error, errorCode } 表示业务校验失败；返回空表示通过
 */
async function runBeforeWrite(config, ctx) {
  if (typeof config.beforeWrite !== 'function') return null;
  return (await config.beforeWrite(ctx)) ?? null;
}

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * 通用 CRUD 路由工厂
 * 配置项：
 *  - moduleKey / table / labelField / orgField
 *  - fields: [{ name, label, type, required, default, enumValues, maxLength, min, max, immutable, ref }]
 *  - autoFill: [{ target, source, ref }]
 *  - joins: [{ sql, columns: { alias: expr } }]
 *  - keywordColumns: [SQL 表达式（带 t./join 别名）]
 *  - orderBy / uniqueRules
 */
export function createCrudRouter(config) {
  const router = Router();
  const orgField = config.orgField || null;
  router.use(requireAuth);
  router.use(
    requireModulePermission(config.moduleKey, {
      adminOnly: Boolean(config.adminOnly),
    }),
  );

  const { selectSql, fromSql } = buildQueryParts(config);
  const computedExprMap = new Map(
    (config.computedFields ?? []).map((item) => [item.name, item.expr]),
  );
  const fieldTypeMap = Object.fromEntries(
    (config.fields ?? []).map((field) => [field.name, field.type]),
  );

  /** 列表 GET / */
  router.get('/', async (req, res) => {
    try {
      const current = Math.max(
        Number.parseInt(req.query.current, 10) || 1,
        1,
      );
      const pageSize = Math.min(
        Math.max(Number.parseInt(req.query.pageSize, 10) || 10, 1),
        100,
      );
      const keyword = req.query.keyword
        ? String(req.query.keyword).trim()
        : '';

      const where = [];
      const params = [];
      if (keyword && config.keywordColumns?.length) {
        where.push(`(${config.keywordColumns.map((c) => `${c} LIKE ?`).join(' OR ')})`);
        const kw = `%${keyword}%`;
        for (let i = 0; i < config.keywordColumns.length; i += 1) {
          params.push(kw);
        }
      }
      for (const field of config.fields) {
        if (
          field.type !== 'enum' &&
          field.type !== 'ref' &&
          field.type !== 'boolean'
        ) {
          continue;
        }
        const raw = req.query[field.name];
        if (raw === undefined || raw === '') continue;
        const computedExpr = computedExprMap.get(field.name);
        if (computedExpr) {
          where.push(`(${computedExpr}) = ?`);
        } else {
          where.push(`t.\`${field.name}\` = ?`);
        }
        params.push(String(raw));
      }
      // 额外过滤条件：由配置函数根据查询参数生成组合条件（如按关联方向筛选）
      if (typeof config.extraWhere === 'function') {
        const extra = config.extraWhere(req);
        if (extra) {
          for (const clause of extra.clauses ?? []) where.push(clause);
          params.push(...(extra.params ?? []));
        }
      }
      // 数据范围：self_org 仅能查看本组织数据
      if (orgField) {
        const scopeOrgId = visibleOrgId(req.currentUser);
        if (scopeOrgId !== null) {
          where.push(`t.\`${orgField}\` = ?`);
          params.push(scopeOrgId);
        }
      }
      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const orderBy = resolveOrderBy(config, req.query);

      const [[countRow]] = await pool.query(
        `SELECT COUNT(*) AS total ${fromSql} ${whereSql}`,
        params,
      );
      const [rows] = await pool.query(
        `${selectSql} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        [...params, pageSize, (current - 1) * pageSize],
      );
      for (const row of rows) {
        applyComputedFields(config, row);
      }

      res.send({
        success: true,
        data: rows,
        total: Number(countRow?.total ?? 0),
      });
    } catch (error) {
      console.error(`[${config.moduleKey}] list failed:`, error);
      fail(res, `查询${config.title}列表失败`, '500');
    }
  });

  /** 新建 POST / */
  router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const values = {};
    for (const field of config.fields) {
      if (field.computed) continue;
      // 派生字段默认不接受客户端提交；声明 overridable 的允许提交实际值，
      // 未提交时留到派生环节按来源带出（作为缺省值）
      if (field.derived) {
        if (!field.derived.overridable) continue;
        if (!hasOwn(body, field.name)) continue;
      }
      const result = normalizeFieldValue(
        field,
        hasOwn(body, field.name) ? body[field.name] : undefined,
      );
      if (result.error) {
        fail(res, result.error);
        return;
      }
      values[field.name] = result.value;
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const field of config.fields) {
        if (field.computed) continue;
        if (field.derived && !field.derived.overridable) continue;
        if (
          field.type === 'ref' &&
          values[field.name] !== null &&
          values[field.name] !== undefined
        ) {
          const row = await findRef(conn, field.ref, values[field.name]);
          if (!row) {
            await conn.rollback();
            fail(res, `${field.label}不存在或已停用`);
            return;
          }
        }
      }
      for (const autoFill of config.autoFill ?? []) {
        const sourceValue = values[autoFill.source];
        if (sourceValue === null || sourceValue === undefined) {
          values[autoFill.target] = null;
          continue;
        }
        const row = await findRef(conn, autoFill.ref, sourceValue);
        values[autoFill.target] = row ? row.label : null;
      }
      // 派生字段：根据来源字段（如关联合同）自动带出值，忽略客户端提交
      for (const field of config.fields) {
        if (!field.derived) continue;
        const {
          source,
          table,
          valueColumn = 'id',
          resultColumn,
          overridable,
        } = field.derived;
        // 可覆盖派生：客户端已给出实际值时保留该值，不再按来源带出
        if (overridable) {
          const provided = values[field.name];
          if (
            provided !== undefined &&
            provided !== null &&
            String(provided).trim() !== ''
          ) {
            continue;
          }
        }
        const sourceValue = values[source];
        if (sourceValue === null || sourceValue === undefined) {
          if (field.required) {
            await conn.rollback();
            fail(res, `缺少${field.label}的来源数据`);
            return;
          }
          values[field.name] = null;
          continue;
        }
        const [derivedRows] = await conn.query(
          `SELECT \`${resultColumn}\` AS v FROM \`${table}\` WHERE \`${valueColumn}\` = ? LIMIT 1`,
          [sourceValue],
        );
        if (!derivedRows.length) {
          await conn.rollback();
          fail(res, `${field.label}带出失败，关联数据不存在`);
          return;
        }
        values[field.name] = derivedRows[0].v;
      }
      // 计算字段：按提交值派生写入（如收款状态根据到账日期自动判定）
      for (const computed of config.computedFields ?? []) {
        if (typeof computed.derive !== 'function') continue;
        values[computed.name] = computed.derive(values);
      }

      // 数据范围校验：新建记录归属组织必须在当前用户可见范围内
      if (orgField && !isOrgInScope(req.currentUser, values[orgField])) {
        await conn.rollback();
        forbidden(res, '无权操作该组织的数据');
        return;
      }

      // 模块自定义校验：与更新共用同一份规则
      const createHookError = await runBeforeWrite(config, {
        mode: 'create',
        values,
        existing: null,
        conn,
        req,
      });
      if (createHookError) {
        await conn.rollback();
        fail(res, createHookError.error, createHookError.errorCode);
        return;
      }

      const cols = Object.keys(values);
      const [result] = await conn.query(
        `INSERT INTO \`${config.table}\` (${cols.map((c) => `\`${c}\``).join(', ')}, \`version\`, \`creator_id\`, \`created_at\`, \`updated_at\`) VALUES (${cols.map(() => '?').join(', ')}, 0, ?, NOW(), NOW())`,
        [...cols.map((c) => values[c]), req.currentUser.id],
      );
      const created = await fetchRowById(conn, config, result.insertId);
      await writeOpLog(conn, {
        orgId: config.orgField ? (created[config.orgField] ?? null) : null,
        module: config.moduleKey,
        recordId: created.id,
        recordLabel: labelOf(config, created),
        action: 'create',
        operator: req.currentUser,
        changes: snapshotOf(config, created),
      });
      await conn.commit();
      res.send({ success: true, data: created });
    } catch (error) {
      await conn.rollback().catch(() => {});
      const dupMessage = mapDuplicateError(config, error);
      if (dupMessage) {
        fail(res, dupMessage);
        return;
      }
      const checkMessage = mapCheckConstraintError(error);
      if (checkMessage) {
        fail(res, checkMessage);
        return;
      }
      console.error(`[${config.moduleKey}] create failed:`, error);
      fail(res, `新建${config.title}失败`, '500');
    } finally {
      conn.release();
    }
  });

  /** 编辑 PUT /:id（支持部分字段 + version 乐观锁） */
  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, '记录ID无效');
      return;
    }
    const body = req.body ?? {};
    const version = Number(body.version);
    if (!Number.isInteger(version) || version < 0) {
      fail(res, '缺少版本号');
      return;
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query(
        `SELECT * FROM \`${config.table}\` WHERE id = ? FOR UPDATE`,
        [id],
      );
      const existing = rows[0];
      if (!existing) {
        await conn.rollback();
        fail(res, '记录不存在', '404');
        return;
      }
      if (orgField && !isOrgInScope(req.currentUser, existing[orgField])) {
        await conn.rollback();
        forbidden(res, '无权操作该组织的数据');
        return;
      }
      if (Number(existing.version) !== version) {
        await conn.rollback();
        fail(res, '数据已被其他操作修改，请刷新后重试', '409');
        return;
      }

      const updates = [];
      const params = [];
      const changes = {};
      const merged = {};
      const updateIndexByColumn = new Map();
      /** 同一列只保留一条 UPDATE（后写覆盖前写，避免同列重复赋值） */
      const setUpdate = (column, value, before) => {
        const index = updateIndexByColumn.get(column);
        if (index !== undefined) {
          params[index] = value;
        } else {
          updateIndexByColumn.set(column, updates.length);
          updates.push(`\`${column}\` = ?`);
          params.push(value);
        }
        changes[column] = { before: before ?? null, after: value };
      };

      for (const field of config.fields) {
        if (field.computed) continue;
        // 可覆盖派生字段允许提交实际值；其余派生字段仍不接受客户端修改
        if (field.derived && !field.derived.overridable) continue;
        if (!hasOwn(body, field.name)) continue;
        if (field.immutable) {
          if (String(body[field.name] ?? '') !== String(existing[field.name] ?? '')) {
            await conn.rollback();
            fail(res, `${field.label}不允许修改`);
            return;
          }
          continue;
        }
        const result = normalizeFieldValue(field, body[field.name]);
        if (result.error) {
          await conn.rollback();
          fail(res, result.error);
          return;
        }
        merged[field.name] = result.value;
        if (isChanged(field, existing[field.name], result.value)) {
          setUpdate(field.name, result.value, existing[field.name]);
        }
      }

      for (const field of config.fields) {
        if (field.derived && !field.derived.overridable) continue;
        if (
          field.type === 'ref' &&
          !field.immutable &&
          hasOwn(body, field.name) &&
          merged[field.name] !== null
        ) {
          // 编辑时外键值未变化：跳过启用状态校验，避免旧单位已停用时合同无法继续保存
          if (
            existing &&
            String(merged[field.name] ?? '') ===
              String(existing[field.name] ?? '')
          ) {
            continue;
          }
          const row = await findRef(conn, field.ref, merged[field.name]);
          if (!row) {
            await conn.rollback();
            fail(res, `${field.label}不存在或已停用`);
            return;
          }
        }
      }

      for (const autoFill of config.autoFill ?? []) {
        if (!hasOwn(body, autoFill.source)) continue;
        const nextSource = hasOwn(merged, autoFill.source)
          ? merged[autoFill.source]
          : existing[autoFill.source];
        // 仅来源字段实际变化时才重算名称快照；常规编辑保存保持原快照不变
        if (
          String(nextSource ?? '') === String(existing[autoFill.source] ?? '')
        ) {
          continue;
        }
        // 来源字段实际变化时按新来源重拍名称快照（不信任客户端提交的名称字段）
        const sourceValue = merged[autoFill.source] ?? null;
        let targetValue = null;
        if (sourceValue !== null) {
          const row = await findRef(conn, autoFill.ref, sourceValue);
          targetValue = row ? row.label : null;
        }
        if (
          existing[autoFill.target] !== targetValue ||
          updateIndexByColumn.has(autoFill.target)
        ) {
          setUpdate(autoFill.target, targetValue, existing[autoFill.target]);
        }
        merged[autoFill.target] = targetValue;
      }

      // 派生字段：来源字段变化时自动重新带出（忽略客户端对派生字段的直接修改）
      for (const field of config.fields) {
        if (!field.derived) continue;
        const {
          source,
          table,
          valueColumn = 'id',
          resultColumn,
          overridable,
        } = field.derived;
        // 可覆盖派生：客户端已提交实际值时保留该值
        // （换合同后的缺省值由前端带出后一并提交）
        if (overridable) {
          const provided = merged[field.name];
          if (
            provided !== undefined &&
            provided !== null &&
            String(provided).trim() !== ''
          ) {
            continue;
          }
        }
        if (!hasOwn(body, source)) continue;
        const sourceValue = merged[source] ?? null;
        let targetValue = null;
        if (sourceValue !== null) {
          const [derivedRows] = await conn.query(
            `SELECT \`${resultColumn}\` AS v FROM \`${table}\` WHERE \`${valueColumn}\` = ? LIMIT 1`,
            [sourceValue],
          );
          if (!derivedRows.length) {
            await conn.rollback();
            fail(res, `${field.label}带出失败，关联数据不存在`);
            return;
          }
          targetValue = derivedRows[0].v;
        }
        merged[field.name] = targetValue;
        if (
          String(existing[field.name] ?? '') !== String(targetValue ?? '')
        ) {
          updates.push(`\`${field.name}\` = ?`);
          params.push(targetValue);
          changes[field.name] = {
            before: existing[field.name] ?? null,
            after: targetValue,
          };
        }
      }

      // 计算字段：按合并后的最新值派生写入（如收款状态根据到账日期自动判定）
      for (const computed of config.computedFields ?? []) {
        if (typeof computed.derive !== 'function') continue;
        const nextValue = computed.derive({ ...existing, ...merged });
        merged[computed.name] = nextValue;
        const computedField =
          (config.fields ?? []).find((field) => field.name === computed.name) ??
          { type: 'enum' };
        if (
          isChanged(computedField, existing[computed.name], nextValue)
        ) {
          updates.push(`\`${computed.name}\` = ?`);
          params.push(nextValue);
          changes[computed.name] = {
            before: existing[computed.name] ?? null,
            after: nextValue,
          };
        }
      }

      if (orgField) {
        const nextOrgId = hasOwn(merged, orgField)
          ? merged[orgField]
          : existing[orgField];
        if (!isOrgInScope(req.currentUser, nextOrgId)) {
          await conn.rollback();
          forbidden(res, '无权将数据变更到其他组织');
          return;
        }
      }

      // 模块自定义校验：values 为合并后的完整记录（含计算字段派生结果）
      const updateHookError = await runBeforeWrite(config, {
        mode: 'update',
        values: { ...existing, ...merged },
        existing,
        conn,
        req,
      });
      if (updateHookError) {
        await conn.rollback();
        fail(res, updateHookError.error, updateHookError.errorCode);
        return;
      }

      if (updates.length === 0) {
        const current = await fetchRowById(conn, config, id);
        await conn.rollback();
        res.send({ success: true, data: current });
        return;
      }

      const [result] = await conn.query(
        `UPDATE \`${config.table}\` SET ${updates.join(', ')}, \`version\` = \`version\` + 1, \`updated_at\` = NOW() WHERE id = ? AND \`version\` = ?`,
        [...params, id, version],
      );
      if (result.affectedRows === 0) {
        await conn.rollback();
        fail(res, '数据已被其他操作修改，请刷新后重试', '409');
        return;
      }

      const updated = await fetchRowById(conn, config, id);
      if (RECORD_BIZ_CONFIG[config.moduleKey]) {
        try {
          await syncRecordAttachmentHost(conn, config.moduleKey, id);
        } catch (error) {
          if (error?.isBiz) {
            await conn.rollback().catch(() => {});
            fail(res, error.message, error.errorCode);
            return;
          }
          throw error;
        }
      }
      const beforeValues = {};
      const afterValues = {};
      for (const [field, diff] of Object.entries(changes)) {
        beforeValues[field] = diff.before;
        afterValues[field] = diff.after;
      }
      const logChanges = buildChanges(
        beforeValues,
        afterValues,
        OP_LOG_IGNORE_FIELDS,
        fieldTypeMap,
      );
      if (Object.keys(logChanges).length > 0) {
        await writeOpLog(conn, {
          orgId: config.orgField ? (updated[config.orgField] ?? null) : null,
          module: config.moduleKey,
          recordId: id,
          recordLabel: labelOf(config, updated),
          action: 'update',
          operator: req.currentUser,
          changes: logChanges,
        });
      }
      await conn.commit();
      res.send({ success: true, data: updated });
    } catch (error) {
      await conn.rollback().catch(() => {});
      const dupMessage = mapDuplicateError(config, error);
      if (dupMessage) {
        fail(res, dupMessage);
        return;
      }
      const checkMessage = mapCheckConstraintError(error);
      if (checkMessage) {
        fail(res, checkMessage);
        return;
      }
      console.error(`[${config.moduleKey}] update failed:`, error);
      fail(res, `更新${config.title}失败`, '500');
    } finally {
      conn.release();
    }
  });

  /** 删除 DELETE /:id?version=x */
  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, '记录ID无效');
      return;
    }
    const rawVersion = req.query.version;
    const version = rawVersion === undefined ? null : Number(rawVersion);
    if (version !== null && (!Number.isInteger(version) || version < 0)) {
      fail(res, '版本号不合法');
      return;
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query(
        `SELECT * FROM \`${config.table}\` WHERE id = ? FOR UPDATE`,
        [id],
      );
      const existing = rows[0];
      if (!existing) {
        await conn.rollback();
        fail(res, '记录不存在', '404');
        return;
      }
      if (orgField && !isOrgInScope(req.currentUser, existing[orgField])) {
        await conn.rollback();
        forbidden(res, '无权操作该组织的数据');
        return;
      }

      await writeOpLog(conn, {
        orgId: config.orgField ? (existing[config.orgField] ?? null) : null,
        module: config.moduleKey,
        recordId: existing.id,
        recordLabel: labelOf(config, existing),
        action: 'delete',
        operator: req.currentUser,
        changes: snapshotOf(config, existing),
      });

      const attachmentPaths = await cleanupRecordAttachments(
        conn,
        config.moduleKey,
        id,
        req.currentUser,
      );

      const deleteSql =
        version === null
          ? `DELETE FROM \`${config.table}\` WHERE id = ?`
          : `DELETE FROM \`${config.table}\` WHERE id = ? AND \`version\` = ?`;
      const deleteParams = version === null ? [id] : [id, version];
      try {
        const [result] = await conn.query(deleteSql, deleteParams);
        if (result.affectedRows === 0) {
          await conn.rollback();
          fail(res, '数据已被其他操作修改，请刷新后重试', '409');
          return;
        }
      } catch (error) {
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
          await conn.rollback();
          fail(res, '该记录已被其他业务数据引用，无法删除');
          return;
        }
        throw error;
      }

      await conn.commit();
      void removePhysicalFiles(attachmentPaths);
      res.send({ success: true, data: {} });
    } catch (error) {
      await conn.rollback().catch(() => {});
      console.error(`[${config.moduleKey}] delete failed:`, error);
      fail(res, `删除${config.title}失败`, '500');
    } finally {
      conn.release();
    }
  });

  return router;
}
