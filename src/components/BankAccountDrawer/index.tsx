import { PlusOutlined } from '@ant-design/icons';
import type { TableProps } from 'antd';
import {
  App,
  Button,
  Drawer,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Table,
  Tag,
} from 'antd';
import type { FC } from 'react';
import { useCallback, useEffect, useState } from 'react';
import type {
  BankAccountFormValues,
  BankAccountItem,
  BankAccountOwnerType,
} from '@/services/bankAccounts';
import {
  createBankAccount,
  deleteBankAccount,
  queryBankAccounts,
  updateBankAccount,
} from '@/services/bankAccounts';

export interface BankAccountOwner {
  id: number;
  name: string;
}

interface BankAccountDrawerProps {
  open: boolean;
  /** 归属类型：组织（我方账户）或单位（客商账户） */
  ownerType: BankAccountOwnerType;
  owner: BankAccountOwner | null;
  onClose: () => void;
}

const STATUS_OPTIONS = [
  { label: '正常', value: 'active' },
  { label: '冻结', value: 'frozen' },
  { label: '销户', value: 'closed' },
];

const STATUS_TAG: Record<string, { text: string; color: string }> = {
  active: { text: '正常', color: 'success' },
  frozen: { text: '冻结', color: 'warning' },
  closed: { text: '销户', color: 'default' },
};

const OWNER_LABEL: Record<BankAccountOwnerType, string> = {
  org: '组织',
  company: '单位',
};

/** 通用账号管理抽屉：一个归属（组织/单位）下多个账号，其中一个默认账号 */
const BankAccountDrawer: FC<BankAccountDrawerProps> = ({
  open,
  ownerType,
  owner,
  onClose,
}) => {
  const { message } = App.useApp();
  const [accounts, setAccounts] = useState<BankAccountItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BankAccountItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<BankAccountFormValues>();

  const ownerLabel = OWNER_LABEL[ownerType];

  const loadAccounts = useCallback(async () => {
    if (!owner) {
      return;
    }
    setLoading(true);
    try {
      const res = await queryBankAccounts(ownerType, owner.id);
      setAccounts(res.data ?? []);
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setLoading(false);
    }
  }, [ownerType, owner]);

  useEffect(() => {
    if (open && owner) {
      void loadAccounts();
    }
  }, [open, owner, loadAccounts]);

  // Form 实例复用：打开弹窗时同步初值
  useEffect(() => {
    if (!formOpen) {
      return;
    }
    form.resetFields();
    if (editing) {
      form.setFieldsValue({
        acct_name: editing.acct_name,
        acct_no: editing.acct_no,
        acct_bank: editing.acct_bank,
        status: editing.status,
        remarks: editing.remarks ?? undefined,
      });
    } else {
      form.setFieldsValue({ status: 'active' });
    }
  }, [formOpen, editing, form]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (row: BankAccountItem) => {
    setEditing(row);
    setFormOpen(true);
  };

  const handleSubmit = async () => {
    if (!owner) {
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
      if (editing) {
        await updateBankAccount(editing.id, {
          ...values,
          version: editing.version,
        });
        message.success('账号已更新');
      } else {
        await createBankAccount(ownerType, owner.id, values);
        message.success('账号已新增');
      }
      setFormOpen(false);
      void loadAccounts();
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
      void loadAccounts();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    }
  };

  const handleDelete = async (row: BankAccountItem) => {
    try {
      await deleteBankAccount(row.id, row.version);
      message.success('账号已删除');
      void loadAccounts();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    }
  };

  const columns: TableProps<BankAccountItem>['columns'] = [
    { title: '账户名称', dataIndex: 'acct_name', width: 180, ellipsis: true },
    { title: '账号', dataIndex: 'acct_no', width: 200 },
    { title: '开户银行', dataIndex: 'acct_bank', width: 210, ellipsis: true },
    {
      title: '默认',
      dataIndex: 'is_default',
      width: 80,
      align: 'center',
      render: (_, row) =>
        Number(row.is_default) === 1 ? <Tag color="gold">默认</Tag> : '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (_, row) => {
        const cfg = STATUS_TAG[row.status] ?? {
          text: row.status,
          color: 'default',
        };
        return <Tag color={cfg.color}>{cfg.text}</Tag>;
      },
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 160,
      ellipsis: true,
      render: (_, row) => row.remarks || '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 210,
      fixed: 'right',
      render: (_, row) => {
        const isDefault = Number(row.is_default) === 1;
        return [
          !isDefault && (
            <Popconfirm
              key="default"
              title="确定将该账号设为默认账号吗？"
              okText="确定"
              cancelText="取消"
              onConfirm={() => handleSetDefault(row)}
            >
              <Button
                type="link"
                size="small"
                disabled={row.status !== 'active'}
              >
                设为默认
              </Button>
            </Popconfirm>
          ),
          <Button
            key="edit"
            type="link"
            size="small"
            onClick={() => openEdit(row)}
          >
            编辑
          </Button>,
          <Popconfirm
            key="delete"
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
          </Popconfirm>,
        ];
      },
    },
  ];

  return (
    <Drawer
      title={owner ? `账号管理 - ${owner.name}` : '账号管理'}
      open={open}
      size={1020}
      onClose={onClose}
      destroyOnHidden
    >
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
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          新建账号
        </Button>
      </div>
      <Table<BankAccountItem>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={accounts}
        columns={columns}
        pagination={false}
        scroll={{ x: 1130 }}
      />
      <Modal
        title={editing ? '编辑账号' : '新建账号'}
        open={formOpen}
        onCancel={() => setFormOpen(false)}
        onOk={handleSubmit}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        width={480}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={{ status: 'active' }}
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
            <Select options={STATUS_OPTIONS} />
          </Form.Item>
          <Form.Item name="remarks" label="备注">
            <Input.TextArea rows={2} maxLength={500} placeholder="请输入备注" />
          </Form.Item>
        </Form>
      </Modal>
    </Drawer>
  );
};

export default BankAccountDrawer;
