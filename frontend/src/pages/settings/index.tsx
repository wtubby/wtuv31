import {
  AppstoreOutlined,
  CloudUploadOutlined,
  ScanOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import {
  App,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Menu,
  Row,
  Space,
  Spin,
  Switch,
  Typography,
} from 'antd';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SettingItem } from '@/api/settings';
import { querySettings, updateSetting } from '@/api/settings';
import { useAppSettings } from '@/stores/appSettingsStore';

const BASIC_KEYS = new Set(['system_name', 'system_logo']);

function isInvoiceOcrKey(key: string): boolean {
  return key === 'is_ocr_enabled' || key.startsWith('ocr_');
}

interface SettingGroupDef {
  key: string;
  label: string;
  icon: ReactNode;
  description: string;
  match: (item: SettingItem) => boolean;
}

const GROUP_DEFS: SettingGroupDef[] = [
  {
    key: 'basic',
    label: '基础设置',
    icon: <SettingOutlined />,
    description: '系统名称、Logo 等基础信息展示配置。',
    match: (item) => BASIC_KEYS.has(item.setting_key),
  },
  {
    key: 'invoice-ocr',
    label: '发票识别',
    icon: <ScanOutlined />,
    description:
      '配置发票上传时的百度智能云 OCR 增值税发票识别；识别开关与 API 凭据仅在发票上传时使用。',
    match: (item) => isInvoiceOcrKey(item.setting_key),
  },
  {
    key: 'upload',
    label: '文件上传',
    icon: <CloudUploadOutlined />,
    description: '配置附件存储目录、单个文件大小上限与允许上传的文件后缀。',
    match: (item) => item.setting_key.startsWith('upload_'),
  },
  {
    key: 'other',
    label: '其他设置',
    icon: <AppstoreOutlined />,
    description: '未归入以上分类的其他系统参数。',
    match: (item) =>
      !BASIC_KEYS.has(item.setting_key) &&
      !isInvoiceOcrKey(item.setting_key) &&
      !item.setting_key.startsWith('upload_'),
  },
];

type SettingFormValue = string | number | boolean | null | undefined;
type SettingFormValues = Record<string, SettingFormValue>;

function toFormValue(setting: SettingItem): SettingFormValue {
  const raw = setting.setting_value;
  if (setting.value_type === 'boolean') {
    return raw === 'true' || raw === '1';
  }
  if (setting.value_type === 'number') {
    if (raw === null || raw === undefined || raw === '') {
      return undefined;
    }
    const num = Number(raw);
    return Number.isFinite(num) ? num : undefined;
  }
  return raw ?? '';
}

function buildFormValues(settings: SettingItem[]): SettingFormValues {
  const values: SettingFormValues = {};
  for (const setting of settings) {
    values[setting.setting_key] = toFormValue(setting);
  }
  return values;
}

function serializeFormValue(
  setting: SettingItem,
  raw: SettingFormValue,
): string | null {
  if (setting.value_type === 'boolean') {
    return raw ? 'true' : 'false';
  }
  if (setting.value_type === 'number') {
    if (raw === undefined || raw === null || raw === '') {
      return null;
    }
    return String(raw);
  }
  if (raw === undefined || raw === null) {
    return null;
  }
  const text = String(raw);
  return text === '' ? null : text;
}

function normalizeExisting(setting: SettingItem): string | null {
  if (setting.value_type === 'boolean') {
    return setting.setting_value === 'true' || setting.setting_value === '1'
      ? 'true'
      : 'false';
  }
  if (setting.value_type === 'number') {
    const raw = setting.setting_value;
    if (raw === null || raw === undefined || raw === '') {
      return null;
    }
    const num = Number(raw);
    return Number.isFinite(num) ? String(num) : String(raw);
  }
  const raw = setting.setting_value;
  return raw === null || raw === undefined || raw === '' ? null : String(raw);
}

function isSecretKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.includes('api_key') || lower.includes('secret');
}

function renderSettingControl(setting: SettingItem) {
  if (setting.value_type === 'boolean') {
    return (
      <Switch
        checkedChildren="开启"
        unCheckedChildren="关闭"
        style={{ minWidth: 72 }}
      />
    );
  }
  if (setting.value_type === 'number') {
    if (setting.setting_key === 'upload_max_size_mb') {
      return (
        <Flex align="center" gap="small">
          <InputNumber
            controls={false}
            min={0}
            placeholder="请输入数字"
            style={{ flex: 1 }}
          />
          <Typography.Text type="secondary">MB</Typography.Text>
        </Flex>
      );
    }
    return (
      <InputNumber
        controls={false}
        min={0}
        placeholder="请输入数字"
        style={{ width: '100%' }}
      />
    );
  }

  const placeholderByKey: Record<string, string> = {
    system_name: '请输入系统名称',
    system_logo: '请输入图片 URL，可留空',
    upload_root: '例如 uploads 或绝对路径',
    ocr_api_key: '请输入百度智能云 OCR 应用的 API Key',
    ocr_secret_key: '请输入百度智能云 OCR 应用的 Secret Key',
  };
  const placeholder = placeholderByKey[setting.setting_key] ?? '请输入设置值';

  if (isSecretKey(setting.setting_key)) {
    return (
      <Input.Password
        maxLength={1000}
        autoComplete="off"
        placeholder={placeholder}
      />
    );
  }
  if (
    setting.value_type === 'json' ||
    setting.setting_key === 'upload_allowed_ext'
  ) {
    return (
      <Input.TextArea
        rows={setting.value_type === 'json' ? 4 : 2}
        maxLength={1000}
        showCount
        placeholder={
          setting.setting_key === 'upload_allowed_ext'
            ? '如：pdf,jpg,png（逗号分隔，不含点）'
            : '请输入 JSON 内容'
        }
      />
    );
  }
  return <Input maxLength={1000} placeholder={placeholder} />;
}

