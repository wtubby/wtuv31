/** 所有模块日志统一剔除的字段（变更记录不落版本、时间戳与凭据） */
export const OP_LOG_IGNORE_FIELDS = [
  'password',
  'token_version',
  'version',
  'created_at',
  'updated_at',
];

/** 非 _amt 后缀但按金额两位小数归一化的字段 */
const EXTRA_DECIMAL_FIELDS = new Set([
  'tax_rate',
  'reg_capital',
  'warranty_years',
]);

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;

function isDecimalField(field, fieldTypes) {
  if (fieldTypes?.[field]) return fieldTypes[field] === 'decimal';
  return field.endsWith('_amt') || EXTRA_DECIMAL_FIELDS.has(field);
}

function isDateField(field, fieldTypes) {
  if (fieldTypes?.[field]) return fieldTypes[field] === 'date';
  return field.endsWith('_date');
}

/** 金额统一为两位小数字符串；空值返回 null */
export function normalizeDecimalValue(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return num.toFixed(2);
}

/** 日期统一为 YYYY-MM-DD；空值返回 null */
export function normalizeDateValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') {
    const matched = value.match(DATE_PATTERN);
    return matched ? matched[0] : value;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return value;
}

function normalizeForCompare(field, value, fieldTypes) {
  if (value === null || value === undefined) return null;
  if (isDecimalField(field, fieldTypes)) return normalizeDecimalValue(value);
  if (isDateField(field, fieldTypes)) return normalizeDateValue(value);
  return value;
}

function isSameNormalized(a, b) {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) {
    return false;
  }
  if (typeof a === 'object' || typeof b === 'object') {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return String(a) === String(b);
}

/**
 * 生成 update 字段级差异 { field: { from, to } }：
 * - 默认剔除 OP_LOG_IGNORE_FIELDS
 * - 金额按两位小数字符串、日期按 YYYY-MM-DD 归一化后比对与存储
 * - 归一化后无变化的字段不写入；无任何变化返回空对象 {}
 * @param before 变更前记录
 * @param after 变更后记录
 * @param ignoreFields 额外忽略字段
 * @param fieldTypes 字段类型表 { field: 'decimal' | 'date' | ... }
 */
export function buildChanges(
  before,
  after,
  ignoreFields = OP_LOG_IGNORE_FIELDS,
  fieldTypes = {},
) {
  const ignored = new Set(ignoreFields ?? OP_LOG_IGNORE_FIELDS);
  const beforeObj = before ?? {};
  const afterObj = after ?? {};
  const keys = new Set([
    ...Object.keys(beforeObj),
    ...Object.keys(afterObj),
  ]);
  const result = {};
  for (const key of keys) {
    if (ignored.has(key)) continue;
    const prev = normalizeForCompare(key, beforeObj[key], fieldTypes);
    const next = normalizeForCompare(key, afterObj[key], fieldTypes);
    if (isSameNormalized(prev, next)) continue;
    result[key] = { from: prev, to: next };
  }
  return result;
}

/** 生成 create/delete 扁平业务快照（剔除忽略字段） */
export function buildSnapshot(row, ignoreFields = OP_LOG_IGNORE_FIELDS) {
  const ignored = new Set(ignoreFields ?? OP_LOG_IGNORE_FIELDS);
  const result = {};
  for (const [key, value] of Object.entries(row ?? {})) {
    if (ignored.has(key)) continue;
    result[key] = value;
  }
  return result;
}

/**
 * 写入操作日志（op_logs）。conn 为 mysql2 连接或连接池，建议在事务连接中调用。
 * @param conn 连接对象
 * @param entry { orgId, module, recordId, recordLabel, action, operator, changes }
 */
export async function writeOpLog(
  conn,
  {
    orgId = null,
    module,
    recordId,
    recordLabel = null,
    action,
    operator,
    changes = null,
  },
) {
  await conn.query(
    `INSERT INTO op_logs
       (org_id, module, record_id, record_label, action, operator_id, operator_name, changes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [
      orgId,
      module,
      recordId,
      recordLabel,
      action,
      operator?.id ?? null,
      operator ? operator.full_name || operator.username : null,
      changes === null || changes === undefined
        ? null
        : JSON.stringify(changes),
    ],
  );
}
