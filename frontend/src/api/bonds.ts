import { request } from './request';

export type BondType = 'performance' | 'migrant_worker' | 'other';

export type BondPlanForm = 'cash' | 'letter' | 'any';

export interface BondCreatePayload {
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
