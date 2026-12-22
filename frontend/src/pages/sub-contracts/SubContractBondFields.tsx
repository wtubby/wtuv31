import { SafetyCertificateOutlined } from '@ant-design/icons';
import type { FormInstance } from 'antd';
import {
  Alert,
  Button,
  Col,
  Divider,
  Flex,
  Form,
  InputNumber,
  Row,
  Segmented,
  Switch,
  Typography,
} from 'antd';
import Decimal from 'decimal.js';
import type { FC } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { BondItem, BondPlanForm } from '@/api/bonds';
import {
  createBond,
  deleteBond,
  listBondsBySubContract,
  updateBond,
} from '@/api/bonds';
import { BOND_PLAN_FORM_OPTIONS, BOND_TYPE } from '@/constants/enums';

/** 新建分包合同时可约定的下游担保类型（顺序固定：履约 / 民工 / 其他） */
const SUB_CONTRACT_BOND_TYPES = [
  'performance',
  'migrant_worker',
  'other',
] as const;

type SubContractBondType = (typeof SUB_CONTRACT_BOND_TYPES)[number];

/** 各类担保占合同金额的默认比例（%）；未配置的类型不预填比例 */
const DEFAULT_BOND_RATIO: Partial<Record<SubContractBondType, number>> = {
  performance: 10,
  migrant_worker: 3,
};

/** 表单字段名：bond_<type>_<field>，由新建成功回调读取 */
function bondFieldName(
  type: SubContractBondType,
  field: 'enabled' | 'plan_amt' | 'ratio' | 'plan_form',
) {
  return `bond_${type}_${field}`;
}

