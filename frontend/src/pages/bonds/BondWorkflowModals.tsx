import type { FormInstance } from 'antd';
import {
  Alert,
  App,
  Col,
  DatePicker,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Segmented,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { FC } from 'react';
import { useEffect, useState } from 'react';
import {
  type BondActualForm,
  type BondRecord,
  refundBond,
  registerBond,
  renewBond,
  undoRefundBond,
} from '@/api/bonds';
import {
  BOND_ACTUAL_FORM_OPTIONS,
  BOND_PLAN_FORM,
  BOND_TYPE,
  enumText,
} from '@/constants/enums';
import { createAccountRules } from '@/utils/account';
import { formatCurrency } from '@/utils/format';

/* ------------------------------ 共用工具 ------------------------------ */

function toDayjs(value?: string | null): Dayjs | null {
  if (!value) return null;
  const date = dayjs(value);
  return date.isValid() ? date : null;
}

function formatDayjs(value?: Dayjs | null): string | null {
  return value ? value.format('YYYY-MM-DD') : null;
}

function trimOrNull(value?: string | null): string | null {
  const text = String(value ?? '').trim();
  return text || null;
}

/** 校验日期 value 不得早于基准日期字符串 */
function makeMinDateRule(
  getBaseDate: () => string | null | undefined,
  message: string,
) {
  return {
    validator: (_rule: unknown, value?: Dayjs | null) => {
      if (!value) return Promise.resolve();
      const base = getBaseDate();
      if (base && value.format('YYYY-MM-DD') < base) {
        return Promise.reject(new Error(message));
      }
      return Promise.resolve();
    },
  };
}

/** 校验结束日期不早于开始日期（读取表单中 startField 的 dayjs 值） */
function makeNotBeforeRule(
  form: FormInstance,
  startField: string,
  message: string,
  required = false,
) {
  return {
    validator: (_rule: unknown, value?: Dayjs | null) => {
      if (!value) {
        return required
          ? Promise.reject(new Error('请选择日期'))
          : Promise.resolve();
      }
      const start = form.getFieldValue(startField) as Dayjs | null | undefined;
      if (start && value.startOf('day').isBefore(start.startOf('day'))) {
        return Promise.reject(new Error(message));
      }
      return Promise.resolve();
    },
  };
}

/* ------------------------------ 登记担保弹窗 ------------------------------ */

export interface BondRegisterModalProps {
  open: boolean;
  record: BondRecord | null;
  onCancel: () => void;
  onSuccess: (updated: BondRecord) => void | Promise<void>;
}

export const BondRegisterModal: FC<BondRegisterModalProps> = ({
  open,
  record,
  onCancel,
  onSuccess,
}) => {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const actualForm = Form.useWatch('actual_form', form) as
    | BondActualForm
    | undefined;
  const lockedForm =
    record?.plan_form === 'cash' || record?.plan_form === 'letter'
      ? record.plan_form
      : null;

  useEffect(() => {
    if (!open || !record) return;
    form.resetFields();
    form.setFieldsValue({
      actual_form: lockedForm ?? undefined,
      actual_amt: Number(record.plan_amt) || undefined,
      issuer: record.issuer ?? '',
      bond_no: record.bond_no ?? '',
      start_date: dayjs(),
      end_date: null,
      payer_acct_name: record.payer_acct_name ?? '',
      payer_acct_no: record.payer_acct_no ?? '',
      payer_acct_bank: record.payer_acct_bank ?? '',
      remarks: record.remarks ?? '',
    });
  }, [open, record, lockedForm, form]);

  const typeText = enumText(BOND_TYPE, record?.type ?? '', '-');
  const planFormText = enumText(
    BOND_PLAN_FORM,
    record?.plan_form ?? 'any',
    record?.plan_form ?? 'any',
  );

  const handleFinish = async (values: Record<string, any>) => {
    if (!record || submitting) return;
    const formValue = values.actual_form as BondActualForm;
    setSubmitting(true);
    try {
      const res = await registerBond(record.id, {
        version: record.version,
        actual_form: formValue,
        actual_amt: Number(values.actual_amt),
        issuer: formValue === 'letter' ? trimOrNull(values.issuer) : null,
        bond_no: formValue === 'letter' ? trimOrNull(values.bond_no) : null,
        start_date: formatDayjs(values.start_date) ?? '',
        end_date: formatDayjs(values.end_date),
        payer_acct_name:
          formValue === 'cash' ? trimOrNull(values.payer_acct_name) : null,
        payer_acct_no:
          formValue === 'cash' ? trimOrNull(values.payer_acct_no) : null,
        payer_acct_bank:
          formValue === 'cash' ? trimOrNull(values.payer_acct_bank) : null,
        remarks: trimOrNull(values.remarks),
      });
      message.success('登记成功，担保已生效');
      await onSuccess(res.data);
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="登记担保"
      open={open}
      width={640}
      onCancel={() => {
        if (!submitting) onCancel();
      }}
      onOk={() => form.submit()}
      okText="确认登记"
      cancelText="取消"
      confirmLoading={submitting}
      closable={!submitting}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <Alert
        type="info"
        showIcon
        title={`合同约定：${typeText} · 约定金额 ${formatCurrency(record?.plan_amt)} · 约定形式 ${planFormText}`}
        description="请确认实际缴纳信息，登记完成后担保状态进入「担保中」。"
        style={{ marginBottom: 16 }}
      />
      <Form form={form} layout="vertical" onFinish={handleFinish}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              name="actual_form"
              label="实际缴纳形式"
              rules={[{ required: true, message: '请选择实际缴纳形式' }]}
              extra={
                lockedForm
                  ? `合同已约定为${enumText(BOND_PLAN_FORM, lockedForm, lockedForm)}，不可变更`
                  : undefined
              }
            >
              <Segmented
                block
                disabled={Boolean(lockedForm)}
                options={BOND_ACTUAL_FORM_OPTIONS}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="actual_amt"
              label="实际缴纳金额"
              rules={[{ required: true, message: '请填写实际缴纳金额' }]}
            >
              <InputNumber
                controls={false}
                style={{ width: '100%' }}
                min={0}
                precision={2}
                prefix="¥"
                placeholder="请输入实缴金额"
              />
            </Form.Item>
          </Col>

          {actualForm === 'letter' ? (
            <>
              <Col span={12}>
                <Form.Item
                  name="issuer"
                  label="开立机构"
                  rules={[{ required: true, message: '请填写开立机构' }]}
                >
                  <Input maxLength={100} placeholder="银行或保险机构名称" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="bond_no" label="保函编号">
                  <Input maxLength={64} placeholder="保函/保单编号（选填）" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="start_date"
                  label="生效日期"
                  rules={[{ required: true, message: '请选择生效日期' }]}
                >
                  <DatePicker style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="end_date"
                  label="到期日期"
                  dependencies={['start_date']}
                  rules={[
                    { required: true, message: '保函必须填写到期日期' },
                    makeNotBeforeRule(
                      form,
                      'start_date',
                      '到期日期不能早于生效日期',
                    ),
                  ]}
                >
                  <DatePicker style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </>
          ) : null}

          {actualForm === 'cash' ? (
            <>
              <Col span={12}>
                <Form.Item
                  name="start_date"
                  label="生效日期"
                  rules={[{ required: true, message: '请选择生效日期' }]}
                >
                  <DatePicker style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="end_date"
                  label="到期日期"
                  dependencies={['start_date']}
                  rules={[
                    makeNotBeforeRule(
                      form,
                      'start_date',
                      '到期日期不能早于生效日期',
                    ),
                  ]}
                >
                  <DatePicker
                    style={{ width: '100%' }}
                    placeholder="长期有效可不填"
                  />
                </Form.Item>
              </Col>
              <Col span={24}>
                <Typography.Text
                  type="secondary"
                  style={{ display: 'block', marginBottom: 8 }}
                >
                  缴纳方账户（现金缴纳时填写，选填）
                </Typography.Text>
              </Col>
              <Col span={8}>
                <Form.Item
                  name="payer_acct_name"
                  label="缴纳方账户名"
                  dependencies={['payer_acct_no', 'payer_acct_bank']}
                  rules={createAccountRules({
                    noLabel: '缴纳方账号',
                    bankLabel: '开户银行',
                    nameLabel: '缴纳方账户名',
                    fields: {
                      name: 'payer_acct_name',
                      no: 'payer_acct_no',
                      bank: 'payer_acct_bank',
                    },
                  })}
                >
                  <Input maxLength={200} placeholder="账户户名" />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item name="payer_acct_no" label="缴纳方账号">
                  <Input maxLength={30} placeholder="银行账号" />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item name="payer_acct_bank" label="缴纳方开户银行">
                  <Input maxLength={200} placeholder="开户银行" />
                </Form.Item>
              </Col>
            </>
          ) : null}

          <Col span={24}>
            <Form.Item name="remarks" label="备注">
              <Input.TextArea
                rows={2}
                maxLength={500}
                showCount
                placeholder="补充说明（选填）"
              />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
};

/* ------------------------------ 退还担保弹窗（仅现金） ------------------------------ */

export interface BondRefundModalProps {
  open: boolean;
  record: BondRecord | null;
  onCancel: () => void;
  onSuccess: (updated: BondRecord) => void | Promise<void>;
}

export const BondRefundModal: FC<BondRefundModalProps> = ({
  open,
  record,
  onCancel,
  onSuccess,
}) => {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const typeText = enumText(BOND_TYPE, record?.type ?? '', '-');
  const actualAmt =
    record?.actual_amt !== null &&
    record?.actual_amt !== undefined &&
    record?.actual_amt !== ''
      ? Number(record.actual_amt)
      : null;

  useEffect(() => {
    if (!open || !record) return;
    form.resetFields();
    form.setFieldsValue({
      close_date: dayjs(),
      refund_amt: actualAmt !== null ? actualAmt : undefined,
      payee_acct_name: record.payer_acct_name ?? '',
      payee_acct_no: record.payer_acct_no ?? '',
      payee_acct_bank: record.payer_acct_bank ?? '',
      remarks: record.remarks ?? '',
    });
  }, [open, record, form, actualAmt]);

  const handleFinish = async (values: Record<string, any>) => {
    if (!record || submitting) return;
    const closeDate = formatDayjs(values.close_date) ?? '';
    const refundAmt = Number(values.refund_amt);
    const payeeName = trimOrNull(values.payee_acct_name);
    const payeeNo = trimOrNull(values.payee_acct_no);
    const payeeBank = trimOrNull(values.payee_acct_bank);
    const payeeText =
      [payeeName, payeeNo, payeeBank].filter(Boolean).join(' / ') || '-';
    // 全额一次性退还口径：小于实缴金额会整单终结且不可撤销，确认前醒目提醒
    const partialRefund = actualAmt !== null && refundAmt < actualAmt;
    const confirmed = await new Promise<boolean>((resolve) => {
      modal.confirm({
        title: '确认退还担保',
        content: (
          <Flex vertical gap={6}>
            <div>实际终止日期：{closeDate || '-'}</div>
            <div>实际退还金额：{formatCurrency(refundAmt)}</div>
            <div>出款账户：{payeeText}</div>
            {partialRefund ? (
              <Alert
                type="error"
                showIcon
                style={{ marginTop: 8 }}
                title="当前退还金额小于实缴金额，提交后整单将变为已退还且不可撤销，请确认是否继续"
              />
            ) : null}
          </Flex>
        ),
        okText: '确认退还',
        cancelText: '取消',
        okButtonProps: { danger: true },
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
    if (!confirmed) return;
    setSubmitting(true);
    try {
      const res = await refundBond(record.id, {
        version: record.version,
        close_date: closeDate,
        refund_amt: refundAmt,
        payee_acct_name: payeeName,
        payee_acct_no: payeeNo,
        payee_acct_bank: payeeBank,
        remarks: trimOrNull(values.remarks),
      });
      message.success('退还成功，状态更新为已退还');
      await onSuccess(res.data);
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="退还担保"
      open={open}
      width={640}
      onCancel={() => {
        if (!submitting) onCancel();
      }}
      onOk={() => form.submit()}
      okText="确认退还"
      cancelText="取消"
      confirmLoading={submitting}
      closable={!submitting}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <Alert
        type="warning"
        showIcon
        title={`即将办理退还：${typeText} · 实缴金额 ${formatCurrency(record?.actual_amt)}`}
        description="退还金额不得超过实缴金额；收款方账户默认带出缴纳方账户，可修改。"
        style={{ marginBottom: 16 }}
      />
      <Form form={form} layout="vertical" onFinish={handleFinish}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              name="close_date"
              label="实际终止日期"
              rules={[
                { required: true, message: '请选择实际终止日期' },
                makeMinDateRule(
                  () => record?.start_date,
                  '实际终止日期不能早于生效日期',
                ),
              ]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="refund_amt"
              label="实际退还金额"
              rules={[
                { required: true, message: '请填写实际退还金额' },
                {
                  validator: (_rule: unknown, value: unknown) => {
                    if (value === undefined || value === null || value === '') {
                      return Promise.resolve();
                    }
                    const num = Number(value);
                    if (!Number.isFinite(num) || num < 0) {
                      return Promise.reject(
                        new Error('实际退还金额不能小于 0'),
                      );
                    }
                    if (actualAmt !== null && num > actualAmt) {
                      return Promise.reject(
                        new Error('实际退还金额不能超过实际缴纳金额'),
                      );
                    }
                    return Promise.resolve();
                  },
                },
              ]}
              extra={
                actualAmt !== null
                  ? `不得超过实缴金额 ${formatCurrency(actualAmt)}`
                  : undefined
              }
            >
              <InputNumber
                controls={false}
                style={{ width: '100%' }}
                min={0}
                max={actualAmt ?? undefined}
                precision={2}
                prefix="¥"
                placeholder="请输入退还金额"
              />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Typography.Text
              type="secondary"
              style={{ display: 'block', marginBottom: 8 }}
            >
              收款方账户（现金退还时填写，选填）
            </Typography.Text>
          </Col>
          <Col span={8}>
            <Form.Item
              name="payee_acct_name"
              label="收款方账户名"
              dependencies={['payee_acct_no', 'payee_acct_bank']}
              rules={createAccountRules({
                noLabel: '收款方账号',
                bankLabel: '开户银行',
                nameLabel: '收款方账户名',
                fields: {
                  name: 'payee_acct_name',
                  no: 'payee_acct_no',
                  bank: 'payee_acct_bank',
                },
              })}
            >
              <Input maxLength={200} placeholder="账户户名" />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="payee_acct_no" label="收款方账号">
              <Input maxLength={30} placeholder="银行账号" />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="payee_acct_bank" label="收款方开户银行">
              <Input maxLength={200} placeholder="开户银行" />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="remarks" label="备注">
              <Input.TextArea
                rows={2}
                maxLength={500}
                showCount
                placeholder="补充说明（选填）"
              />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
};

/* ------------------------------ 续登记保函弹窗 ------------------------------ */

export interface BondRenewModalProps {
  open: boolean;
  record: BondRecord | null;
  onCancel: () => void;
  onSuccess: (created: BondRecord) => void | Promise<void>;
}

export const BondRenewModal: FC<BondRenewModalProps> = ({
  open,
  record,
  onCancel,
  onSuccess,
}) => {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !record) return;
    const today = dayjs();
    const oldEnd = toDayjs(record.end_date);
    const start = oldEnd
      ? oldEnd.isBefore(today, 'day')
        ? today
        : oldEnd.add(1, 'day')
      : today;
    form.resetFields();
    form.setFieldsValue({
      issuer: record.issuer ?? '',
      bond_no: '',
      actual_amt:
        record.actual_amt !== null && record.actual_amt !== undefined
          ? Number(record.actual_amt)
          : Number(record.plan_amt) || undefined,
      start_date: start,
      end_date: null,
      old_close_date: oldEnd ?? start,
      remarks: '',
    });
  }, [open, record, form]);

  const handleFinish = async (values: Record<string, any>) => {
    if (!record || submitting) return;
    setSubmitting(true);
    try {
      const res = await renewBond(record.id, {
        version: record.version,
        issuer: trimOrNull(values.issuer) ?? '',
        bond_no: trimOrNull(values.bond_no),
        actual_amt: Number(values.actual_amt),
        start_date: formatDayjs(values.start_date) ?? '',
        end_date: formatDayjs(values.end_date) ?? '',
        old_close_date: formatDayjs(values.old_close_date) ?? '',
        remarks: trimOrNull(values.remarks),
      });
      message.success('续登记成功，已生成新保函记录');
      await onSuccess(res.data.created);
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSubmitting(false);
    }
  };

  const oldStart = record?.start_date ?? null;

  return (
    <Modal
      title="续登记保函"
      open={open}
      width={680}
      onCancel={() => {
        if (!submitting) onCancel();
      }}
      onOk={() => form.submit()}
      okText="确认续登记"
      cancelText="取消"
      confirmLoading={submitting}
      closable={!submitting}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <Alert
        type="info"
        showIcon
        title={`原保函：${record?.issuer || '未填开立机构'} · ${record?.bond_no || '无编号'} · 实缴 ${formatCurrency(record?.actual_amt)}`}
        description={`原保函到期日 ${record?.end_date || '-'}。确认后原保函自动变为「已过期」，新保函继承担保类型、约定金额与合同信息，状态直接生效为担保中。`}
        style={{ marginBottom: 16 }}
      />
      <Form form={form} layout="vertical" onFinish={handleFinish}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              name="issuer"
              label="新保函开立机构"
              rules={[{ required: true, message: '请填写开立机构' }]}
            >
              <Input maxLength={100} placeholder="银行或保险机构名称" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="bond_no" label="新保函编号">
              <Input maxLength={64} placeholder="保函/保单编号（选填）" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="actual_amt"
              label="新保函实缴金额"
              rules={[{ required: true, message: '请填写实缴金额' }]}
            >
              <InputNumber
                controls={false}
                style={{ width: '100%' }}
                min={0}
                precision={2}
                prefix="¥"
                placeholder="请输入实缴金额"
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="old_close_date"
              label="原保函终止日期"
              rules={[
                { required: true, message: '请选择原保函终止日期' },
                makeMinDateRule(
                  () => oldStart,
                  '原保函终止日期不能早于原保函生效日期',
                ),
              ]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="start_date"
              label="新保函生效日期"
              rules={[{ required: true, message: '请选择新生效日期' }]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="end_date"
              label="新保函到期日期"
              dependencies={['start_date']}
              rules={[
                { required: true, message: '请选择新到期日期' },
                makeNotBeforeRule(
                  form,
                  'start_date',
                  '到期日期不能早于生效日期',
                ),
              ]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="remarks" label="备注">
              <Input.TextArea
                rows={2}
                maxLength={500}
                showCount
                placeholder="续保说明（选填）"
              />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
};

/* ------------------------------ 撤销退还弹窗（仅现金） ------------------------------ */

export interface BondUndoRefundModalProps {
  open: boolean;
  record: BondRecord | null;
  onCancel: () => void;
  onSuccess: (updated: BondRecord) => void | Promise<void>;
}

export const BondUndoRefundModal: FC<BondUndoRefundModalProps> = ({
  open,
  record,
  onCancel,
  onSuccess,
}) => {
  const { message } = App.useApp();
  const [form] = Form.useForm<{ reason: string }>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !record) return;
    form.resetFields();
  }, [open, record, form]);

  const handleFinish = async (values: { reason: string }) => {
    if (!record || submitting) return;
    const reason = trimOrNull(values.reason);
    if (!reason) return;
    setSubmitting(true);
    try {
      const res = await undoRefundBond(record.id, {
        version: record.version,
        reason,
      });
      message.success('已撤销退还，担保恢复至退还前状态');
      await onSuccess(res.data);
    } catch {
      // 错误提示由 request errorHandler 统一处理
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="撤销退还"
      open={open}
      width={520}
      onCancel={() => {
        if (!submitting) onCancel();
      }}
      onOk={() => form.submit()}
      okText="确认撤销"
      cancelText="取消"
      okButtonProps={{ danger: true }}
      confirmLoading={submitting}
      closable={!submitting}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <Alert
        type="warning"
        showIcon
        title={`当前退还记录：${record?.close_date || '-'} · 退还金额 ${formatCurrency(record?.refund_amt)}`}
        description="撤销后将清空终止日期、退还金额与收款方账户，记录恢复为「担保中 / 已脱保」，之后可重新办理退还。本次操作会完整记入操作日志。"
        style={{ marginBottom: 16 }}
      />
      <Form form={form} layout="vertical" onFinish={handleFinish}>
        <Form.Item
          name="reason"
          label="撤销原因"
          rules={[
            { required: true, whitespace: true, message: '请填写撤销原因' },
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={200}
            showCount
            placeholder="例如：退还金额录错、终止日期填错、误操作等"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};
