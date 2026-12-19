import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { ProTable } from '@ant-design/pro-components';
import type { FormInstance, FormRule } from 'antd';
import {
  App,
  Button,
  Col,
  ConfigProvider,
  DatePicker,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Row,
  Segmented,
  Select,
  Switch,
} from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import type { FC, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RecordBiz } from '@/api/recordFiles';
import { request } from '@/api/request';
import RecordFilesField, {
  type RecordFilesFieldApi,
} from '../RecordFilesField';

export interface CrudOption {
  label: string;
  value: string | number;
  [key: string]: unknown;
}

export type CrudFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'decimal'
  | 'date'
  | 'select'
  | 'radio'
  | 'segmented'
  | 'switch'
  | 'display';

export interface CrudFieldConfig {
  name: string;
  label: string;
  type: CrudFieldType;
  required?: boolean;
  /** 静态选项（与 optionsUrl 二选一） */
  options?: CrudOption[];
  /** 动态选项接口，如 /api/options/orgs */
  optionsUrl?: string;
  placeholder?: string;
  maxLength?: number;
  defaultValue?: string | number | null;
  precision?: number;
  /**
   * 数值型字段禁止录入 0（发票金额等业务上不允许 0 的字段）。
   * 注意：与负数兼容，不要用 InputNumber 的 min 表达“不等于 0”。
   */
  forbidZero?: boolean;
  /** 栅格宽度（1-24），默认 12 */
  span?: number;
  /** 编辑时禁用（例如主键类字段） */
  disabledOnEdit?: boolean;
  /**
   * 仅 type='display' 时使用：值取自表单另一字段的选中项属性（只读展示、不提交）。
   * textKey 缺省为选项的 label。
   */
  displayFrom?: { field: string; textKey?: string };
  /**
   * 动态选项接口模板，如 /api/options/org-accounts/{main_contract_id}；
   * 占位字段为空时不请求。
   */
  optionsUrlTemplate?: string;
  /** 选择该字段选项后，把选项上的附加属性写入表单其它字段：{ 目标字段: 选项属性名 } */
  fillFromOption?: Record<string, string>;
  /** 该字段变化时需要清空的其它表单字段 */
  clearOnChange?: string[];
  /** 仅用于辅助填充，不随表单提交 */
  notSubmit?: boolean;
  /** type='radio' 或 'segmented' 时：控件撑满父容器宽度 */
  block?: boolean;
  /** type='radio' 时：选项样式，button 为按钮样式 */
  optionType?: 'default' | 'button';
  /** type='radio' 且 optionType='button' 时：按钮风格 */
  buttonStyle?: 'outline' | 'solid';
  /** type='switch' 时：开/关对应的提交值（默认 true/false） */
  switchCheckedValue?: string | number | boolean;
  switchUncheckedValue?: string | number | boolean;
  /** type='switch' 时：开关内文案 */
  checkedText?: string;
  uncheckedText?: string;
  /** type='radio' 时：收窄按钮选项的水平内边距（用于窄列并排场景） */
  compact?: boolean;
  /**
   * type='select' 时：按当前选中项在选择控件右侧渲染附加内容（如担保状态图标）；
   * 未选中或已清空时传 null。渲染在 Form.Item 之外，不影响 value/onChange 注入。
   */
  suffix?: (option: CrudOption | null) => ReactNode;
  /** type='select' 时：用户选择/清空选项后的即时提示，返回 null 不提示 */
  onChangeNotice?: (option: CrudOption | null) => CrudChangeNotice | null;
}

/** select 字段 onChangeNotice 的即时提示结构 */
export interface CrudChangeNotice {
  type: 'success' | 'info' | 'warning' | 'error';
  content: string;
}

export interface CrudPageApi<T> {
  openCreate: () => void;
  openEdit: (record: T) => void;
  /** 删除记录，成功返回 true */
  remove: (record: T) => Promise<boolean>;
  /** 重新加载列表（供详情抽屉等外部入口在数据变更后刷新） */
  reload: () => void;
}

export interface CrudToolbarFilterOption {
  label: string;
  value: string;
}

/**
 * 工具栏内联筛选配置（传入 toolbarFilters 后隐藏 ProTable 顶部搜索表单）：
 * - segmented：分段选择，首项为「全部」用于清空筛选
 * - select：下拉筛选
 * - keyword：搜索框，输入后防抖自动查询
 */
