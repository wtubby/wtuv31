import { request } from './request';

export type BondType = 'performance' | 'migrant_worker' | 'other';

export type BondPlanForm = 'cash' | 'letter' | 'any';

export type BondActualForm = 'cash' | 'letter';

interface BondCreatePayload {
  org_id: number;
  main_contract_id?: number | null;
  sub_contract_id?: number | null;
  type: BondType;
  plan_amt: number;
  plan_form?: BondPlanForm;
  remarks?: string;
}

export interface BondItem {
  id: number;
  org_id: number;
  main_contract_id?: number | null;
  sub_contract_id?: number | null;
  type: BondType;
  status: string;
  plan_amt: string;
  plan_form: BondPlanForm;
  remarks?: string | null;
  version: number;
}

/** 担保列表/详情完整记录（通用 CRUD 联查字段 + 续保链字段） */
export interface BondRecord extends BondItem {
  org_name?: string | null;
  main_contract_name?: string | null;
  main_client_name?: string | null;
  main_company_name?: string | null;
  sub_contract_name?: string | null;
  sub_vendor_name?: string | null;
  sub_company_name?: string | null;
  actual_form?: BondActualForm | null;
  actual_amt?: string | number | null;
  issuer?: string | null;
  bond_no?: string | null;
  renewed_from_id?: number | null;
  renewed_to_id?: number | null;
  payee_acct_name?: string | null;
  payee_acct_no?: string | null;
  payee_acct_bank?: string | null;
  payer_acct_name?: string | null;
  payer_acct_no?: string | null;
  payer_acct_bank?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  /** 关联合同竣工日期：非空表示项目已竣工，到期日已过也不再标逾期 */
  contract_finish_date?: string | null;
  close_date?: string | null;
  refund_amt?: string | number | null;
  /** 服务端统计的担保附件数 */
  file_count?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: unknown;
}

interface BondRegisterPayload {
  version: number;
  actual_form: BondActualForm;
  actual_amt: number;
  issuer?: string | null;
  bond_no?: string | null;
  start_date: string;
  end_date?: string | null;
  payer_acct_name?: string | null;
  payer_acct_no?: string | null;
  payer_acct_bank?: string | null;
  remarks?: string | null;
}

interface BondRefundPayload {
  version: number;
  close_date: string;
  refund_amt?: number | null;
  payee_acct_name?: string | null;
  payee_acct_no?: string | null;
  payee_acct_bank?: string | null;
  remarks?: string | null;
}

interface BondUndoRefundPayload {
  version: number;
  reason: string;
}

interface BondRenewPayload {
  version: number;
  issuer: string;
  bond_no?: string | null;
  actual_amt: number;
  start_date: string;
  end_date: string;
  old_close_date: string;
  remarks?: string | null;
}

interface BondDetailResult {
  record: BondRecord;
  chain: BondRecord[];
}

interface BondRenewResult {
  replaced: BondRecord;
  created: BondRecord;
}

export interface BondLogItem {
  id: number;
  action: string;
  operator_name?: string | null;
  changes?: unknown;
  created_at?: string | null;
  [key: string]: unknown;
}

/** 新建担保 POST /api/bond */
export async function createBond(data: BondCreatePayload) {
  return request<{ success: boolean; data: BondItem }>('/api/bond', {
    method: 'POST',
    data,
  });
}

/** 更新担保 PUT /api/bond/:id（部分字段 + version 乐观锁） */
export async function updateBond(
  id: number,
  data: { plan_amt?: number; plan_form?: BondPlanForm; remarks?: string },
  version: number,
) {
  return request<{ success: boolean; data: BondItem }>(`/api/bond/${id}`, {
    method: 'PUT',
    data: { ...data, version },
  });
}

/** 删除担保 DELETE /api/bond/:id */
export async function deleteBond(id: number, version?: number) {
  return request<{ success: boolean }>(`/api/bond/${id}`, {
    method: 'DELETE',
    params: version !== undefined ? { version } : undefined,
  });
}

/** 担保详情 + 续保链 GET /api/bond/:id/detail */
export async function getBondDetail(id: number) {
  return request<{ success: boolean; data: BondDetailResult }>(
    `/api/bond/${id}/detail`,
    { method: 'GET' },
  );
}

/** 担保续保链操作日志 GET /api/bond/:id/logs */
export async function getBondLogs(id: number) {
  return request<{ success: boolean; data: BondLogItem[] }>(
    `/api/bond/${id}/logs`,
    { method: 'GET' },
  );
}

/** 登记担保 POST /api/bond/:id/register */
export async function registerBond(id: number, data: BondRegisterPayload) {
  return request<{ success: boolean; data: BondRecord }>(
    `/api/bond/${id}/register`,
    { method: 'POST', data },
  );
}

/** 退还/解除担保 POST /api/bond/:id/refund */
export async function refundBond(id: number, data: BondRefundPayload) {
  return request<{ success: boolean; data: BondRecord }>(
    `/api/bond/${id}/refund`,
    { method: 'POST', data },
  );
}

/** 撤销现金担保退还 POST /api/bond/:id/undo-refund */
export async function undoRefundBond(id: number, data: BondUndoRefundPayload) {
  return request<{ success: boolean; data: BondRecord }>(
    `/api/bond/${id}/undo-refund`,
    { method: 'POST', data },
  );
}

/** 续登记保函 POST /api/bond/:id/renew */
export async function renewBond(id: number, data: BondRenewPayload) {
  return request<{ success: boolean; data: BondRenewResult }>(
    `/api/bond/${id}/renew`,
    { method: 'POST', data },
  );
}

/** 按分包合同查询关联担保列表 GET /api/bond */
export async function listBondsBySubContract(subContractId: number) {
  const res = await request<{ success: boolean; data: BondItem[] }>(
    '/api/bond',
    {
      method: 'GET',
      params: { current: 1, pageSize: 100, sub_contract_id: subContractId },
    },
  );
  return res.data ?? [];
}
