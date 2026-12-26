import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { ProTable } from '@ant-design/pro-components';
import type { FormInstance } from 'antd';
import {
  Alert,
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
  Tag,
  Typography,
} from 'antd';
import type { FC, ReactNode } from 'react';
import {
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { RecordBiz } from '@/api/recordFiles';
import { request } from '@/api/request';
import RecordFilesField, {
  type RecordFilesFieldApi,
} from '../RecordFilesField';
import {
  buildRules,
  findFieldOptions,
  initialKeywordInputs,
  normalizeInitialFilters,
  resolveTemplateUrl,
  toFormValue,
  toPayloadValue,
} from './fieldUtils';
import type { CrudFieldConfig, CrudOption, CrudToolbarFilter } from './types';

export type {
  CrudChangeNotice,
  CrudFieldConfig,
  CrudFieldExtraContext,
  CrudFieldType,
  CrudOption,
  CrudToolbarFilter,
  CrudToolbarFilterOption,
} from './types';

export interface CrudPageApi<T> {
  openCreate: () => void;
  openEdit: (record: T) => void;
  /** 删除记录，成功返回 true */
  remove: (record: T) => Promise<boolean>;
  /** 重新加载列表（供详情抽屉等外部入口在数据变更后刷新） */
  reload: () => void;
}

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
  /** 固定表格密度；设置后隐藏工具栏密度切换 */
  tableSize?: 'large' | 'middle' | 'small';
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
  /** 是否允许新建、编辑、删除与附件写入，默认 true */
  canEdit?: boolean;
  /** 保存前业务守卫；返回错误文案时阻止提交 */
  beforeSubmit?: (context: {
    record: T | null;
    values: Record<string, unknown>;
  }) => string | null | Promise<string | null>;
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
    /** 附件上传使用拖拽区域（默认按钮式，按模块逐步启用） */
    dragUpload?: boolean;
  };
  /** 工具栏内联筛选（配置后隐藏顶部搜索表单，筛选值变化自动回第一页并重新查询） */
  toolbarFilters?: CrudToolbarFilter[];
  /** 工具栏筛选初始值（用于从其它页面带查询参数跳转进来时预置筛选） */
  initialFilters?: Record<string, unknown>;
  /** 空状态文案：有筛选条件时 / 无筛选条件时 */
  emptyText?: { filtered: string; empty: string };
}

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
  return text ? (
    <Typography.Text>{text}</Typography.Text>
  ) : (
    <Typography.Text type="secondary">
      {field.placeholder ?? '选择后自动带出'}
    </Typography.Text>
  );
};

/** 字段变化时需要清空的关联字段值 */
function collectClearedValues(field: CrudFieldConfig): Record<string, unknown> {
  const cleared: Record<string, unknown> = {};
  for (const target of field.clearOnChange ?? []) {
    cleared[target] = undefined;
  }
  return cleared;
}

/** 当前选中项对应的选项（未选中或已清空返回 null） */
function findSelectedOption(
  field: CrudFieldConfig,
  selected: unknown,
  values: Record<string, unknown>,
  optionsMap: Record<string, CrudOption[]>,
): CrudOption | null {
  if (selected === undefined || selected === null || selected === '') {
    return null;
  }
  const options = findFieldOptions(field, values, optionsMap);
  return (
    options.find((item) => String(item.value) === String(selected)) ?? null
  );
}

/**
 * 选项附加属性回填：把选中项上的属性写入其它字段。
 * 先识别发票后选合同时以 OCR 结果为准，不覆盖，并记录双方差异稍后提示。
 */