export type CrudToolbarFilter =
  | {
      type: 'segmented';
      /** 查询字段名（与列表 request 参数同名） */
      name: string;
      options: CrudToolbarFilterOption[];
      /** 「全部」项文案，点击表示不筛选，默认「全部」 */
      allLabel?: string;
    }
  | {
      type: 'select';
      name: string;
      options: CrudToolbarFilterOption[];
      placeholder?: string;
      width?: number;
    }
  | {
      type: 'keyword';
      name: string;
      placeholder?: string;
      width?: number;
      debounceMs?: number;
    };

export interface CrudPageProps<T extends Record<string, unknown>> {
  /** 模块中文名，用于标题与提示 */
  title: string;
  /** 接口前缀，如 /api/main */
  apiBase: string;
  columns: ProColumns<T>[];
  fields: CrudFieldConfig[];
  rowKey?: string;
  modalWidth?: number;
  /** 新建/编辑表单容器：modal 弹窗（默认）或 drawer 右侧抽屉 */
  formMode?: 'modal' | 'drawer';
  /** 表单字段布局：horizontal（默认，标签在左）或 vertical */
  formLayout?: 'vertical' | 'horizontal';
  /** horizontal 布局下标签列固定宽度（px），默认 120 */
  formLabelWidth?: number;
  scrollX?: number;
  /** 表格分页默认每页条数，默认 10 */
  pageSize?: number;
  /** 列表查询固定附加参数（如按合同过滤），不会被表格筛选覆盖 */
  baseParams?: Record<string, unknown>;
  /** 新建/编辑弹窗是否用两列布局，默认 true */
  twoColumn?: boolean;
  /** 追加到操作列的其他按钮（显示在编辑/删除之前） */
  extraActions?: (record: T) => ReactNode[];
  /** 操作列宽度，默认 130 */
  actionColumnWidth?: number;
  /** 通过 ref 暴露编辑/删除方法，供详情抽屉等外部入口调用 */
  apiRef?: { current: CrudPageApi<T> | null };
  /** 隐藏操作列（操作入口放到详情等其它地方时使用），默认 false */
  hideActionColumn?: boolean;
  /** 编辑保存成功后回调（返回最新记录与表单全部值，可用于同步关联数据） */
  onUpdated?: (
    record: T,
    values: Record<string, unknown>,
  ) => void | Promise<void>;
  /** 新建成功回调（在关闭表单前执行，可拿到新记录与表单全部值） */
  onCreated?: (
    record: T | null,
    values: Record<string, unknown>,
  ) => void | Promise<void>;
  /**
   * 表单内额外内容（渲染在字段之后、同一 Form 内）：
   * record 为 null 表示新建；可渲染额外 Form.Item（不随 fields 自动提交）
   */
  formExtra?: (context: { record: T | null; form: FormInstance }) => ReactNode;
  /** 表单之外、容器内的追加内容（渲染在 Form 之后，可包含独立 Form 组件） */
  afterForm?: (context: { record: T | null }) => ReactNode;
  /**
   * 业务记录通用附件区：配置后在表单内渲染附件组件，
   * 新建保存成功后自动补传暂存附件；enableOcr 仅发票使用
   */
  recordFiles?: {
    biz: RecordBiz;
    enableOcr?: boolean;
  };
  /** 工具栏内联筛选（配置后隐藏顶部搜索表单，筛选值变化自动回第一页并重新查询） */
  toolbarFilters?: CrudToolbarFilter[];
  /** 工具栏筛选初始值（用于从其它页面带查询参数跳转进来时预置筛选） */
  initialFilters?: Record<string, unknown>;
  /** 空状态文案：有筛选条件时 / 无筛选条件时 */
  emptyText?: { filtered: string; empty: string };
}

type FieldValue = unknown;

interface DisplayFieldProps {
  field: CrudFieldConfig;
  form: FormInstance;
  options: CrudOption[];
}

