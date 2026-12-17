import type { TableProps } from 'antd';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Flex,
  Table,
  Typography,
} from 'antd';
import type { FC } from 'react';
import { useEffect, useState } from 'react';
import { queryUserPermissions, updateUserPermissions } from '@/api/users';
import type { ModuleItem, UserItem } from '../data';

interface PermissionDrawerProps {
  open: boolean;
  user: UserItem | null;
  modules: ModuleItem[];
  onClose: () => void;
  onSuccess: () => void;
}

interface PermissionRow {
  moduleKey: string;
  label: string;
  canView: boolean;
  canEdit: boolean;
}

const PermissionDrawer: FC<PermissionDrawerProps> = ({
  open,
  user,
  modules,
  onClose,
  onSuccess,
}) => {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<PermissionRow[]>([]);

  useEffect(() => {
    if (!open || !user) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    queryUserPermissions(user.id)
      .then((res) => {
        if (cancelled) {
          return;
        }
        const map = new Map(
          res.data.permissions.map((item) => [item.moduleKey, item]),
        );
        setRows(
          modules.map((module) => {
            const permission = map.get(module.key);
            return {
              moduleKey: module.key,
              label: module.label,
              canView: Boolean(permission?.canView),
              canEdit: Boolean(permission?.canEdit),
            };
          }),
        );
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, user, modules]);

  const toggle = (
    moduleKey: string,
    field: 'canView' | 'canEdit',
    checked: boolean,
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.moduleKey !== moduleKey) {
          return row;
        }
        if (field === 'canEdit') {
          return {
            ...row,
            canEdit: checked,
            canView: checked ? true : row.canView,
          };
        }
        // 取消“查看”时同时取消“编辑”
        return {
          ...row,
          canView: checked,
          canEdit: checked ? row.canEdit : false,
        };
      }),
    );
  };

  const handleSave = async () => {
    if (!user) {
      return;
    }
    setSaving(true);
    try {
      await updateUserPermissions(
        user.id,
        rows.map(({ moduleKey, canView, canEdit }) => ({
          moduleKey,
          canView,
          canEdit,
        })),
      );
      message.success('权限已保存');
      onSuccess();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSaving(false);
    }
  };

  const columns: TableProps<PermissionRow>['columns'] = [
    {
      title: '功能模块',
      dataIndex: 'label',
      width: 180,
    },
    {
      title: '查看',
      dataIndex: 'canView',
      width: 110,
      render: (_, row) => (
        <Checkbox
          checked={row.canView}
          onChange={(e) => toggle(row.moduleKey, 'canView', e.target.checked)}
        />
      ),
    },
    {
      title: '编辑',
      dataIndex: 'canEdit',
      width: 110,
      render: (_, row) => (
        <Checkbox
          checked={row.canEdit}
          onChange={(e) => toggle(row.moduleKey, 'canEdit', e.target.checked)}
        />
      ),
    },
  ];

  return (
    <Drawer
      title={
        user ? `权限设置 - ${user.full_name}（${user.username}）` : '权限设置'
      }
      open={open}
      size={560}
      onClose={onClose}
      destroyOnHidden
      footer={
        <Flex justify="flex-end" gap={8}>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" loading={saving} onClick={handleSave}>
            保存
          </Button>
        </Flex>
      }
    >
      {user?.role === 'admin' && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="管理员账号默认拥有全部权限，此处配置仅作记录"
        />
      )}
      <Table<PermissionRow>
        rowKey="moduleKey"
        size="small"
        loading={loading}
        pagination={false}
        dataSource={rows}
        columns={columns}
      />
      <Typography.Text
        type="secondary"
        style={{ display: 'block', marginTop: 8 }}
      >
        勾选“编辑”会自动授予“查看”；取消“查看”会同时取消“编辑”。
      </Typography.Text>
    </Drawer>
  );
};

export default PermissionDrawer;
