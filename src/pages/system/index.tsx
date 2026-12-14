import type { ProColumns } from '@ant-design/pro-components';
import type { CrudFieldConfig } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';

interface SettingRow {
  id: number;
  version: number;
  setting_key: string;
  setting_value?: string | null;
  value_type: string;
  [key: string]: any;
}

const VALUE_TYPE_OPTIONS = [
  { label: '文本', value: 'string' },
  { label: '布尔', value: 'boolean' },
  { label: '数字', value: 'number' },
  { label: 'JSON', value: 'json' },
];
const VALUE_TYPE_ENUM: Record<string, { text: string }> = Object.fromEntries(
  VALUE_TYPE_OPTIONS.map((item) => [item.value, { text: item.label }]),
);
const BOOLEAN_VALUE_ENUM = {
  '1': { text: '是', status: 'Success' as const },
  '0': { text: '否', status: 'Default' as const },
};

const columns: ProColumns<SettingRow>[] = [
  {
    title: '关键字',
    dataIndex: 'keyword',
    hideInTable: true,
    fieldProps: { placeholder: '设置键 / 中文名称' },
  },
  {
    title: '设置键',
    dataIndex: 'setting_key',
    width: 180,
    search: false,
    ellipsis: true,
  },
  {
    title: '中文名称',
    dataIndex: 'label',
    width: 160,
    search: false,
    render: (_, record) => record.label || '-',
  },
  {
    title: '设置值',
    dataIndex: 'setting_value',
    width: 260,
    search: false,
    ellipsis: true,
    render: (_, record) =>
      record.setting_value === null || record.setting_value === undefined
        ? '-'
        : record.setting_value,
  },
  {
    title: '值类型',
    dataIndex: 'value_type',
    width: 100,
    valueEnum: VALUE_TYPE_ENUM,
  },
  {
    title: '登录前可读',
    dataIndex: 'is_public',
    width: 110,
    search: false,
    valueEnum: BOOLEAN_VALUE_ENUM,
  },
  {
    title: '排序',
    dataIndex: 'sort_order',
    width: 80,
    search: false,
    align: 'right',
  },
];

const fields: CrudFieldConfig[] = [
  {
    name: 'setting_key',
    label: '设置键',
    type: 'text',
    required: true,
    maxLength: 64,
    disabledOnEdit: true,
  },
  {
    name: 'value_type',
    label: '值类型',
    type: 'select',
    defaultValue: 'string',
    options: VALUE_TYPE_OPTIONS,
  },
  { name: 'label', label: '中文名称', type: 'text', maxLength: 100 },
  { name: 'description', label: '说明', type: 'text', maxLength: 200 },
  {
    name: 'sort_order',
    label: '排序',
    type: 'number',
    defaultValue: 0,
  },
  {
    name: 'is_public',
    label: '登录前可读',
    type: 'radio',
    defaultValue: 0,
    options: [
      { label: '否', value: 0 },
      { label: '是', value: 1 },
    ],
  },
  {
    name: 'setting_value',
    label: '设置值',
    type: 'textarea',
    maxLength: 1000,
    span: 24,
  },
];

const SystemPage: React.FC = () => (
  <CrudPage<SettingRow>
    title="系统设置"
    apiBase="/api/system"
    columns={columns}
    fields={fields}
    scrollX={1100}
  />
);

export default SystemPage;