/** 只读展示字段：按依赖字段当前选中项的附加属性（如合同的 org_name）显示 */
const DisplayField: FC<DisplayFieldProps> = ({ field, form, options }) => {
  const sourceValue = Form.useWatch(field.displayFrom?.field, form);
  const textKey = field.displayFrom?.textKey ?? 'label';
  const matched = options.find(
    (item) =>
      sourceValue !== undefined && String(item.value) === String(sourceValue),
  );
  const text = matched ? String(matched[textKey] ?? matched.label ?? '') : '';
  return (
    <Input
      disabled
      readOnly
      value={text}
      placeholder={field.placeholder ?? '选择后自动带出'}
    />
  );
};

function buildRules(field: CrudFieldConfig): FormRule[] {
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
  if (field.forbidZero) {
    rules.push({
      validator: (_rule: unknown, value: unknown) => {
        if (value === undefined || value === null || value === '') {
          return Promise.resolve();
        }
        return Number(value) === 0
          ? Promise.reject(new Error(`${field.label}不能为 0`))
          : Promise.resolve();
      },
    });
  }
  return rules;
}

function toFormValue(field: CrudFieldConfig, raw: FieldValue): FieldValue {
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

function toPayloadValue(field: CrudFieldConfig, raw: FieldValue): unknown {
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
function resolveTemplateUrl(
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
function findFieldOptions(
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
function normalizeInitialFilters(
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
function initialKeywordInputs(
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

function CrudPage<T extends Record<string, unknown>>({
  title,
  apiBase,
  baseParams,
  columns,
  fields,
  rowKey = 'id',
  modalWidth = 720,
  formMode = 'modal',
  formLayout = 'horizontal',
  formLabelWidth = 120,
  scrollX,
  pageSize = 10,
  twoColumn = true,
  extraActions,
  actionColumnWidth = 130,
  apiRef,
  hideActionColumn = false,
  onUpdated,
  onCreated,
  formExtra,
  afterForm,
  recordFiles,
  toolbarFilters,
  initialFilters,
  emptyText,
}: CrudPageProps<T>) {
  const { message, notification } = App.useApp();
  const actionRef = useRef<ActionType | null>(null);
  const recordFilesRef = useRef<RecordFilesFieldApi | null>(null);
  /**
   * 由发票 OCR 回填的字段集合：原则以 OCR 为准，
   * 先识别后选合同时保留 OCR 值不覆盖并提示差异；用户手工改动该字段后解除标记。
   */
  const ocrFieldsRef = useRef<Set<string>>(new Set());
  const [optionsMap, setOptionsMap] = useState<Record<string, CrudOption[]>>(
    {},
  );
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<T | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const hasToolbarFilters = Boolean(toolbarFilters?.length);
  // 工具栏筛选值：keyword 防抖后才写入，所有筛选值变化都会随 params 触发重新查询
  const [filterValues, setFilterValues] = useState<Record<string, unknown>>(
    () => normalizeInitialFilters(initialFilters),
  );
  const [keywordInputs, setKeywordInputs] = useState<Record<string, string>>(
    () =>
      initialKeywordInputs(
        toolbarFilters,
        normalizeInitialFilters(initialFilters),
      ),
  );
  // 跳转带来的查询参数变化时同步预置筛选与输入框回显（如从单位管理跳到合同列表）
  const initialFiltersKey = JSON.stringify(
    normalizeInitialFilters(initialFilters),
  );
  useEffect(() => {
    const next = JSON.parse(initialFiltersKey) as Record<string, unknown>;
    setFilterValues((prev) =>
      JSON.stringify(prev) === initialFiltersKey ? prev : next,
    );
    setKeywordInputs((prev) => {
      const nextInputs = initialKeywordInputs(toolbarFilters, next);
      return JSON.stringify(prev) === JSON.stringify(nextInputs)
        ? prev
        : nextInputs;
    });
  }, [initialFiltersKey, toolbarFilters]);
  const filterTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>(
    {},
  );

  useEffect(() => {
    const timers = filterTimers.current;
    return () => {
      for (const timer of Object.values(timers)) {
        clearTimeout(timer);
      }
    };
  }, []);

  const setFilterValue = (name: string, value: unknown) => {
    const next = value === '' || value === null ? undefined : value;
    setFilterValues((prev) =>
      prev[name] === next ? prev : { ...prev, [name]: next },
    );
  };

  const handleKeywordInput = (
    name: string,
    value: string,
    debounceMs = 300,
  ) => {
    setKeywordInputs((prev) => ({ ...prev, [name]: value }));
    if (filterTimers.current[name]) {
      clearTimeout(filterTimers.current[name]);
    }
    filterTimers.current[name] = setTimeout(() => {
      setFilterValue(name, value.trim());
    }, debounceMs);
  };

  const hasActiveToolbarFilter = Object.values(filterValues).some(
    (value) => value !== undefined && value !== null && value !== '',
  );

  const renderToolbarFilter = (filter: CrudToolbarFilter) => {
    if (filter.type === 'segmented') {
      const current = filterValues[filter.name];
      return (
        <Segmented
          key={filter.name}
          value={current === undefined ? '' : String(current)}
          onChange={(value) => setFilterValue(filter.name, String(value))}
          options={[
            { label: filter.allLabel ?? '全部', value: '' },
            ...filter.options,
          ]}
        />
      );
    }
    if (filter.type === 'select') {
      const current = filterValues[filter.name];
      return (
        <Select
          key={filter.name}
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          placeholder={filter.placeholder ?? '请选择'}
          options={filter.options}
          value={current === undefined ? undefined : String(current)}
          onChange={(value) => setFilterValue(filter.name, value)}
          style={{ width: filter.width ?? 140 }}
        />
      );
    }
    return (
      <Input
        key={filter.name}
        allowClear
        prefix={<SearchOutlined />}
        placeholder={filter.placeholder ?? '请输入关键字'}
        value={keywordInputs[filter.name] ?? ''}
        onChange={(event) =>
          handleKeywordInput(filter.name, event.target.value, filter.debounceMs)
        }
        style={{ width: filter.width ?? 260 }}
      />
    );
  };

  // 当前需要加载的选项接口（含依赖表单值的动态模板接口）
  const optionsUrls = useMemo(() => {
    const urls = new Set<string>();
    for (const field of fields) {
      if (field.optionsUrl) {
        urls.add(field.optionsUrl);
      }
      if (field.optionsUrlTemplate) {
        const url = resolveTemplateUrl(field.optionsUrlTemplate, formValues);
        if (url) urls.add(url);
      }
    }
    return Array.from(urls);
  }, [fields, formValues]);
  const optionsKey = optionsUrls.join('|');

  useEffect(() => {
    if (!optionsKey) return;
    let cancelled = false;
    for (const url of optionsUrls) {
      request<{ success: boolean; data: CrudOption[] }>(url, {
        method: 'GET',
      })
        .then((res) => {
          if (cancelled) return;
          setOptionsMap((prev) => ({ ...prev, [url]: res.data ?? [] }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey]);

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (record: T) => {
    setEditing(record);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
  };

  const buildInitialValues = (row: T | null) => {
    const values: Record<string, unknown> = {};
    for (const field of fields) {
      if (field.type === 'display') continue;
      const raw = row
        ? row[field.name]
        : field.defaultValue !== undefined
          ? field.defaultValue
          : undefined;
      values[field.name] = toFormValue(field, raw);
    }
    return values;
  };

  // Form 实例复用，第二次打开弹窗时 initialValues 不会重新生效，
  // 因此每次打开都主动重置并按当前记录填充。
  useEffect(() => {
    if (!modalOpen) {
      return;
    }
    const initialValues = buildInitialValues(editing);
    form.resetFields();
    form.setFieldsValue(initialValues);
    ocrFieldsRef.current = new Set();
    setFormValues(initialValues);
  }, [modalOpen, editing, form]);

  /** 字段联动：选中选项带出其它字段、字段变化时清空关联字段 */
  const handleValuesChange = (
    changed: Record<string, unknown>,
    allValues: Record<string, unknown>,
  ) => {
    // 用户直接改动了 OCR 回填字段，视为放弃该字段的识别结果，后续选合同可正常带出覆盖
    for (const name of Object.keys(changed)) {
      ocrFieldsRef.current.delete(name);
    }
    let extra: Record<string, unknown> | null = null;
    const ocrConflicts: string[] = [];
    for (const field of fields) {
      if (!Object.hasOwn(changed, field.name)) {
        continue;
      }
      if (field.clearOnChange?.length) {
        extra = extra ?? {};
        for (const target of field.clearOnChange) {
          extra[target] = undefined;
        }
      }
      if (field.fillFromOption) {
        const selected = changed[field.name];
        if (selected !== undefined && selected !== null && selected !== '') {
          const options = findFieldOptions(field, allValues, optionsMap);
          const matched = options.find(
            (item) => String(item.value) === String(selected),
          );
          if (matched) {
            extra = extra ?? {};
            for (const [target, optionKey] of Object.entries(
              field.fillFromOption,
            )) {
              const rawValue = matched[optionKey];
              const value =
                rawValue === undefined || rawValue === null ? '' : rawValue;
              // 先识别发票后选合同：以 OCR 结果为准，不覆盖，记录双方差异稍后提示
              if (ocrFieldsRef.current.has(target)) {
                const currentText = String(allValues[target] ?? '').trim();
                const nextText = String(value).trim();
                if (currentText && nextText && currentText !== nextText) {
                  const targetLabel =
                    fields.find((item) => item.name === target)?.label ??
                    target;
                  ocrConflicts.push(
                    `${targetLabel}：保留识别值「${currentText}」，合同带出「${nextText}」`,
                  );
                }
                continue;
              }
              extra[target] = value;
            }
          }
        }
      }
      if (field.type === 'select' && field.onChangeNotice) {
        const selected = changed[field.name];
        const matched =
          selected === undefined || selected === null || selected === ''
            ? null
            : (findFieldOptions(field, allValues, optionsMap).find(
                (item) => String(item.value) === String(selected),
              ) ?? null);
        const notice = field.onChangeNotice(matched);
        if (notice) {
          message[notice.type](notice.content);
        }
      }
    }
    let nextValues = allValues;
    if (extra) {
      form.setFieldsValue(extra as never);
      nextValues = { ...allValues, ...extra };
    }
    if (ocrConflicts.length) {
      notification.warning({
        title: '所选合同带出的信息与发票识别结果不一致，已保留识别结果',
        description: (
          <div>
            {ocrConflicts.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        ),
      });
    }
    setFormValues(nextValues);
  };

  const handleSubmit = async () => {
    let values: Record<string, unknown>;
    try {
      values = (await form.validateFields()) as Record<string, unknown>;
    } catch {
      return;
    }
    const payload: Record<string, unknown> = {};
    for (const field of fields) {
      if (field.type === 'display' || field.notSubmit) continue;
      payload[field.name] = toPayloadValue(field, values[field.name]);
    }

    setSaving(true);
    try {
      let savedRecord: T | null = null;
      const id = editing?.[rowKey];
      if (editing && id !== undefined && id !== null) {
        const res = await request<{ success: boolean; data: T }>(
          `${apiBase}/${id}`,
          {
            method: 'PUT',
            data: { ...payload, version: editing.version },
          },
        );
        message.success('已更新');
        savedRecord = res?.data ?? null;
        if (savedRecord) {
          await onUpdated?.(savedRecord, values);
        }
      } else {
        const res = await request<{ success: boolean; data: T }>(apiBase, {
          method: 'POST',
          data: payload,
        });
        message.success('已创建');
        savedRecord = res?.data ?? null;
        if (onCreated) {
          await onCreated(savedRecord, values);
        }
      }
      // 新建态暂存的附件在记录保存成功后补传绑定
      if (recordFiles && recordFilesRef.current) {
        const targetId = savedRecord?.[rowKey] ?? editing?.[rowKey];
        if (targetId !== undefined && targetId !== null) {
          try {
            const result = await recordFilesRef.current.uploadPending(
              Number(targetId),
            );
            if (result.failed > 0) {
              message.warning(
                `有 ${result.failed} 个附件上传失败，请编辑该${title}后重新上传`,
              );
            }
          } catch {
            message.warning(`附件上传失败，请编辑该${title}后重新上传`);
          }
        }
      }
      setModalOpen(false);
      actionRef.current?.reload();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record: T): Promise<boolean> => {
    const id = record[rowKey];
    try {
      const params =
        record.version !== undefined && record.version !== null
          ? { version: record.version }
          : undefined;
      await request(`${apiBase}/${id}`, {
        method: 'DELETE',
        params,
      });
      message.success('已删除');
      actionRef.current?.reload();
      return true;
    } catch {
      // 错误提示由 request errorHandler 统一处理
      return false;
    }
  };

  // 暴露编辑/删除入口，供详情抽屉等外部组件调用
  useEffect(() => {
    if (!apiRef) {
      return;
    }
    apiRef.current = {
      openCreate,
      openEdit,
      remove: handleDelete,
      reload: () => actionRef.current?.reload(),
    };
  });

  const actionColumn: ProColumns<T> = {
    title: '操作',
    dataIndex: 'option',
    valueType: 'option',
    fixed: scrollX ? 'right' : undefined,
    width: actionColumnWidth,
    render: (_, record) => [
      ...(extraActions ? extraActions(record) : []),
      <Button
        key="edit"
        type="link"
        size="small"
        onClick={() => openEdit(record)}
      >
        编辑
      </Button>,
      <Popconfirm
        key="delete"
        title={`确定删除该${title}吗？`}
        okText="删除"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        onConfirm={() => handleDelete(record)}
      >
        <Button type="link" size="small" danger>
          删除
        </Button>
      </Popconfirm>,
    ],
  };

  const tableColumns: ProColumns<T>[] = hideActionColumn
    ? [...columns]
    : [...columns, actionColumn];

  const renderControl = (field: CrudFieldConfig) => {
    switch (field.type) {
      case 'textarea':
        return (
          <Input.TextArea
            rows={3}
            maxLength={field.maxLength}
            placeholder={field.placeholder}
            showCount={Boolean(field.maxLength)}
          />
        );
      case 'number':
      case 'decimal':
        return (
          <InputNumber
            controls={false}
            style={{ width: '100%' }}
            precision={
              field.precision ?? (field.type === 'number' ? 0 : undefined)
            }
            placeholder={field.placeholder}
          />
        );
      case 'date':
        return (
          <DatePicker
            style={{ width: '100%' }}
            placeholder={field.placeholder ?? '请选择日期'}
          />
        );
      case 'select': {
        const options = findFieldOptions(field, formValues, optionsMap);
        return (
          <Select
            options={options}
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder={field.placeholder ?? `请选择${field.label}`}
          />
        );
      }
      case 'radio':
        return (
          <Radio.Group
            block={field.block}
            options={field.options ?? []}
            optionType={field.optionType}
            buttonStyle={field.buttonStyle}
          />
        );
      case 'segmented':
        return <Segmented block={field.block} options={field.options ?? []} />;
      case 'switch':
        return (
          <Switch
            checkedChildren={field.checkedText}
            unCheckedChildren={field.uncheckedText}
          />
        );
      case 'display': {
        const options = findFieldOptions(field, formValues, optionsMap);
        return <DisplayField field={field} form={form} options={options} />;
      }
      default:
        return (
          <Input
            maxLength={field.maxLength}
            placeholder={field.placeholder ?? `请输入${field.label}`}
          />
        );
    }
  };

  /** select 字段 suffix：按当前选中项渲染右侧附加内容（未选中/清空传 null） */
  const renderSelectSuffix = (field: CrudFieldConfig): ReactNode => {
    if (field.type !== 'select' || !field.suffix) {
      return null;
    }
    const options = findFieldOptions(field, formValues, optionsMap);
    const raw = formValues[field.name];
    const selected =
      raw === undefined || raw === null || raw === ''
        ? null
        : (options.find((item) => String(item.value) === String(raw)) ?? null);
    return field.suffix(selected);
  };

  const currentKey = editing ? String(editing[rowKey]) : 'new';
  const colSpan = (field: CrudFieldConfig) =>
    field.span ?? (twoColumn ? 12 : 24);
  const formTitle = editing ? `编辑${title}` : `新建${title}`;
  const isHorizontal = formLayout === 'horizontal';
  const formContent = (
    <Form
      key={currentKey}
      form={form}
      layout={formLayout}
      labelCol={isHorizontal ? { flex: `${formLabelWidth}px` } : undefined}
      wrapperCol={isHorizontal ? { flex: '1 1 0' } : undefined}
      preserve={false}
      initialValues={buildInitialValues(editing)}
      onValuesChange={handleValuesChange}
    >
      <Row gutter={16}>
        {fields.map((field) => {
          const item = (
            <Form.Item
              name={field.type === 'display' ? undefined : field.name}
              label={field.label}
              rules={buildRules(field)}
              valuePropName={field.type === 'switch' ? 'checked' : undefined}
            >
              {renderControl(field)}
            </Form.Item>
          );
          // compact / suffix 均仅包裹 Form.Item 外层，避免打断 Form.Item 对控件的 value/onChange 注入
          const suffix = renderSelectSuffix(field);
          return (
            <Col key={field.name} span={colSpan(field)}>
              {suffix ? (
                // suffix 与控件行顶对齐：图标容器按 32px 控件行高垂直居中（horizontal 布局）
                <Flex gap={8} align="flex-start">
                  <div style={{ flex: 1, minWidth: 0 }}>{item}</div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      height: 32,
                    }}
                  >
                    {suffix}
                  </div>
                </Flex>
              ) : field.type === 'radio' && field.compact ? (
                <ConfigProvider
                  theme={{ components: { Radio: { buttonPaddingInline: 6 } } }}
                >
                  {item}
                </ConfigProvider>
              ) : (
                item
              )}
            </Col>
          );
        })}
      </Row>
      {formExtra ? formExtra({ record: editing, form }) : null}
      {recordFiles ? (
        <div style={{ marginTop: 16 }}>
          <RecordFilesField
            ref={recordFilesRef}
            biz={recordFiles.biz}
            enableOcr={recordFiles.enableOcr}
            recordId={
              editing &&
              editing[rowKey] !== undefined &&
              editing[rowKey] !== null
                ? Number(editing[rowKey])
                : null
            }
            form={form}
            deferUpload
            onOcrApplied={(names) => {
              for (const name of names) {
                ocrFieldsRef.current.add(name);
              }
            }}
          />
        </div>
      ) : null}
    </Form>
  );

  return (
    <>
      <ProTable<T>
        headerTitle={title}
        actionRef={actionRef}
        rowKey={rowKey}
        scroll={scrollX ? { x: scrollX } : undefined}
        pagination={{ defaultPageSize: pageSize }}
        search={hasToolbarFilters ? false : { labelWidth: 'auto' }}
        toolbar={
          hasToolbarFilters
            ? {
                filter: (
                  <Flex align="center" wrap gap={12}>
                    {toolbarFilters?.map(renderToolbarFilter)}
                  </Flex>
                ),
              }
            : undefined
        }
        params={hasToolbarFilters ? filterValues : undefined}
        locale={
          emptyText
            ? {
                emptyText: hasActiveToolbarFilter
                  ? emptyText.filtered
                  : emptyText.empty,
              }
            : undefined
        }
        columns={tableColumns}
        request={async (params, sort) => {
          const sortField = sort
            ? Object.keys(sort).find((key) => sort[key])
            : undefined;
          const sortOrder = sortField ? sort?.[sortField] : undefined;
          const res = await request<{
            success: boolean;
            data: T[];
            total: number;
          }>(apiBase, {
            method: 'GET',
            params: {
              ...baseParams,
              ...params,
              ...(sortField && sortOrder
                ? {
                    sort_field: sortField,
                    sort_order: sortOrder === 'ascend' ? 'asc' : 'desc',
                  }
                : {}),
            },
          });
          return {
            data: res.data,
            total: res.total,
            success: res.success,
          };
        }}
        toolBarRender={() => [
          <Button
            key="create"
            type="primary"
            icon={<PlusOutlined />}
            onClick={openCreate}
          >
            新建{title}
          </Button>,
        ]}
      />
      {formMode === 'drawer' ? (
        <Drawer
          title={formTitle}
          open={modalOpen}
          size={modalWidth}
          onClose={closeModal}
          destroyOnHidden
          footer={
            <Flex justify="flex-end" gap={8}>
              <Button onClick={closeModal}>取消</Button>
              <Button type="primary" loading={saving} onClick={handleSubmit}>
                保存
              </Button>
            </Flex>
          }
        >
          {formContent}
          {afterForm ? afterForm({ record: editing }) : null}
        </Drawer>
      ) : (
        <Modal
          title={formTitle}
          open={modalOpen}
          width={modalWidth}
          onCancel={closeModal}
          onOk={handleSubmit}
          confirmLoading={saving}
          okText="保存"
          cancelText="取消"
          destroyOnHidden
          mask={{ closable: false }}
        >
          {formContent}
          {afterForm ? afterForm({ record: editing }) : null}
        </Modal>
      )}
    </>
  );
}

export default CrudPage;
