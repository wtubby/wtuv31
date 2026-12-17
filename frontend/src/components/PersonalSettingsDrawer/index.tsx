import { LockOutlined, UploadOutlined, UserOutlined } from '@ant-design/icons';
import type { UploadProps } from 'antd';
import {
  App,
  Avatar,
  Button,
  Divider,
  Drawer,
  Flex,
  Form,
  Input,
  Typography,
  Upload,
} from 'antd';
import type { FC } from 'react';
import { useState } from 'react';
import { updatePassword, uploadAvatar } from '@/api/account';
import { useAuth } from '@/stores/authStore';

const MAX_AVATAR_SIZE = 2 * 1024 * 1024;
const AVATAR_ACCEPT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];
const AVATAR_EXT_PATTERN = /\.(jpe?g|png|webp|gif)$/i;

interface PasswordFormValues {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface PersonalSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
}

const PersonalSettingsDrawer: FC<PersonalSettingsDrawerProps> = ({
  open,
  onClose,
}) => {
  const { message } = App.useApp();
  const { user, refreshUser } = useAuth();
  const [form] = Form.useForm<PasswordFormValues>();
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const beforeUpload: UploadProps['beforeUpload'] = (file) => {
    const isValidType =
      AVATAR_ACCEPT_TYPES.includes(file.type) ||
      AVATAR_EXT_PATTERN.test(file.name);
    if (!isValidType) {
      message.error('头像仅支持 JPG、PNG、WebP、GIF 格式');
      return Upload.LIST_IGNORE;
    }
    if (file.size > MAX_AVATAR_SIZE) {
      message.error('头像大小不能超过 2MB');
      return Upload.LIST_IGNORE;
    }
    return true;
  };

  const handleUpload: UploadProps['customRequest'] = async (options) => {
    const rawFile = options.file as File;
    setUploading(true);
    try {
      await uploadAvatar(rawFile);
      options.onSuccess?.({});
      message.success('头像已更新');
      await refreshUser({ silent: true });
    } catch (error) {
      const uploadError =
        error instanceof Error ? error : new Error('头像上传失败');
      options.onError?.(uploadError);
      message.error(uploadError.message || '头像上传失败');
    } finally {
      setUploading(false);
    }
  };

  const handleChangePassword = async (values: PasswordFormValues) => {
    setSubmitting(true);
    try {
      await updatePassword({
        oldPassword: values.oldPassword,
        newPassword: values.newPassword,
      });
      message.success('密码修改成功');
      form.resetFields();
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      title="个人设置"
      open={open}
      onClose={onClose}
      size={420}
      destroyOnHidden
    >
      <Flex vertical gap={24}>
        <section>
          <Typography.Title level={5} style={{ marginTop: 0 }}>
            头像
          </Typography.Title>
          <Flex align="center" gap={16}>
            <Avatar
              size={64}
              src={user?.avatar || undefined}
              icon={<UserOutlined />}
            />
            <Flex vertical gap={6} align="flex-start">
              <Upload
                accept=".jpg,.jpeg,.png,.webp,.gif"
                showUploadList={false}
                beforeUpload={beforeUpload}
                customRequest={handleUpload}
                disabled={uploading}
              >
                <Button icon={<UploadOutlined />} loading={uploading}>
                  {user?.avatar ? '更换头像' : '上传头像'}
                </Button>
              </Upload>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                支持 JPG、PNG、WebP、GIF，大小不超过 2MB
              </Typography.Text>
            </Flex>
          </Flex>
        </section>

        <Divider style={{ margin: 0 }} />

        <section>
          <Typography.Title level={5} style={{ marginTop: 0 }}>
            修改密码
          </Typography.Title>
          <Form<PasswordFormValues>
            form={form}
            layout="horizontal"
            labelCol={{ flex: '96px' }}
            wrapperCol={{ flex: '1 1 0' }}
            autoComplete="off"
            requiredMark={false}
            onFinish={handleChangePassword}
          >
            <Form.Item
              name="oldPassword"
              label="当前密码"
              rules={[{ required: true, message: '请输入当前密码' }]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                placeholder="请输入当前密码"
                autoComplete="current-password"
              />
            </Form.Item>
            <Form.Item
              name="newPassword"
              label="新密码"
              rules={[
                { required: true, message: '请输入新密码' },
                { min: 6, max: 50, message: '密码长度需为 6-50 位' },
              ]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                placeholder="请输入 6-50 位新密码"
                autoComplete="new-password"
              />
            </Form.Item>
            <Form.Item
              name="confirmPassword"
              label="确认新密码"
              dependencies={['newPassword']}
              rules={[
                { required: true, message: '请再次输入新密码' },
                ({ getFieldValue }) => ({
                  validator(_rule, value) {
                    if (!value || getFieldValue('newPassword') === value) {
                      return Promise.resolve();
                    }
                    return Promise.reject(new Error('两次输入的新密码不一致'));
                  },
                }),
              ]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                placeholder="请再次输入新密码"
                autoComplete="new-password"
              />
            </Form.Item>
            <Form.Item style={{ marginBottom: 0 }}>
              <Button type="primary" htmlType="submit" loading={submitting}>
                保存新密码
              </Button>
            </Form.Item>
          </Form>
        </section>
      </Flex>
    </Drawer>
  );
};

export default PersonalSettingsDrawer;
