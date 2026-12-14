import { PlusOutlined } from '@ant-design/icons';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { PageContainer, ProTable } from '@ant-design/pro-components';
import { useModel } from '@umijs/max';
import { App, Button, Popconfirm, Tag } from 'antd';
import type { FC } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PermissionModal from './components/PermissionModal';
import UserFormModal from './components/UserFormModal';
import type {
  ModuleItem,
  OrgOption,
  RoleOption,
  UserItem,
  UserQueryParams,
} from './data';
import { deleteUser, queryUserMeta, queryUsers, updateUser } from './service';

const ROLE_COLOR: Record<string, string> = {
  admin: 'gold',
  finance: 'blue',
  project_manager: 'purple',
  leader: 'cyan',
  user: 'default',
};

const STATUS_VALUE_ENUM = {
  active: { text: '正常', status: 'Success' as const },
  disabled: { text: '禁用', status: 'Default' as const },
};

const STATUS_TAG_COLOR: Record<string, string> = {
  active: 'success',
  disabled: 'default',
};

const UsersPage: FC = () => {
  const { message } = App.useApp();
  const { initialState } = useModel('@@initialState');
  const actionRef = useRef<ActionType | null>(null);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [modules, setModules] = useState<ModuleItem[]>([]);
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

  const currentUserId = initialState?.currentUser?.userid;

  const roleLabelMap = useMemo(
    () => new Map(roles.map((item) => [item.value, item.label])),
    [roles],
  );

  const roleValueEnum = useMemo(
    () =>
      Object.fromEntries(
        roles.map((item) => [item.value, { text: item.label }]),
      ),
    [roles],
  );

  const orgValueEnum = useMemo(
    () =>
      Object.fromEntries(
        orgs.map((item) => [String(item.value), { text: item.label }]),
      ),
    [orgs],
  );

  const reload = useCallback(() => {
    actionRef.current?.reload();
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

  const columns: ProColumns<UserItem>[] = [
    {
      title: '关键字',
      dataIndex: 'keyword',
      hideInTable: true,
      fieldProps: { placeholder: '用户名 / 姓名' },
    },
    {
      title: '用户名',
      dataIndex: 'username',
      width: 130,
      search: false,
    },
    {
      title: '姓名',
      dataIndex: 'full_name',
      width: 110,
      search: false,
    },
    {
      title: '角色',
      dataIndex: 'role',
      width: 120,
      valueEnum: roleValueEnum,
      render: (_, record) => (
        <Tag color={ROLE_COLOR[record.role] ?? 'default'}>
          {roleLabelMap.get(record.role) ?? record.role}
        </Tag>
      ),
    },
    {
      title: '所属组织',
      dataIndex: 'org_id',
      width: 220,
      valueEnum: orgValueEnum,
      render: (_, record) => record.org_name || '-',
    },
    {
      title: '数据范围',
      dataIndex: 'data_scope',
      width: 100,
      search: false,
      valueEnum: {
        self_org: { text: '本组织' },
        all_orgs: { text: '全部组织' },
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      valueEnum: STATUS_VALUE_ENUM,
      render: (_, record) => (
        <Tag color={STATUS_TAG_COLOR[record.status] ?? 'default'}>
          {STATUS_VALUE_ENUM[record.status]?.text ?? record.status}
        </Tag>
      ),
    },
    {
      title: '最后登录',
      dataIndex: 'last_login_at',
      width: 170,
      search: false,
      valueType: 'dateTime',
      render: (_, record) => record.last_login_at || '-',
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      width: 170,
      search: false,
      valueType: 'dateTime',
    },
    {
      title: '操作',
      dataIndex: 'option',
      valueType: 'option',
      width: 260,
      fixed: 'right',
      render: (_, record) => {
        const isSelf = currentUserId === String(record.id);
        return [
          <Button
            key="edit"
            type="link"
            size="small"
            onClick={() => {
              setEditingUser(record);
              setFormOpen(true);
            }}
          >
            编辑
          </Button>,
          <Button
            key="permission"
            type="link"
            size="small"
            onClick={() => setPermissionUser(record)}
          >
            权限设置
          </Button>,
          <Popconfirm
            key="toggle"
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
          </Popconfirm>,
          <Popconfirm
            key="delete"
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
          </Popconfirm>,
        ];
      },
    },
  ];

  return (
    <PageContainer>
      <ProTable<UserItem, UserQueryParams>
        headerTitle="用户管理"
        actionRef={actionRef}
        rowKey="id"
        scroll={{ x: 1300 }}
        search={{ labelWidth: 'auto' }}
        request={async (params) => {
          const res = await queryUsers(params);
          return {
            data: res.data,
            total: res.total,
            success: res.success,
          };
        }}
        columns={columns}
        toolBarRender={() => [
          <Button
            key="create"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setEditingUser(null);
              setFormOpen(true);
            }}
          >
            新建用户
          </Button>,
        ]}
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
    </PageContainer>
  );
};

export default UsersPage;