/** 按合同金额与比例（%）计算约定金额，保留两位小数；任一值缺失返回 null */
function calcBondAmount(contractAmt: unknown, ratio: unknown): number | null {
  if (
    contractAmt === undefined ||
    contractAmt === null ||
    contractAmt === '' ||
    ratio === undefined ||
    ratio === null ||
    ratio === ''
  ) {
    return null;
  }
  const base = Number(contractAmt);
  const pct = Number(ratio);
  if (!Number.isFinite(base) || !Number.isFinite(pct)) {
    return null;
  }
  return new Decimal(base)
    .times(pct)
    .div(100)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/** 按合同金额与约定金额反算比例（%），范围 0~100 保留两位小数；任一值缺失或合同金额非正返回 null */
function calcBondRatio(contractAmt: unknown, amount: unknown): number | null {
  if (
    contractAmt === undefined ||
    contractAmt === null ||
    contractAmt === '' ||
    amount === undefined ||
    amount === null ||
    amount === ''
  ) {
    return null;
  }
  const base = Number(contractAmt);
  const amt = Number(amount);
  if (!Number.isFinite(base) || !Number.isFinite(amt) || base <= 0) {
    return null;
  }
  return new Decimal(amt)
    .div(base)
    .times(100)
    .clampedTo(0, 100)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

const BondItemFields: FC<{
  form: FormInstance;
  type: SubContractBondType;
  /** 编辑态已存在的下游担保（回填来源），新建态为 null/undefined */
  seed?: BondItem | null;
  /** 非空表示该项已锁定（非待登记担保或同类型存在多条记录），只展示不可修改 */
  lockReason?: string | null;
}> = ({ form, type, seed, lockReason }) => {
  const locked = Boolean(lockReason);
  const enabledField = bondFieldName(type, 'enabled');
  const amountField = bondFieldName(type, 'plan_amt');
  const ratioField = bondFieldName(type, 'ratio');
  const formField = bondFieldName(type, 'plan_form');
  const enabled = Form.useWatch(enabledField, form);
  const ratio = Form.useWatch(ratioField, form);
  const amount = Form.useWatch(amountField, form);
  const contractAmt = Form.useWatch('contract_amt', form);
  const defaultRatio = DEFAULT_BOND_RATIO[type];
  // driveBy：记录当前由金额还是比例驱动换算，避免两个字段互相反算造成数值漂移
  const driveBy = useRef<'amount' | 'ratio' | null>(null);
  // seedApplied：标记接口 seed 是否已回填，避免重复回填或用户手动关闭后被再次覆盖
  const seedApplied = useRef(false);

  // 编辑态回填：以已存在担保的约定金额为准写入金额/比例/形式，并锁定联动方向为
  // 金额优先，避免比例反算导致金额漂移。金额/比例/形式字段始终挂载（未开启时仅隐藏），
  // 因此这里的一次性 setFieldsValue 能稳定落到表单 store，不会被 preserve=false 的
  // 条件卸载在后续渲染中重置回 initialValue（此前金额带不出来的根因）。
  useEffect(() => {
    if (!seed || seedApplied.current) return;
    seedApplied.current = true;
    const planAmt = Number(seed.plan_amt);
    const base = Number(form.getFieldValue('contract_amt'));
    driveBy.current = 'amount';
    form.setFieldsValue({
      [enabledField]: true,
      [amountField]: Number.isFinite(planAmt) ? planAmt : undefined,
      [formField]: seed.plan_form ?? 'any',
      [ratioField]: calcBondRatio(base, planAmt) ?? defaultRatio,
    });
  }, [
    seed,
    form,
    enabledField,
    amountField,
    formField,
    ratioField,
    defaultRatio,
  ]);

  // 金额与比例双向互算：改金额反算比例，改比例或合同金额重算金额
  useEffect(() => {
    if (!enabled) return;
    if (driveBy.current === 'amount') {
      const nextRatio = calcBondRatio(contractAmt, amount);
      if (nextRatio !== null && nextRatio !== ratio) {
        form.setFieldValue(ratioField, nextRatio);
      }
      return;
    }
    const nextAmount = calcBondAmount(contractAmt, ratio);
    if (nextAmount !== null && nextAmount !== amount) {
      form.setFieldValue(amountField, nextAmount);
    }
  }, [enabled, contractAmt, ratio, amount, form, amountField, ratioField]);

  return (
    <Row gutter={16} align="middle">
      <Col span={enabled ? 6 : 24}>
        <Form.Item
          name={enabledField}
          label={BOND_TYPE[type].label}
          valuePropName="checked"
          style={{ marginBottom: 0 }}
        >
          <Switch
            size="small"
            disabled={locked}
            onChange={(checked) => {
              if (locked) return;
              // 用户手动开关时重置联动方向：关闭后清空金额/比例/形式，
              // 重新开启按默认比例驱动金额
              if (!checked) {
                driveBy.current = null;
                seedApplied.current = true;
                form.setFieldsValue({
                  [amountField]: undefined,
                  [ratioField]: defaultRatio,
                  [formField]: 'any',
                });
              }
            }}
          />
        </Form.Item>
      </Col>
      {/* 金额/比例/形式字段始终挂载，仅在未开启时隐藏，保证回填值不被条件卸载重置 */}
      <Col span={6} style={{ display: enabled ? undefined : 'none' }}>
        <Form.Item
          name={amountField}
          label="金额"
          labelCol={{ flex: 'none' }}
          wrapperCol={{ flex: 1 }}
          style={{ marginBottom: 0 }}
          rules={enabled ? [{ required: true, message: '请填写金额' }] : []}
        >
          <InputNumber
            controls={false}
            disabled={locked}
            style={{ width: 110 }}
            min={0}
            precision={2}
            placeholder="请输入金额"
            onChange={() => {
              if (locked) return;
              driveBy.current = 'amount';
            }}
          />
        </Form.Item>
      </Col>
      <Col span={6} style={{ display: enabled ? undefined : 'none' }}>
        <Form.Item
          name={ratioField}
          label="比例"
          initialValue={defaultRatio}
          labelCol={{ flex: 'none' }}
          wrapperCol={{ flex: 1 }}
          style={{ marginBottom: 0 }}
        >
          <InputNumber
            disabled={locked}
            style={{ width: 110 }}
            min={0}
            max={100}
            precision={2}
            suffix="%"
            placeholder="按合同比例"
            onChange={() => {
              if (locked) return;
              driveBy.current = 'ratio';
            }}
          />
        </Form.Item>
      </Col>
      <Col span={6} style={{ display: enabled ? undefined : 'none' }}>
        <Form.Item
          name={formField}
          label="形式"
          initialValue="any"
          labelCol={{ flex: 'none' }}
          wrapperCol={{ flex: 1 }}
          style={{ marginBottom: 0 }}
        >
          <Segmented options={BOND_PLAN_FORM_OPTIONS} block disabled={locked} />
        </Form.Item>
      </Col>
      {locked ? (
        <Col span={24} style={{ marginTop: 4 }}>
          <Typography.Text type="warning" style={{ fontSize: 12 }}>
            {lockReason}
          </Typography.Text>
        </Col>
      ) : null}
    </Row>
  );
};

/**
 * 按类型统计现有担保记录条数：同类型并存多条时表单不再静默只操作最新一条
 */
function countByType(bonds: BondItem[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const bond of bonds) {
    map.set(bond.type, (map.get(bond.type) ?? 0) + 1);
  }
  return map;
}

/**
 * 按类型取最新登记的一条担保（id 最大）——「维护口径」：
 * 用于分包合同表单回填与担保约定同步，始终跟随最新登记的那条记录。
 * 与列表展示口径（后端 bond_summary：同类型优先取有效担保）语义不同，勿混用。
 */
function latestByType(bonds: BondItem[]): Map<string, BondItem> {
  const map = new Map<string, BondItem>();
  for (const bond of bonds) {
    const prev = map.get(bond.type);
    if (!prev || bond.id > prev.id) {
      map.set(bond.type, bond);
    }
  }
  return map;
}

/**
 * 新建 / 编辑分包合同抽屉共用的担保约定表单字段（位于分包合同表单内）。
 * 传入 subContractId（编辑态）时，自动回填该分包合同已存在的担保约定。
 */
export type BondLoadState = 'loading' | 'ready' | 'error';

export const SubContractBondFields: FC<{
  form: FormInstance;
  subContractId?: number;
  onLoadStateChange?: (state: BondLoadState) => void;
}> = ({ form, subContractId, onLoadStateChange }) => {
  // 编辑态：按类型缓存已存在的最新担保及记录条数，供回填与锁定判断
  const [seedMap, setSeedMap] = useState<Map<string, BondItem>>(new Map());
  const [countMap, setCountMap] = useState<Map<string, number>>(new Map());
  const [loadState, setLoadState] = useState<BondLoadState>('ready');
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!subContractId) {
      setSeedMap(new Map());
      setCountMap(new Map());
      setLoadState('ready');
      onLoadStateChange?.('ready');
      return;
    }
    let cancelled = false;
    setLoadState('loading');
    onLoadStateChange?.('loading');
    listBondsBySubContract(subContractId)
      .then((bonds) => {
        if (cancelled) return;
        setSeedMap(latestByType(bonds));
        setCountMap(countByType(bonds));
        setLoadState('ready');
        onLoadStateChange?.('ready');
      })
      .catch(() => {
        if (cancelled) return;
        // 加载失败必须保留明确的错误态，不能把已有担保当成“全部未开启”继续保存
        setSeedMap(new Map());
        setCountMap(new Map());
        setLoadState('error');
        onLoadStateChange?.('error');
      });
    return () => {
      cancelled = true;
    };
  }, [subContractId, reloadToken, onLoadStateChange]);

  return (
    <Flex vertical gap={8} style={{ marginTop: 4 }}>
      <Divider style={{ margin: '4px 0 8px' }} />
      <Flex align="center" gap={6}>
        <SafetyCertificateOutlined />
        <Typography.Text strong>担保约定</Typography.Text>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        可选：约定各类担保的金额与形式，保存后将自动同步待登记的下游担保记录，实缴信息可在担保管理中登记。
      </Typography.Text>
      {loadState === 'error' ? (
        <Alert
          type="error"
          showIcon
          title="担保约定加载失败，已阻止保存以避免误删或重复创建"
          action={
            <Button size="small" onClick={() => setReloadToken((v) => v + 1)}>
              重试
            </Button>
          }
        />
      ) : null}
      {SUB_CONTRACT_BOND_TYPES.map((type) => {
        const seed = seedMap.get(type) ?? null;
        const count = countMap.get(type) ?? 0;
        // 同类型多条记录不再静默只操作最新一条；非待登记担保锁定只读
        const lockReason =
          count > 1
            ? '该类型存在多条担保记录，请前往担保管理处理'
            : seed && seed.status !== 'pending'
              ? '已登记/流转中，请前往担保管理操作'
              : null;
        return (
          <BondItemFields
            key={type}
            form={form}
            type={type}
            seed={seed}
            lockReason={lockReason}
          />
        );
      })}
    </Flex>
  );
};

