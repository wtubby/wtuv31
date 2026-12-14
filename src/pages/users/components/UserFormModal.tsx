import {
  ModalForm,
  ProFormRadio,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import { useModel } from '@umijs/max';
import { App } from 'antd';
import type { FC } from 'react';
import type { OrgOption, RoleOption, UserFormValues, UserItem } from '../data';
import { createUser, updateUser } from '../service';

interface UserFormModalProps {
  open: boolean;
  /** 为 null 表示新建 */
  user: UserItem | null;
  roles: RoleOption[];
  orgs: OrgOption[];
  onClose: () => void;
  onSuccess: () => void;
}

const UserFormModal: FC<UserFormModalProps> = ({
  open,
  user,
  roles,
  orgs,
  onClose,
  onSuccess,
}) => {
  const { message } = App.useApp();
  const { initialState } = useModel('@@initialState');
  const isEdit = Boolean(user);
  const isSelf = Boolean(
    user && initialState?.currentUser?.userid === String(user.id),
  );

  const handleFinish = async (values: UserFormValues) => {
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
      return true;
    } catch {
      // 错误提示由 request errorHandler 统一处理
      return false;
    }
  };

  return (
    <ModalForm<UserFormValues>
      key={user?.id ?? 'new'}
      title={isEdit ? '编辑用户' : '新建用户'}
      open={open}
      width={520}
      initialValues={
        user
          ? {
              username: user.username,
              full_name: user.full_name,
              role: user.role,
              org_id: user.org_id ?? undefined,
              data_scope: user.data_scope,
              status: user.status,
            }
          : {
              role: 'user',
              data_scope: 'self_org',
              status: 'active',
            }
      }
      modalProps={{ destroyOnHidden: true }}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
      onFinish={handleFinish}
    >
      <ProFormText
        name="username"
        label="用户名"
        disabled={isEdit}
        placeholder="3-50 位字母、数字、下划线、点或短横线"
        rules={[
          { required: true, message: '请输入用户名' },
          {
            pattern: /^[a-zA-Z0-9_.-]{3,50}$/,
            message: '用户名为 3-50 位字母、数字、下划线、点或短横线',
          },
        ]}
        fieldProps={{ autoComplete: 'off' }}
      />
      <ProFormText
        name="full_name"
        label="真实姓名"
        placeholder="请输入真实姓名"
        rules={[
          { required: true, message: '请输入真实姓名' },
          { max: 50, message: '真实姓名不超过 50 字' },
        ]}
      />
      <ProFormText.Password
        name="password"
        label="密码"
        placeholder={isEdit ? '留空则不修改密码' : '请输入密码（6-50 位）'}
        rules={
          isEdit
            ? [{ min: 6, max: 50, message: '密码长度需为 6-50 位' }]
            : [
                { required: true, message: '请输入密码' },
                { min: 6, max: 50, message: '密码长度需为 6-50 位' },
              ]
        }
        fieldProps={{ autoComplete: 'new-password' }}
      />
      <ProFormSelect
        name="role"
        label="角色"
        options={roles}
        rules={[{ required: true, message: '请选择角色' }]}
      />
      <ProFormSelect
        name="org_id"
        label="所属组织"
        options={orgs}
        allowClear
        placeholder="不选表示不属于任何具体组织"
      />
      <ProFormRadio.Group
        name="data_scope"
        label="数据范围"
        options={[
          { label: '本组织', value: 'self_org' },
          { label: '全部组织', value: 'all_orgs' },
        ]}
        rules={[{ required: true, message: '请选择数据范围' }]}
      />
      <ProFormRadio.Group
        name="status"
        label="状态"
        options={[
          { label: '正常', value: 'active' },
          { label: '禁用', value: 'disabled', disabled: isSelf },
        ]}
        rules={[{ required: true, message: '请选择状态' }]}
      />
    </ModalForm>
  );
};

export default UserFormModal;