interface SettingGroupFormProps {
  settings: SettingItem[];
  onSaved: () => Promise<void>;
}

const SettingGroupForm: React.FC<SettingGroupFormProps> = ({
  settings,
  onSaved,
}) => {
  const { message } = App.useApp();
  const [form] = Form.useForm<SettingFormValues>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    form.setFieldsValue(buildFormValues(settings));
  }, [settings, form]);

  const handleReset = () => {
    form.setFieldsValue(buildFormValues(settings));
  };

  const handleSubmit = async (values: SettingFormValues) => {
    const changes: { setting: SettingItem; nextValue: string | null }[] = [];
    for (const setting of settings) {
      const nextValue = serializeFormValue(
        setting,
        values[setting.setting_key],
      );
      if (nextValue !== normalizeExisting(setting)) {
        changes.push({ setting, nextValue });
      }
    }

    if (changes.length === 0) {
      message.info('当前设置未发生变化');
      return;
    }

    setSaving(true);
    let savedCount = 0;
    try {
      for (const { setting, nextValue } of changes) {
        await updateSetting(setting.id, {
          setting_value: nextValue,
          version: setting.version,
        });
        savedCount += 1;
      }
      message.success(`已保存 ${savedCount} 项设置`);
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSaving(false);
      await onSaved();
    }
  };

  return (
    <Form<SettingFormValues>
      form={form}
      layout="horizontal"
      labelCol={{ flex: '150px' }}
      wrapperCol={{ flex: '1 1 0' }}
      labelAlign="left"
      colon={false}
      style={{ maxWidth: 780 }}
      onFinish={handleSubmit}
    >
      {settings.map((setting) => (
        <Form.Item
          key={setting.setting_key}
          name={setting.setting_key}
          label={setting.label || setting.setting_key}
          valuePropName={setting.value_type === 'boolean' ? 'checked' : 'value'}
          extra={
            setting.description ? (
              <Typography.Text type="secondary">
                {setting.description}
              </Typography.Text>
            ) : undefined
          }
        >
          {renderSettingControl(setting)}
        </Form.Item>
      ))}
      <Flex justify="flex-end" gap="small">
        <Button onClick={handleReset}>重置</Button>
        <Button type="primary" htmlType="submit" loading={saving}>
          保存设置
        </Button>
      </Flex>
    </Form>
  );
};

const SystemPage: React.FC = () => {
  const [settings, setSettings] = useState<SettingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeKey, setActiveKey] = useState<string>('basic');
  const { refreshSettings } = useAppSettings();

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await querySettings({ current: 1, pageSize: 100 });
      setSettings(res.data ?? []);
    } catch {
      setSettings([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSaved = useCallback(async () => {
    await Promise.all([loadSettings(), refreshSettings()]);
  }, [loadSettings, refreshSettings]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const groups = useMemo(() => {
    const assigned = new Set<string>();
    return GROUP_DEFS.map((def) => {
      let items: SettingItem[];
      if (def.key === 'other') {
        items = settings.filter((item) => !assigned.has(item.setting_key));
      } else {
        items = settings.filter((item) => def.match(item));
        for (const item of items) {
          assigned.add(item.setting_key);
        }
      }
      return { ...def, items };
    }).filter((group) => group.items.length > 0);
  }, [settings]);

  const currentKey = groups.some((group) => group.key === activeKey)
    ? activeKey
    : (groups[0]?.key ?? '');
  const selectedGroup = groups.find((group) => group.key === currentKey);

  const menuItems: MenuProps['items'] = useMemo(
    () =>
      groups.map((group) => ({
        key: group.key,
        icon: group.icon,
        label: group.label,
      })),
    [groups],
  );

  if (loading && settings.length === 0) {
    return (
      <Flex align="center" justify="center" style={{ minHeight: 320 }}>
        <Spin size="large" />
      </Flex>
    );
  }

  if (groups.length === 0) {
    return (
      <Card>
        <Empty description="暂无系统设置" />
      </Card>
    );
  }

  return (
    <Flex vertical gap="middle">
      <Typography.Title level={4} style={{ margin: 0 }}>
        系统设置
      </Typography.Title>
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} sm={6} lg={5} xl={4}>
          <Card styles={{ body: { padding: 8 } }}>
            <Menu
              mode="inline"
              selectedKeys={[currentKey]}
              items={menuItems}
              onClick={({ key }) => setActiveKey(key)}
              style={{ borderInlineEnd: 0 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={18} lg={19} xl={20}>
          {selectedGroup ? (
            <Card
              title={
                <Space size={8}>
                  {selectedGroup.icon}
                  <span>{selectedGroup.label}</span>
                </Space>
              }
            >
              <Flex vertical gap="middle">
                <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
                  {selectedGroup.description}
                </Typography.Paragraph>
                <Divider style={{ margin: 0 }} />
                <SettingGroupForm
                  key={selectedGroup.key}
                  settings={selectedGroup.items}
                  onSaved={handleSaved}
                />
              </Flex>
            </Card>
          ) : (
            <Card>
              <Empty description="请选择左侧设置分类" />
            </Card>
          )}
        </Col>
      </Row>
    </Flex>
  );
};

export default SystemPage;