function toPlanForm(raw: unknown): BondPlanForm {
  if (raw === 'cash' || raw === 'letter' || raw === 'any') {
    return raw;
  }
  return 'any';
}

/** 新建分包合同成功后，按表单中勾选并填写的担保约定创建下游担保（待登记） */
export async function createSubContractBonds(
  subContractId: number,
  orgId: number,
  values: Record<string, unknown>,
): Promise<{ created: number; failed: number }> {
  let created = 0;
  let failed = 0;
  for (const type of SUB_CONTRACT_BOND_TYPES) {
    if (!values[bondFieldName(type, 'enabled')]) {
      continue;
    }
    const planAmt = Number(values[bondFieldName(type, 'plan_amt')]);
    if (!Number.isFinite(planAmt)) {
      failed += 1;
      continue;
    }
    try {
      await createBond({
        org_id: orgId,
        sub_contract_id: subContractId,
        type,
        plan_amt: planAmt,
        plan_form: toPlanForm(values[bondFieldName(type, 'plan_form')]),
      });
      created += 1;
    } catch {
      // 错误提示由 request errorHandler 统一处理
      failed += 1;
    }
  }
  return { created, failed };
}

interface SubContractBondSyncResult {
  created: number;
  updated: number;
  deleted: number;
  failed: number;
  /** 查询失败导致整个同步过程未执行 */
  aborted: boolean;
  /** 非待登记担保或同类型多条记录受保护，未随合同表单开关变更 */
  protected: number;
}

