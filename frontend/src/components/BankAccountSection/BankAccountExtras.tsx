import { BankOutlined } from '@ant-design/icons';
import type { FormInstance } from 'antd';
import { Col, Divider, Flex, Form, Input, Row, Switch, Typography } from 'antd';
import type { FC } from 'react';
import { useEffect, useRef } from 'react';
import type { BankAccountOwnerType } from '@/api/bankAccounts';
import { createBankAccount } from '@/api/bankAccounts';
import type { BankAccountOwner } from '@/components/BankAccountSection';
import BankAccountSection from '@/components/BankAccountSection';

interface FirstBankAccountFieldsProps {
  form: FormInstance;
  /** 归属实体名称，用于表单文案（如「单位」「组织」） */
  entityLabel?: string;
  /** 实体名称字段名，账户名称默认跟随该字段 */
  entityNameField?: string;
}

/** 新建组织/单位抽屉内的首个银行账号表单字段（位于实体表单内） */
export const FirstBankAccountFields: FC<FirstBankAccountFieldsProps> = ({
  form,
  entityLabel = '单位',
  entityNameField = 'name',
}) => {
  const includeFirst = Form.useWatch('include_first_bank', form);
  const entityName = Form.useWatch(entityNameField, form);
  // 记录最近一次自动带出的账户名称，用于识别用户是否已手动改过
  const autoFilledRef = useRef<string | undefined>(undefined);

  // 账户名称默认跟随组织/单位名称：用户手动改过账户名称后不再覆盖
  useEffect(() => {
    if (!includeFirst) {
      return;
    }
    const next = typeof entityName === 'string' ? entityName.trim() : '';
    if (!next) {
      return;
    }
    // 直接读表单 store：useWatch 对条件挂载字段的刷新会滞后一拍
    const current = form.getFieldValue('first_bank_acct_name');
    if (current !== undefined && current !== autoFilledRef.current) {
      return;
    }
    autoFilledRef.current = next;
    form.setFieldValue('first_bank_acct_name', next);
  }, [includeFirst, entityName, form]);

  return (
    <Flex vertical gap={8} style={{ marginTop: 4 }}>
      <Divider style={{ margin: '4px 0 8px' }} />
      <Flex align="center" gap={6}>
        <BankOutlined />
        <Typography.Text strong>银行账号</Typography.Text>
      </Flex>
      <Form.Item
        name="include_first_bank"
        label="同时添加首个银行账号"
        valuePropName="checked"
        style={{ marginBottom: 4 }}
      >
        <Switch checkedChildren="添加" unCheckedChildren="跳过" />
      </Form.Item>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {`可选：创建${entityLabel}时同时添加首个银行账号，更多账号可在保存后于${entityLabel}详情中管理。`}
      </Typography.Text>
      {includeFirst ? (
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              name="first_bank_acct_name"
              label="账户名称"
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: '请填写账户名称',
                },
              ]}
            >
              <Input maxLength={200} placeholder="请输入账户名称（户名）" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="first_bank_acct_no"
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
              name="first_bank_acct_bank"
              label="开户银行"
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: '请填写开户银行',
                },
              ]}
            >
              <Input maxLength={200} placeholder="请输入开户银行" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="first_bank_remarks" label="备注">
              <Input maxLength={500} placeholder="选填" />
            </Form.Item>
          </Col>
        </Row>
      ) : null}
    </Flex>
  );
};

/** 新建实体保存后，按表单勾选与填写内容创建首个银行账号（返回是否创建成功） */
export async function createFirstBankAccount(
  ownerType: BankAccountOwnerType,
  ownerId: number,
  values: Record<string, unknown>,
): Promise<boolean> {
  if (!values.include_first_bank) {
    return false;
  }
  const acctName = String(values.first_bank_acct_name ?? '').trim();
  const acctNo = String(values.first_bank_acct_no ?? '').trim();
  const acctBank = String(values.first_bank_acct_bank ?? '').trim();
  if (!acctName || !acctNo || !acctBank) {
    return false;
  }
  try {
    await createBankAccount(ownerType, ownerId, {
      acct_name: acctName,
      acct_no: acctNo,
      acct_bank: acctBank,
      status: 'active',
      remarks: String(values.first_bank_remarks ?? '').trim() || undefined,
    });
    return true;
  } catch {
    // 错误提示由 request errorHandler 统一处理
    return false;
  }
}

interface BankAccountsPanelProps {
  /** 归属类型：组织（我方账户）或单位（客商账户） */
  ownerType: BankAccountOwnerType;
  record: BankAccountOwner;
  refreshToken?: number;
  onChanged?: () => void;
  readOnly?: boolean;
}

/** 编辑组织/单位抽屉内的银行账号管理区块（独立于实体表单，避免表单嵌套） */
export const BankAccountsPanel: FC<BankAccountsPanelProps> = ({
  ownerType,
  record,
  refreshToken,
  onChanged,
  readOnly = false,
}) => (
  <Flex vertical gap={8} style={{ marginTop: 4 }}>
    <Divider style={{ margin: '4px 0 8px' }} />
    <Flex align="center" gap={6}>
      <BankOutlined />
      <Typography.Text strong>银行账号</Typography.Text>
    </Flex>
    <BankAccountSection
      ownerType={ownerType}
      owner={record}
      refreshToken={refreshToken}
      onChanged={onChanged}
      readOnly={readOnly}
    />
  </Flex>
);