function collectFilledValues(
  field: CrudFieldConfig,
  matched: CrudOption | null,
  ocrFields: Set<string>,
  currentValues: Record<string, unknown>,
  fields: CrudFieldConfig[],
): { values: Record<string, unknown>; conflicts: string[] } {
  const values: Record<string, unknown> = {};
  const conflicts: string[] = [];
  if (!matched || !field.fillFromOption) {
    return { values, conflicts };
  }
  for (const [target, optionKey] of Object.entries(field.fillFromOption)) {
    const rawValue = matched[optionKey];
    const value = rawValue === undefined || rawValue === null ? '' : rawValue;
    if (ocrFields.has(target)) {
      const currentText = String(currentValues[target] ?? '').trim();
      const nextText = String(value).trim();
      if (currentText && nextText && currentText !== nextText) {
        const targetLabel =
          fields.find((item) => item.name === target)?.label ?? target;
        conflicts.push(
          `${targetLabel}：保留识别值「${currentText}」，合同带出「${nextText}」`,
        );
      }
      continue;
    }
    values[target] = value;
  }
  return { values, conflicts };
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
  tableSize,
  twoColumn = true,
  extraActions,
  actionColumnWidth = 130,
  apiRef,
  hideActionColumn = false,
  canEdit = true,
  beforeSubmit,
  onUpdated,
  onCreated,
  formExtra,
  afterForm,
  recordFiles,
  toolbarFilters,
  initialFilters,
  emptyText,
}: CrudPageProps<T>) {
  const { message, modal, notification } = App.useApp();
  const formId = useId();
  const actionRef = useRef<ActionType | null>(null);
  const submitLockRef = useRef(false);
  const recordFilesRef = useRef<RecordFilesFieldApi | null>(null);
  /**
   * 由发票 OCR 回填的字段集合：原则以 OCR 为准，
   * 先识别后选合同时保留 OCR 值不覆盖并提示差异；用户手工改动该字段后解除标记。
   */
  const ocrFieldsRef = useRef<Set<string>>(new Set());
  /**
   * 已提示过的「字段:值」组合：编辑抽屉首次打开与用户手动切换选项时共用，
   * 避免同一条提示重复弹出。
   */
  const noticeShownRef = useRef<Set<string>>(new Set());
  const [ocrFilledFields, setOcrFilledFields] = useState<Set<string>>(
    new Set(),
  );
  const [optionsMap, setOptionsMap] = useState<Record<string, CrudOption[]>>(
    {},
  );
  const [optionsErrors, setOptionsErrors] = useState<Record<string, boolean>>(
    {},
  );
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsReloadToken, setOptionsReloadToken] = useState(0);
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
    setOptionsLoading(true);
    const requests = optionsUrls.map((url) =>
      request<{ success: boolean; data: CrudOption[] }>(url, {
        method: 'GET',
      })
        .then((res) => {
          if (cancelled) return;
          setOptionsMap((prev) => ({ ...prev, [url]: res.data ?? [] }));
          setOptionsErrors((prev) => ({ ...prev, [url]: false }));
        })
        .catch(() => {
          if (!cancelled) {
            setOptionsErrors((prev) => ({ ...prev, [url]: true }));
          }
        }),
    );
    void Promise.all(requests).finally(() => {
      if (!cancelled) setOptionsLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey, optionsReloadToken]);
  // 只判定当前表单仍在使用的选项地址：切走的历史地址若失败会让告警常驻顶部
  const hasOptionsError = optionsUrls.some((url) => optionsErrors[url]);

  // 选项地址随合同等模板参数变化，缓存按活跃地址裁剪，避免只增不减
  useEffect(() => {
    const active = new Set(optionsUrls);
    const prune = <T,>(prev: Record<string, T>) => {
      const kept = Object.keys(prev).filter((url) => active.has(url));
      if (kept.length === Object.keys(prev).length) return prev;
      return Object.fromEntries(kept.map((url) => [url, prev[url]]));
    };
    setOptionsMap(prune);
    setOptionsErrors(prune);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey]);

  const openCreate = () => {
    if (!canEdit) return;
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (record: T) => {
    if (!canEdit) return;
    setEditing(record);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    const hasPendingFiles =
      (recordFilesRef.current?.getPendingCount() ?? 0) > 0;
    // OCR 与账户选择走 setFieldsValue 回填，不会标记字段 touched，需单独计入脏判定
    const hasAutoFilled = ocrFieldsRef.current.size > 0;
    if (!form.isFieldsTouched() && !hasPendingFiles && !hasAutoFilled) {
      setModalOpen(false);
      return;
    }
    modal.confirm({
      title: '放弃未保存的修改？',
      content: hasPendingFiles
        ? '当前表单和暂存附件尚未保存，关闭后这些内容将丢失。'
        : hasAutoFilled
          ? '自动带出的内容尚未保存，关闭后这些内容将丢失。'
          : '当前表单有尚未保存的修改，关闭后这些内容将丢失。',
      okText: '放弃修改',
      cancelText: '继续编辑',
      okButtonProps: { danger: true },
      onOk: () => setModalOpen(false),
    });
  };

  const buildInitialValues = (row: T | null) => {
    const values: Record<string, unknown> = {};
    for (const field of fields) {
      if (field.type === 'display') continue;
      if (field.editOnly && !row) continue;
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
    // 每次打开抽屉都重置提示记录，让编辑态的补提示可以重新触发一次
    noticeShownRef.current = new Set();
    setOcrFilledFields(new Set());
    setFormValues(initialValues);
  }, [modalOpen, editing, form]);

  /**
   * 编辑抽屉打开后按已保存的值补一次 onChangeNotice 提示：
   * 表单回填走 setFieldsValue，不会触发 select 的 onChange，
   * 因此不主动补提示的话，编辑态看不到已选合同的异常提示（如担保过期）。
   * 选项尚未加载完成时跳过，等 optionsMap 更新后再补。
   */
  useEffect(() => {
    if (!modalOpen || !editing) {
      return;
    }
    for (const field of fields) {
      if (field.type !== 'select' || !field.onChangeNotice) {
        continue;
      }
      const value = form.getFieldValue(field.name);
      if (value === undefined || value === null || value === '') {
        continue;
      }
      const matched = findSelectedOption(
        field,
        value,
        form.getFieldsValue(),
        optionsMap,
      );
      if (!matched) {
        continue;
      }
      const noticeKey = `${field.name}:${String(value)}`;
      if (noticeShownRef.current.has(noticeKey)) {
        continue;
      }
      noticeShownRef.current.add(noticeKey);
      const notice = field.onChangeNotice(matched);
      if (notice) {
        message[notice.type](notice.content);
      }
    }
  }, [modalOpen, editing, optionsMap, fields, form, message]);

  /** 字段联动：选中选项带出其它字段、字段变化时清空关联字段 */
  const handleValuesChange = (
    changed: Record<string, unknown>,
    allValues: Record<string, unknown>,
  ) => {
    // 用户直接改动了 OCR 回填字段，视为放弃该字段的识别结果，后续选合同可正常带出覆盖
    const changedNames = Object.keys(changed);
    for (const name of changedNames) {
      ocrFieldsRef.current.delete(name);
    }
    setOcrFilledFields((prev) => {
      if (!changedNames.some((name) => prev.has(name))) return prev;
      const next = new Set(prev);
      for (const name of changedNames) next.delete(name);
      return next;
    });
    let extra: Record<string, unknown> | null = null;
    const ocrConflicts: string[] = [];
    for (const field of fields) {
      if (!Object.hasOwn(changed, field.name)) {
        continue;
      }
      const cleared = collectClearedValues(field);
      if (Object.keys(cleared).length > 0) {
        extra = { ...(extra ?? {}), ...cleared };
      }
      const matched = findSelectedOption(
        field,
        changed[field.name],
        allValues,
        optionsMap,
      );
      const filled = collectFilledValues(
        field,
        matched,
        ocrFieldsRef.current,
        allValues,
        fields,
      );
      if (Object.keys(filled.values).length > 0) {
        extra = { ...(extra ?? {}), ...filled.values };
      }
      ocrConflicts.push(...filled.conflicts);
      if (field.type === 'select' && field.onChangeNotice) {
        // 记录已提示的组合，避免后续选项刷新时对同一取值重复提示
        noticeShownRef.current.add(
          `${field.name}:${String(changed[field.name])}`,
        );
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

  const handleSubmit = async (values: Record<string, unknown>) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSaving(true);
    try {
      let guardMessage: string | null = null;
      try {
        guardMessage =
          (await beforeSubmit?.({ record: editing, values })) ?? null;
      } catch {
        message.warning('保存前校验失败，请稍后重试');
        return;
      }
      if (guardMessage) {
        message.warning(guardMessage);
        return;
      }
      const payload: Record<string, unknown> = {};
      for (const field of fields) {
        if (field.type === 'display' || field.notSubmit) continue;
        if (field.editOnly && !editing) continue;
        if (field.submitWhen && !field.submitWhen(values)) continue;
        payload[field.name] = toPayloadValue(field, values[field.name]);
      }

      let savedRecord: T | null = null;
      // 联动回调失败只降级提示：记录已落库，不能因此把表单卡在抽屉里
      let sideEffectFailed = false;
      const runSideEffect = async (action: () => unknown) => {
        try {
          await action();
        } catch {
          sideEffectFailed = true;
        }
      };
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
        const updated = savedRecord;
        if (updated) {
          await runSideEffect(() => onUpdated?.(updated, values));
        }
      } else {
        const res = await request<{ success: boolean; data: T }>(apiBase, {
          method: 'POST',
          data: payload,
        });
        message.success('已创建');
        savedRecord = res?.data ?? null;
        if (onCreated) {
          await runSideEffect(() => onCreated(savedRecord, values));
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
      if (sideEffectFailed) {
        message.warning('数据已保存，但页面刷新失败，请手动刷新');
      }
      setModalOpen(false);
      actionRef.current?.reload();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (record: T): Promise<boolean> => {
    if (!canEdit) return false;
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

  // 暴露编辑/删除入口，供详情抽屉等外部组件调用（卸载时由 React 置空，不留过期闭包）
  useImperativeHandle(apiRef, () => ({
    openCreate,
    openEdit,
    remove: handleDelete,
    reload: () => actionRef.current?.reload(),
  }));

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

  const tableColumns: ProColumns<T>[] =
    hideActionColumn || !canEdit ? [...columns] : [...columns, actionColumn];

  /** 字段是否只读：readOnly 可传函数按当前表单值动态判定 */
  const isReadOnly = (field: CrudFieldConfig): boolean =>
    typeof field.readOnly === 'function'
      ? Boolean(field.readOnly(formValues))
      : Boolean(field.readOnly);

  /** 字段是否禁用：disabled 静态，disabledOnEdit 可按编辑记录动态判定 */
  const isDisabled = (field: CrudFieldConfig): boolean => {
    if (field.disabled) return true;
    if (!editing || !field.disabledOnEdit) return false;
    return typeof field.disabledOnEdit === 'function'
      ? Boolean(field.disabledOnEdit(editing as Record<string, unknown> | null))
      : field.disabledOnEdit;
  };

  const renderControl = (field: CrudFieldConfig) => {
    switch (field.type) {
      case 'textarea':
        return (
          <Input.TextArea
            rows={3}
            maxLength={field.maxLength}
            placeholder={field.placeholder}
            showCount={Boolean(field.maxLength)}
            readOnly={isReadOnly(field)}
          />
        );
      case 'number':
      case 'decimal':
        return (
          <InputNumber
            controls={false}
            disabled={isDisabled(field)}
            style={{ width: '100%' }}
            min={field.min}
            max={field.max}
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
        const disabled = isDisabled(field);
        return (
          <Select
            options={options}
            allowClear={!disabled}
            disabled={disabled}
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
            readOnly={isReadOnly(field)}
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

  /** 字段级 extra：合并 OCR 标签与字段配置的动态辅助说明 */
  const renderFieldExtra = (field: CrudFieldConfig): ReactNode => {
    const ocrNode = ocrFilledFields.has(field.name) ? (
      <Tag color="success">已识别，请核对</Tag>
    ) : null;
    const customNode =
      typeof field.extra === 'function'
        ? field.extra({
            values: formValues,
            record: editing as Record<string, unknown> | null,
            options: findFieldOptions(field, formValues, optionsMap),
          })
        : field.extra;
    if (!ocrNode && !customNode) return undefined;
    if (ocrNode && customNode) {
      return (
        <Flex vertical gap={2}>
          {ocrNode}
          {customNode}
        </Flex>
      );
    }
    return customNode ?? ocrNode ?? undefined;
  };

  const currentKey = editing ? String(editing[rowKey]) : 'new';
  const colSpan = (field: CrudFieldConfig) =>
    field.span ?? (twoColumn ? 12 : 24);
  const formTitle = editing ? `编辑${title}` : `新建${title}`;
  const isHorizontal = formLayout === 'horizontal';
  const recordFilesContent = recordFiles ? (
    <div
      style={{
        marginTop: recordFiles.enableOcr ? 0 : 16,
        marginBottom: recordFiles.enableOcr ? 16 : 0,
      }}
    >
      <RecordFilesField
        ref={recordFilesRef}
        biz={recordFiles.biz}
        enableOcr={recordFiles.enableOcr}
        dragUpload={recordFiles.dragUpload}
        readOnly={!canEdit}
        recordId={
          editing && editing[rowKey] !== undefined && editing[rowKey] !== null
            ? Number(editing[rowKey])
            : null
        }
        form={form}
        deferUpload
        onOcrApplied={(names) => {
          for (const name of names) {
            ocrFieldsRef.current.add(name);
          }
          setOcrFilledFields((prev) => {
            const next = new Set(prev);
            for (const name of names) next.add(name);
            return next;
          });
        }}
      />
    </div>
  ) : null;
  const formContent = (
    <Form
      id={formId}
      key={currentKey}
      form={form}
      layout={formLayout}
      labelCol={isHorizontal ? { flex: `${formLabelWidth}px` } : undefined}
      wrapperCol={isHorizontal ? { flex: '1 1 0' } : undefined}
      preserve={false}
      initialValues={buildInitialValues(editing)}
      scrollToFirstError
      onFinish={handleSubmit}
      onValuesChange={handleValuesChange}
    >
      {hasOptionsError ? (
        <Alert
          type="error"
          showIcon
          title="部分选项加载失败，已保留可用内容，请重试"
          style={{ marginBottom: 16 }}
          action={
            <Button
              size="small"
              loading={optionsLoading}
              onClick={() => setOptionsReloadToken((prev) => prev + 1)}
            >
              重试
            </Button>
          }
        />
      ) : null}
      {recordFiles?.enableOcr ? recordFilesContent : null}
      <Row gutter={16}>
        {fields.map((field) => {
          if (field.editOnly && !editing) return null;
          const item = (
            <Form.Item
              name={field.type === 'display' ? undefined : field.name}
              label={field.label}
              extra={renderFieldExtra(field)}
              rules={buildRules(field)}
              dependencies={
                // display 字段没有 name，antd v6 下设置 dependencies 会导致 children 不渲染
                field.type === 'display'
                  ? undefined
                  : [
                      ...(field.dependencies ?? []),
                      ...(field.notBefore ? [field.notBefore.field] : []),
                    ]
              }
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
      {!recordFiles?.enableOcr ? recordFilesContent : null}
    </Form>
  );

  return (
    <>
      <ProTable<T>
        headerTitle={title}
        actionRef={actionRef}
        rowKey={rowKey}
        size={tableSize}
        options={tableSize ? { density: false } : undefined}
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
        toolBarRender={() =>
          canEdit
            ? [
                <Button
                  key="create"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={openCreate}
                >
                  新建{title}
                </Button>,
              ]
            : []
        }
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
              <Button
                type="primary"
                htmlType="submit"
                form={formId}
                loading={saving}
              >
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
          confirmLoading={saving}
          okButtonProps={{ htmlType: 'submit', form: formId }}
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
