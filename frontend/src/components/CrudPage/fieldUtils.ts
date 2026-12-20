/**
 * CrudPage 的纯函数工具集：字段校验、值转换、选项解析。
 * 与渲染实现分离，便于单独测试与复用。
 */
import type { FormRule } from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import type { CrudFieldConfig, CrudOption, CrudToolbarFilter } from './types';

type FieldValue = unknown;

/** 数值类校验（min/max/forbidZero）统一生成器 */
function createNumberRule(field: CrudFieldConfig): FormRule | null {
  const { min, max, forbidZero } = field;
  if (min === undefined && max === undefined && !forbidZero) return null;
  return {
    validator: (_rule: unknown, value: unknown) => {
      if (value === undefined || value === null || value === '') {
        return Promise.resolve();
      }
      const num = Number(value);
      if (min !== undefined && num < min) {
        return Promise.reject(new Error(`${field.label}不能小于 ${min}`));
      }
      if (max !== undefined && num > max) {
        return Promise.reject(new Error(`${field.label}不能大于 ${max}`));
      }
      if (forbidZero && num === 0) {
        return Promise.reject(new Error(`${field.label}不能为 0`));
      }
      return Promise.resolve();
    },
  };
}

/** 日期不得早于另一字段的校验规则 */
function createNotBeforeRule(field: CrudFieldConfig): FormRule | null {
  if (!field.notBefore) return null;
  const { field: sourceField, message } = field.notBefore;
  return ({ getFieldValue }) => ({
    validator: (_rule: unknown, value: unknown) => {
      const source = getFieldValue(sourceField);
      if (
        value &&
        source &&
        dayjs(value as Dayjs).isBefore(dayjs(source as Dayjs), 'day')
      ) {
        return Promise.reject(new Error(message));
      }
      return Promise.resolve();
    },
  });
}

/** 按字段配置生成 antd 表单校验规则 */
export function buildRules(field: CrudFieldConfig): FormRule[] {
  if (field.type === 'display' || field.type === 'switch') {
    return [];
  }
  const rules: FormRule[] = [];
  if (field.required) {
    const isText = field.type === 'text' || field.type === 'textarea';
    rules.push(
      isText
        ? { required: true, whitespace: true, message: `请填写${field.label}` }
        : { required: true, message: `请选择${field.label}` },
    );
  }
  const numberRule = createNumberRule(field);
  if (numberRule) rules.push(numberRule);
  const notBeforeRule = createNotBeforeRule(field);
  if (notBeforeRule) rules.push(notBeforeRule);
  if (field.rules?.length) {
    rules.push(...field.rules);
  }
  return rules;
}

/** 接口值 → 表单展示值 */
export function toFormValue(
  field: CrudFieldConfig,
  raw: FieldValue,
): FieldValue {
  if (field.type === 'switch') {
    const checkedValue = field.switchCheckedValue ?? true;
    const rawText = raw === undefined || raw === null ? '' : String(raw);
    if (typeof checkedValue === 'boolean') {
      return raw === true || raw === 1 || rawText === '1' || rawText === 'true';
    }
    return rawText === String(checkedValue);
  }
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  if (field.type === 'date') {
    return dayjs(String(raw));
  }
  if (field.type === 'radio' || field.type === 'segmented') {
    // 编辑回显时按值匹配选项（兼容接口返回 decimal 字符串如 "6.00"）
    const rawText = String(raw);
    const matched = (field.options ?? []).find(
      (opt) =>
        String(opt.value) === rawText ||
        (Number.isFinite(Number(raw)) &&
          Number.isFinite(Number(opt.value)) &&
          Number(opt.value) === Number(raw)),
    );
    return matched ? matched.value : raw;
  }
  return raw;
}

/** 表单值 → 接口提交值 */
export function toPayloadValue(
  field: CrudFieldConfig,
  raw: FieldValue,
): unknown {
  if (field.type === 'switch') {
    const checked = raw === true || raw === 1 || raw === '1' || raw === 'true';
    return checked
      ? (field.switchCheckedValue ?? true)
      : (field.switchUncheckedValue ?? false);
  }
  if (field.type === 'date') {
    if (!raw) return null;
    if (dayjs.isDayjs(raw)) return (raw as Dayjs).format('YYYY-MM-DD');
    return String(raw);
  }
  if (field.type === 'number' || field.type === 'decimal') {
    if (raw === undefined || raw === null || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }
  if (field.type === 'select') {
    return raw === undefined ? null : raw;
  }
  if (field.type === 'radio' || field.type === 'segmented') {
    return raw === undefined ? null : raw;
  }
  return raw === undefined || raw === null ? '' : String(raw);
}

/** 替换选项接口模板中的 {field} 占位；任一占位字段为空则返回 null（不请求） */
export function resolveTemplateUrl(
  template: string,
  values: Record<string, unknown>,
): string | null {
  let missing = false;
  const url = template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = values[name];
    if (value === undefined || value === null || value === '') {
      missing = true;
      return '';
    }
    return encodeURIComponent(String(value));
  });
  return missing ? null : url;
}

/** 取字段当前可用的选项列表（静态 / 固定接口 / 依赖表单值的接口模板） */
export function findFieldOptions(
  field: CrudFieldConfig,
  values: Record<string, unknown>,
  optionsMap: Record<string, CrudOption[]>,
): CrudOption[] {
  if (field.options) {
    return field.options;
  }
  let url: string | null = null;
  if (field.optionsUrl) {
    url = field.optionsUrl;
  } else if (field.optionsUrlTemplate) {
    url = resolveTemplateUrl(field.optionsUrlTemplate, values);
  }
  return url ? (optionsMap[url] ?? []) : [];
}

/** 过滤空值的工具栏初始筛选 */
export function normalizeInitialFilters(
  input?: Record<string, unknown>,
): Record<string, unknown> {
  const initial: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input ?? {})) {
    if (value !== undefined && value !== null && value !== '') {
      initial[key] = value;
    }
  }
  return initial;
}

/** 按初始筛选值解析 keyword 输入框的回显内容 */
export function initialKeywordInputs(
  toolbarFilters: CrudToolbarFilter[] | undefined,
  values: Record<string, unknown>,
): Record<string, string> {
  const inputs: Record<string, string> = {};
  for (const filter of toolbarFilters ?? []) {
    if (filter.type !== 'keyword') continue;
    const value = values[filter.name];
    if (value !== undefined && value !== null) {
      inputs[filter.name] = String(value);
    }
  }
  return inputs;
}
