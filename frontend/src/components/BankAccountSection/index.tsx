import { PlusOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Col,
  Empty,
  Flex,
  Form,
  Input,
  Listy,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Spin,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { FC } from 'react';
import { useCallback, useEffect, useState } from 'react';
import type {
  BankAccountFormValues,
  BankAccountItem,
  BankAccountOwnerType,
} from '@/api/bankAccounts';
import {
  createBankAccount,
  deleteBankAccount,
  queryBankAccounts,
  updateBankAccount,
} from '@/api/bankAccounts';
import { BANK_ACCOUNT_STATUS_OPTIONS } from '@/constants/enums';

export interface BankAccountOwner {
  id: number;
  name?: string | null;
}

export interface BankAccountSectionProps {
  /** 归属类型：组织（我方账户）或单位（客商账户） */
  ownerType: BankAccountOwnerType;
  /** 归属对象，为空时不加载/不渲染账号列表 */
  owner: BankAccountOwner | null;
  /** 刷新令牌：值变化时重新查询账号（供父级联动刷新） */
  refreshToken?: number;
  /** 账号新增/编辑/删除/设为默认后回调 */
  onChanged?: () => void;
  /** 只读时保留账号展示，隐藏全部写操作入口 */
  readOnly?: boolean;
}

const OWNER_LABEL: Record<BankAccountOwnerType, string> = {
  org: '组织',
  company: '单位',
};

interface AccountInlineEditorProps {
  row: BankAccountItem;
  saving: boolean;
  onCancel: () => void;
  onSave: (values: BankAccountFormValues) => void;
}

/** 账号原位编辑表单：直接在 Listy 行内修改并保存 */
const AccountInlineEditor: FC<AccountInlineEditorProps> = ({
  row,
  saving,
  onCancel,
  onSave,
}) => {
  const [form] = Form.useForm<BankAccountFormValues>();

  const handleSave = async () => {
    let values: BankAccountFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    onSave(values);
  };

  return (
    <Form<BankAccountFormValues>
      form={form}
      layout="horizontal"
      labelCol={{ flex: '84px' }}
      wrapperCol={{ flex: '1 1 0' }}
      preserve={false}
      initialValues={{
        acct_name: row.acct_name,
        acct_no: row.acct_no,
        acct_bank: row.acct_bank,
        status: row.status,
        remarks: row.remarks ?? undefined,
      }}
    >
      <Row gutter={12}>
        <Col span={12}>
          <Form.Item
            name="acct_name"
            label="账户名称"
            rules={[
              { required: true, whitespace: true, message: '请填写账户名称' },
            ]}
          >
            <Input maxLength={200} placeholder="请输入账户名称（户名）" />
          </Form.Item>
        </Col>
        {row.status === 'closed' ? (
          <Col span={6}>
            <Form.Item label="状态">
              <Flex align="center" gap={6} style={{ minHeight: 32 }}>
                <Switch size="small" disabled checked={false} />
                <Typography.Text type="secondary">已销户</Typography.Text>
              </Flex>
            </Form.Item>
          </Col>
        ) : (
          <Col span={6}>
            <Form.Item
              name="status"
              label="状态"
              valuePropName="checked"
              getValueProps={(value: string) => ({
                checked: value === 'active',
              })}
              normalize={(checked: boolean) => (checked ? 'active' : 'frozen')}
            >
              <Switch
                checkedChildren="正常"
                unCheckedChildren="冻结"
                disabled={
                  Number(row.is_default) === 1 && row.status === 'active'
                }
              />
            </Form.Item>
          </Col>
        )}
        <Col span={6}>
          <Form.Item name="remarks" label="备注">
            <Input maxLength={500} placeholder="选填" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            name="acct_no"
            label="账号"
            rules={[
              { required: true, whitespace: true, message: '请填写账号' },
            ]}
          >
            <Input maxLength={30} placeholder="请输入银行账号" />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            name="acct_bank"
            label="开户银行"
            rules={[
              { required: true, whitespace: true, message: '请填写开户银行' },
            ]}
          >
            <Input maxLength={200} placeholder="请输入开户银行" />
          </Form.Item>
        </Col>
      </Row>
      <Flex justify="flex-end" gap={8}>
        <Button onClick={onCancel}>取消</Button>
        <Button type="primary" loading={saving} onClick={handleSave}>
          保存
        </Button>
      </Flex>
    </Form>
  );
};

/** 通用账号管理区块：一个归属（组织/单位）下多个账号，其中一个默认账号（可内嵌抽屉或独立使用） */
const BankAccountSection: FC<BankAccountSectionProps> = ({
  ownerType,
  owner,
  refreshToken,
  onChanged,
  readOnly = false,
}) => {
  const { message } = App.useApp();
  const [accounts, setAccounts] = useState<BankAccountItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<BankAccountFormValues>();

  const ownerLabel = OWNER_LABEL[ownerType];
  const ownerId = owner?.id;
  const ownerName = owner?.name?.trim() || undefined;

  const loadAccounts = useCallback(async () => {
    if (!ownerId) {
      setAccounts([]);
      setLoadError(false);
      return;
    }
    setLoading(true);
    setLoadError(false);
    try {
      const res = await queryBankAccounts(ownerType, ownerId);
      setAccounts(res.data ?? []);
    } catch {
      setLoadError(true);
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setLoading(false);
    }
  }, [ownerType, ownerId]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts, refreshToken]);

  useEffect(() => {
    if (readOnly) {
      setCreateOpen(false);
      setEditingId(null);
    }
  }, [readOnly]);

  // Form 实例复用：打开新建弹窗时同步初值（账户名称默认带出归属组织/单位名称）
  useEffect(() => {
    if (!createOpen) {
      return;
    }
    form.resetFields();
    form.setFieldsValue({ acct_name: ownerName, status: 'active' });
  }, [createOpen, form, ownerName]);

  const openCreate = () => {
    if (!readOnly) {
      setCreateOpen(true);
    }
  };

  const handleCreate = async () => {
    if (!ownerId) {
      return;
    }
    let values: BankAccountFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setSaving(true);
    try {
      await createBankAccount(ownerType, ownerId, values);
      message.success('账号已新增');
      setCreateOpen(false);
      await loadAccounts();
      onChanged?.();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSaving(false);
    }
  };

  const handleInlineSave = async (
    row: BankAccountItem,
    values: BankAccountFormValues,
  ) => {
    setSaving(true);
    try {
      await updateBankAccount(row.id, {
        ...values,
        version: row.version,
      });
      message.success('账号已更新');
      setEditingId(null);
      await loadAccounts();
      onChanged?.();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (row: BankAccountItem) => {
    try {
      await updateBankAccount(row.id, {
        is_default: true,
        version: row.version,
      });
      message.success('已设为默认账号');
      await loadAccounts();
      onChanged?.();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    }
  };

  /** 列表 Switch 切换状态：正常(active) ↔ 冻结(frozen) */
  const handleToggleStatus = async (row: BankAccountItem, checked: boolean) => {
    setStatusUpdatingId(row.id);
    try {
      await updateBankAccount(row.id, {
        status: checked ? 'active' : 'frozen',
        version: row.version,
      });
      message.success(checked ? '账号已恢复正常' : '账号已冻结');
      await loadAccounts();
      onChanged?.();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const handleDelete = async (row: BankAccountItem) => {
    try {
      await deleteBankAccount(row.id, row.version);
      message.success('账号已删除');
      if (editingId === row.id) {
        setEditingId(null);
      }
      await loadAccounts();
      onChanged?.();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    }
  };

  const renderActions = (row: BankAccountItem) => {
    if (readOnly) return null;
    const isDefault = Number(row.is_default) === 1;
    return (
      <Space size={0}>
        {!isDefault ? (
          <Popconfirm
            title="确定将该账号设为默认账号吗？"
            okText="确定"
            cancelText="取消"
            onConfirm={() => handleSetDefault(row)}
          >
            <Button type="link" size="small" disabled={row.status !== 'active'}>
              设为默认
            </Button>
          </Popconfirm>
        ) : null}
        <Button type="link" size="small" onClick={() => setEditingId(row.id)}>
          编辑
        </Button>
        <Popconfirm
          title="确定删除该账号吗？"
          description="删除后不可恢复"
          okText="删除"
          cancelText="取消"
          okButtonProps={{ danger: true }}
          onConfirm={() => handleDelete(row)}
        >
          <Button type="link" size="small" danger>
            删除
          </Button>
        </Popconfirm>
      </Space>
    );
  };

  const renderAccountItem = (row: BankAccountItem) => {
    if (!readOnly && editingId === row.id) {
      return (
        <AccountInlineEditor
          key={row.id}
          row={row}
          saving={saving}
          onCancel={() => setEditingId(null)}
          onSave={(values) => void handleInlineSave(row, values)}
        />
      );
    }
    const isDefault = Number(row.is_default) === 1;
    return (
      <Flex vertical gap={6}>
        <Flex align="center" justify="space-between" gap={12} wrap>
          <Flex align="center" gap={8} wrap>
            <Typography.Text strong>{row.acct_name}</Typography.Text>
            {isDefault ? <Tag color="gold">默认</Tag> : null}
            {row.status === 'closed' ? (
              <Flex align="center" gap={6}>
                <Switch size="small" disabled checked={false} />
                <Typography.Text type="secondary">已销户</Typography.Text>
              </Flex>
            ) : (
              <Tooltip
                title={
                  isDefault && row.status === 'active'
                    ? '默认账号不能冻结，请先将其他账号设为默认'
                    : undefined
                }
              >
                <span>
                  <Switch
                    size="small"
                    checked={row.status === 'active'}
                    loading={statusUpdatingId === row.id}
                    disabled={
                      readOnly || (isDefault && row.status === 'active')
                    }
                    checkedChildren="正常"
                    unCheckedChildren="冻结"
                    onChange={(checked) =>
                      void handleToggleStatus(row, checked)
                    }
                  />
                </span>
              </Tooltip>
            )}
          </Flex>
          {renderActions(row)}
        </Flex>
        <Flex gap={16} wrap>
          <Typography.Text type="secondary">
            账号：{row.acct_no}
          </Typography.Text>
          <Typography.Text type="secondary">
            开户银行：{row.acct_bank}
          </Typography.Text>
          {row.remarks ? (
            <Typography.Text type="secondary">
              备注：{row.remarks}
            </Typography.Text>
          ) : null}
        </Flex>
      </Flex>
    );
  };

  return (
    <>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
          gap: 12,
        }}
      >
        <span style={{ color: 'rgba(0, 0, 0, 0.45)' }}>
          一个{ownerLabel}
          可有多个账号，其中只能有一个默认账号；第一个新增的账号会自动设为默认。
        </span>
        {!readOnly ? (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={openCreate}
            disabled={!ownerId}
          >
            新建账号
          </Button>
        ) : null}
      </div>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title="银行账号加载失败，请重试"
          style={{ marginBottom: 12 }}
          action={
            <Button size="small" onClick={() => void loadAccounts()}>
              重试
            </Button>
          }
        />
      ) : null}
      <Spin spinning={loading}>
        {accounts.length > 0 ? (
          <Listy<BankAccountItem>
            items={accounts}
            rowKey="id"
            itemRender={(row) => renderAccountItem(row)}
          />
        ) : !loadError ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无账号" />
        ) : null}
      </Spin>
      <Modal
        title="新建账号"
        open={!readOnly && createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={handleCreate}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        width={480}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Form
          form={form}
          layout="horizontal"
          labelCol={{ flex: '88px' }}
          wrapperCol={{ flex: '1 1 0' }}
          preserve={false}
          initialValues={{ acct_name: ownerName, status: 'active' }}
        >
          <Form.Item
            name="acct_name"
            label="账户名称"
            rules={[
              { required: true, whitespace: true, message: '请填写账户名称' },
            ]}
          >
            <Input maxLength={200} placeholder="请输入账户名称（户名）" />
          </Form.Item>
          <Form.Item
            name="acct_no"
            label="账号"
            rules={[
              { required: true, whitespace: true, message: '请填写账号' },
            ]}
          >
            <Input maxLength={30} placeholder="请输入银行账号" />
          </Form.Item>
          <Form.Item
            name="acct_bank"
            label="开户银行"
            rules={[
              { required: true, whitespace: true, message: '请填写开户银行' },
            ]}
          >
            <Input maxLength={200} placeholder="请输入开户银行" />
          </Form.Item>
          <Form.Item
            name="status"
            label="账户状态"
            rules={[{ required: true, message: '请选择账户状态' }]}
          >
            <Segmented options={BANK_ACCOUNT_STATUS_OPTIONS} block />
          </Form.Item>
          <Form.Item name="remarks" label="备注">
            <Input.TextArea rows={2} maxLength={500} placeholder="请输入备注" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

export default BankAccountSection;
