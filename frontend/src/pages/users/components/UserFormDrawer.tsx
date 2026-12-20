import { App, Button, Drawer, Flex, Form, Input, Radio, Select } from 'antd';
import type { FC } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { createUser, updateUser } from '@/api/users';
import { useAuth } from '@/stores/authStore';
import type { OrgOption, RoleOption, UserFormValues, UserItem } from '../data';

interface UserFormDrawerProps {
  open: boolean;
  /** 为 null 表示新建 */
  user: UserItem | null;
  roles: RoleOption[];
  orgs: OrgOption[];
  onClose: () => void;
  onSuccess: () => void;
}

const UserFormDrawer: FC<UserFormDrawerProps> = ({
  open,
  user,
  roles,
  orgs,
  onClose,
  onSuccess,
}) => {
  const { message } = App.useApp();
  const { user: currentUser } = useAuth();
  const [form] = Form.useForm<UserFormValues>();
  const formId = useId();
  const submitLockRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(user);
  const isSelf = Boolean(user && currentUser?.userid === String(user.id));

  useEffect(() => {
    if (!open) {
      return;
    }
    form.resetFields();
    if (user) {
      form.setFieldsValue({
        username: user.username,
        full_name: user.full_name,
        role: user.role,
        org_id: user.org_id ?? undefined,
        data_scope: user.data_scope,
        status: user.status,
      });
    } else {
      form.setFieldsValue({
        role: 'user',
        data_scope: 'self_org',
        status: 'active',
      });
    }
  }, [open, user, form]);

  const handleSubmit = async (values: UserFormValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSaving(true);
    try {
      const payload = {
        full_name: values.full_name,
        role: values.role,
        org_id: values.org_id ?? null,
        data_scope: values.data_scope,
        status: values.status,
        password: values.password || undefined,
      };
      if (user) {
        await updateUser(user.id, { ...payload, version: user.version });
        message.success('用户已更新');
      } else {
        await createUser({ ...payload, username: values.username ?? '' });
        message.success('用户已创建');
      }
      onSuccess();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Drawer
      title={isEdit ? `编辑用户：${user?.username ?? ''}` : '新建用户'}
      open={open}
      size={560}
      onClose={onClose}
      destroyOnHidden
      footer={
        <Flex justify="flex-end" gap={8}>
          <Button onClick={onClose}>取消</Button>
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
      <Form<UserFormValues>
        id={formId}
        form={form}
        layout="horizontal"
        labelCol={{ flex: '88px' }}
        wrapperCol={{ flex: '1 1 0' }}
        preserve={false}
        scrollToFirstError
        onFinish={handleSubmit}
      >
        <Form.Item
          name="username"
          label="用户名"
          rules={[
            { required: true, message: '请输入用户名' },
            {
              pattern: /^[a-zA-Z0-9_.-]{3,50}$/,
              message: '用户名为 3-50 位字母、数字、下划线、点或短横线',
            },
          ]}
        >
          <Input
            disabled={isEdit}
            placeholder="3-50 位字母、数字、下划线、点或短横线"
            autoComplete="off"
          />
        </Form.Item>
        <Form.Item
          name="full_name"
          label="真实姓名"
          rules={[
            { required: true, message: '请输入真实姓名' },
            { max: 50, message: '真实姓名不超过 50 字' },
          ]}
        >
          <Input placeholder="请输入真实姓名" />
        </Form.Item>
        <Form.Item
          name="password"
          label="密码"
          rules={
            isEdit
              ? [{ min: 6, max: 50, message: '密码长度需为 6-50 位' }]
              : [
                  { required: true, message: '请输入密码' },
                  { min: 6, max: 50, message: '密码长度需为 6-50 位' },
                ]
          }
        >
          <Input.Password
            placeholder={isEdit ? '留空则不修改密码' : '请输入密码（6-50 位）'}
            autoComplete="new-password"
          />
        </Form.Item>
        <Form.Item
          name="role"
          label="角色"
          rules={[{ required: true, message: '请选择角色' }]}
        >
          <Select options={roles} />
        </Form.Item>
        <Form.Item name="org_id" label="所属组织">
          <Select
            options={orgs}
            allowClear
            placeholder="不选表示不属于任何具体组织"
          />
        </Form.Item>
        <Form.Item
          name="data_scope"
          label="数据范围"
          rules={[{ required: true, message: '请选择数据范围' }]}
        >
          <Radio.Group
            options={[
              { label: '本组织', value: 'self_org' },
              { label: '全部组织', value: 'all_orgs' },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="status"
          label="状态"
          rules={[{ required: true, message: '请选择状态' }]}
        >
          <Radio.Group
            options={[
              { label: '正常', value: 'active' },
              { label: '禁用', value: 'disabled', disabled: isSelf },
            ]}
          />
        </Form.Item>
      </Form>
    </Drawer>
  );
};

export default UserFormDrawer;
