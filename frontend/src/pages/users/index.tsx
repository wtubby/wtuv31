import { PlusOutlined } from '@ant-design/icons';
import type { TableProps } from 'antd';
import {
  App,
  Button,
  Flex,
  Form,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { FC } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { deleteUser, queryUserMeta, queryUsers, updateUser } from '@/api/users';
import {
  DATA_SCOPE,
  enumColor,
  enumText,
  USER_ROLE,
  USER_STATUS,
  USER_STATUS_OPTIONS,
} from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import PermissionModal from './components/PermissionModal';
import UserFormModal from './components/UserFormModal';
import type { ModuleItem, OrgOption, RoleOption, UserItem } from './data';

interface SearchValues {
  keyword?: string;
  role?: string;
  status?: string;
  org_id?: number;
}

interface QueryState {
  current: number;
  pageSize: number;
  keyword?: string;
  role?: string;
  status?: string;
  org_id?: number;
}

const UsersPage: FC = () => {
  const { message } = App.useApp();
  const { user: currentUser } = useAuth();
  const [form] = Form.useForm<SearchValues>();
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [modules, setModules] = useState<ModuleItem[]>([]);
  const [params, setParams] = useState<QueryState>({
    current: 1,
    pageSize: 10,
  });
  const [rows, setRows] = useState<UserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [permissionUser, setPermissionUser] = useState<UserItem | null>(null);

  useEffect(() => {
    queryUserMeta()
      .then((res) => {
        setRoles(res.data.roles);
        setOrgs(res.data.orgs);
        setModules(res.data.modules);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    queryUsers(params)
      .then((res) => {
        if (cancelled) return;
        setRows(res.data ?? []);
        setTotal(res.total ?? 0);
      })
      .catch(() => {
        if (cancelled) return;
        setRows([]);
        setTotal(0);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params]);

  const currentUserId = currentUser?.userid;

  const roleLabelMap = useMemo(
    () => new Map(roles.map((item) => [item.value, item.label])),
    [roles],
  );

  const handleSearch = (values: SearchValues) => {
    setParams({
      current: 1,
      pageSize: params.pageSize,
      keyword: values.keyword?.trim() || undefined,
      role: values.role || undefined,
      status: values.status || undefined,
      org_id: values.org_id,
    });
  };

  const handleReset = () => {
    form.resetFields();
    setParams({ current: 1, pageSize: params.pageSize });
  };

  const reload = useCallback(() => {
    setParams((prev) => ({ ...prev }));
  }, []);

  const handleToggleStatus = async (user: UserItem) => {
    const nextStatus = user.status === 'active' ? 'disabled' : 'active';
    try {
      await updateUser(user.id, { status: nextStatus, version: user.version });
      message.success(nextStatus === 'active' ? '已启用' : '已禁用');
      reload();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    }
  };

  const handleDelete = async (user: UserItem) => {
    try {
      await deleteUser(user.id, user.version);
      message.success('用户已删除');
      reload();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    }
  };

  const columns: TableProps<UserItem>['columns'] = [
    { title: '用户名', dataIndex: 'username', width: 130 },
    { title: '姓名', dataIndex: 'full_name', width: 110 },
    {
      title: '角色',
      dataIndex: 'role',
      width: 120,
      render: (_, record) => (
        <Tag color={enumColor(USER_ROLE, record.role)}>
          {roleLabelMap.get(record.role) ??
            enumText(USER_ROLE, record.role, record.role)}
        </Tag>
      ),
    },
    {
      title: '所属组织',
      dataIndex: 'org_id',
      width: 220,
      render: (_, record) => record.org_name || '-',
    },
    {
      title: '数据范围',
      dataIndex: 'data_scope',
      width: 100,
      render: (_, record) =>
        enumText(DATA_SCOPE, record.data_scope, record.data_scope),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (_, record) => (
        <Tag color={enumColor(USER_STATUS, record.status)}>
          {enumText(USER_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '最后登录',
      dataIndex: 'last_login_at',
      width: 170,
      render: (_, record) => record.last_login_at || '-',
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      width: 170,
      render: (_, record) => record.created_at || '-',
    },
    {
      title: '操作',
      dataIndex: 'option',
      width: 260,
      fixed: 'right',
      render: (_, record) => {
        const isSelf = currentUserId === String(record.id);
        return (
          <Space size={0}>
            <Button
              type="link"
              size="small"
              onClick={() => {
                setEditingUser(record);
                setFormOpen(true);
              }}
            >
              编辑
            </Button>
            <Button
              type="link"
              size="small"
              onClick={() => setPermissionUser(record)}
            >
              权限设置
            </Button>
            <Popconfirm
              title={
                record.status === 'active'
                  ? '确定禁用该用户吗？'
                  : '确定启用该用户吗？'
              }
              okText="确定"
              cancelText="取消"
              disabled={isSelf}
              onConfirm={() => handleToggleStatus(record)}
            >
              <Button type="link" size="small" disabled={isSelf}>
                {record.status === 'active' ? '禁用' : '启用'}
              </Button>
            </Popconfirm>
            <Popconfirm
              title="确定删除该用户吗？"
              description="删除后不可恢复，关联的权限配置会一并删除"
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true }}
              disabled={isSelf}
              onConfirm={() => handleDelete(record)}
            >
              <Button type="link" size="small" danger disabled={isSelf}>
                删除
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  return (
    <Flex vertical gap="middle">
      <Flex justify="space-between" align="center" wrap="wrap" gap="small">
        <Typography.Title level={4} style={{ margin: 0 }}>
          用户管理
        </Typography.Title>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => {
            setEditingUser(null);
            setFormOpen(true);
          }}
        >
          新建用户
        </Button>
      </Flex>
      <Form<SearchValues>
        form={form}
        layout="inline"
        onFinish={handleSearch}
        style={{ rowGap: 12 }}
      >
        <Form.Item name="keyword" label="关键字">
          <Input
            allowClear
            placeholder="用户名 / 姓名"
            style={{ width: 180 }}
          />
        </Form.Item>
        <Form.Item name="role" label="角色">
          <Select
            allowClear
            placeholder="全部"
            options={roles}
            style={{ width: 130 }}
          />
        </Form.Item>
        <Form.Item name="org_id" label="所属组织">
          <Select
            allowClear
            placeholder="全部"
            options={orgs}
            style={{ width: 200 }}
          />
        </Form.Item>
        <Form.Item name="status" label="状态">
          <Select
            allowClear
            placeholder="全部"
            options={USER_STATUS_OPTIONS}
            style={{ width: 110 }}
          />
        </Form.Item>
        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit">
              查询
            </Button>
            <Button onClick={handleReset}>重置</Button>
          </Space>
        </Form.Item>
      </Form>
      <Table<UserItem>
        rowKey="id"
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 1300 }}
        pagination={{
          current: params.current,
          pageSize: params.pageSize,
          total,
          showSizeChanger: true,
          showTotal: (count) => `共 ${count} 条`,
          onChange: (current, pageSize) =>
            setParams((prev) => ({ ...prev, current, pageSize })),
        }}
      />
      <UserFormModal
        open={formOpen}
        user={editingUser}
        roles={roles}
        orgs={orgs}
        onClose={() => setFormOpen(false)}
        onSuccess={() => {
          setFormOpen(false);
          reload();
        }}
      />
      <PermissionModal
        open={Boolean(permissionUser)}
        user={permissionUser}
        modules={modules}
        onClose={() => setPermissionUser(null)}
        onSuccess={() => setPermissionUser(null)}
      />
    </Flex>
  );
};

export default UsersPage;
