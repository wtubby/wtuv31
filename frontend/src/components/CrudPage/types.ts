/** CrudPage 字段与工具栏的类型定义（与渲染实现分离，便于纯函数独立测试） */
import type { FormRule } from 'antd';
import type { ReactNode } from 'react';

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
  /** 数值范围，同时用于 InputNumber 约束与表单校验 */
  min?: number;
  max?: number;
  /** 字段追加校验规则；跨字段规则需同时声明 dependencies */
  rules?: FormRule[];
  dependencies?: string[];
  /** 日期不得早于另一字段 */
  notBefore?: { field: string; message: string };
  /** 控件只读禁用，值仍随表单提交 */
  disabled?: boolean;
  /** 仅编辑态渲染并提交（新建时隐藏，如合同名称快照修订字段） */
  editOnly?: boolean;
  /**
   * 按提交时的表单值决定该字段是否随新增/编辑 payload 提交。
   * 返回 false 时不提交，由后端保持原有值（如合同名称仅在开启修订时提交）。
   */
  submitWhen?: (values: Record<string, unknown>) => boolean;
  /**
   * 文本类字段只读（仍可聚焦与复制，值随表单提交）。
   * 传函数时按当前表单值动态判定（如已选择收款账户后，账户三项改为只读快照）。
   */
  readOnly?: boolean | ((values: Record<string, unknown>) => boolean);
  /**
   * 数值型字段禁止录入 0（发票金额等业务上不允许 0 的字段）。
   * 注意：与负数兼容，不要用 InputNumber 的 min 表达“不等于 0”。
   */
  forbidZero?: boolean;
  /** 栅格宽度（1-24），默认 12 */
  span?: number;
  /** 编辑时禁用；传函数时按编辑记录动态判定（如存在下游记录时禁用主体选择） */
  disabledOnEdit?:
    | boolean
    | ((record: Record<string, unknown> | null) => boolean);
  /**
   * 字段级辅助说明（渲染在控件下方 Form.Item extra）：
   * 传函数时可按当前表单值、编辑记录与选项动态渲染提示。
   */
  extra?: ReactNode | ((context: CrudFieldExtraContext) => ReactNode);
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

/** 字段级 extra 动态渲染上下文 */
export interface CrudFieldExtraContext {
  values: Record<string, unknown>;
  record: Record<string, unknown> | null;
  options: CrudOption[];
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