/** 提示级别：success 用 message.success，warning 用 message.warning */
type BondSyncNotice = { level: 'success' | 'warning'; text: string };

/** 新建合同后担保创建结果的提示文案 */
export function describeBondCreateResult(result: {
  created: number;
  failed: number;
}): BondSyncNotice | null {
  if (result.failed > 0) {
    return {
      level: 'warning',
      text:
        result.created > 0
          ? `已创建 ${result.created} 条担保约定，${result.failed} 条创建失败，请在担保管理中补充`
          : '担保约定创建失败，请在担保管理中补充登记',
    };
  }
  if (result.created > 0) {
    return {
      level: 'success',
      text: `已同步创建 ${result.created} 条担保约定`,
    };
  }
  return null;
}

/** 编辑合同后担保同步结果的提示文案（无变更时返回 null） */
export function describeBondSyncResult(
  result: SubContractBondSyncResult,
): BondSyncNotice | null {
  if (result.aborted) {
    return {
      level: 'warning',
      text: '合同已保存，但担保现况查询失败，本次未变更担保数据，请重新编辑后重试',
    };
  }
  const parts: string[] = [];
  if (result.created > 0) parts.push(`新增 ${result.created}`);
  if (result.updated > 0) parts.push(`更新 ${result.updated}`);
  if (result.deleted > 0) parts.push(`删除 ${result.deleted}`);
  if (result.protected > 0) parts.push(`保留受保护 ${result.protected}`);
  if (result.failed > 0) parts.push(`失败 ${result.failed}`);
  if (parts.length === 0) {
    return null;
  }
  return {
    level: result.failed > 0 || result.protected > 0 ? 'warning' : 'success',
    text: `担保约定已同步（${parts.join('、')}）`,
  };
}

/**
 * 编辑分包合同成功后，按表单中的担保约定同步下游担保（每类型一条）：
 * - 同类型存在多条记录 → 视为受保护，不做任何增删改，避免只操作最新一条
 * - 勾选且已存在 → pending 记录金额/形式变化时更新；非 pending 记录只读保留并计入 protected
 * - 勾选且不存在 → 新建
 * - 取消勾选且已存在 → 仅删除 pending 记录，非 pending 保留
 */
export async function syncSubContractBonds(
  subContractId: number,
  orgId: number,
  values: Record<string, unknown>,
): Promise<SubContractBondSyncResult> {
  let created = 0;
  let updated = 0;
  let deleted = 0;
  let failed = 0;
  let protectedCount = 0;
  let bonds: BondItem[];
  try {
    bonds = await listBondsBySubContract(subContractId);
  } catch {
    // 查询结果不明时不得继续增删，避免重复创建或误删已有担保
    return {
      created: 0,
      updated: 0,
      deleted: 0,
      failed: 1,
      aborted: true,
      protected: 0,
    };
  }
  const byType = latestByType(bonds);
  const counts = countByType(bonds);
  for (const type of SUB_CONTRACT_BOND_TYPES) {
    // 同类型并存多条：无法确定该操作哪一条，保持原样并计入受保护
    if ((counts.get(type) ?? 0) > 1) {
      protectedCount += 1;
      continue;
    }
    const enabled = Boolean(values[bondFieldName(type, 'enabled')]);
    const existing = byType.get(type);
    if (enabled) {
      const planAmt = Number(values[bondFieldName(type, 'plan_amt')]);
      if (!Number.isFinite(planAmt)) {
        failed += 1;
        continue;
      }
      const planForm = toPlanForm(values[bondFieldName(type, 'plan_form')]);
      try {
        if (existing) {
          const amtChanged = Number(existing.plan_amt) !== planAmt;
          const formChanged = (existing.plan_form ?? 'any') !== planForm;
          if (amtChanged || formChanged) {
            // 非待登记担保不允许被分包表单悄悄修改约定金额/形式（与取消勾选删除保护口径一致）
            if (existing.status !== 'pending') {
              protectedCount += 1;
              continue;
            }
            await updateBond(
              existing.id,
              { plan_amt: planAmt, plan_form: planForm },
              existing.version,
            );
            updated += 1;
          }
        } else {
          await createBond({
            org_id: orgId,
            sub_contract_id: subContractId,
            type,
            plan_amt: planAmt,
            plan_form: planForm,
          });
          created += 1;
        }
      } catch {
        failed += 1;
      }
    } else if (existing) {
      if (existing.status !== 'pending') {
        protectedCount += 1;
        continue;
      }
      try {
        await deleteBond(existing.id, existing.version);
        deleted += 1;
      } catch {
        failed += 1;
      }
    }
  }
  return {
    created,
    updated,
    deleted,
    failed,
    aborted: false,
    protected: protectedCount,
  };
}
