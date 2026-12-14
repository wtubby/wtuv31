import { request } from '@umijs/max';

export type BankAccountOwnerType = 'org' | 'company';

export type AccountStatus = 'active' | 'frozen' | 'closed';

export interface BankAccountItem {
  id: number;
  org_id: number | null;
  company_id: number | null;
  acct_name: string;
  acct_no: string;
  acct_bank: string;
  is_default: number;
  status: AccountStatus;
  remarks?: string | null;
  version: number;
  creator_id?: number;
  created_at?: string;
  updated_at?: string;
}

export interface BankAccountFormValues {
  acct_name: string;
  acct_no: string;
  acct_bank: string;
  status: AccountStatus;
  remarks?: string;
}

/** 查询账号列表 GET /api/bank-accounts */
export async function queryBankAccounts(
  ownerType: BankAccountOwnerType,
  ownerId: number,
) {
  return request<{ success: boolean; data: BankAccountItem[] }>(
    '/api/bank-accounts',
    {
      method: 'GET',
      params: { owner_type: ownerType, owner_id: ownerId },
    },
  );
}

/** 新建账号 POST /api/bank-accounts */
export async function createBankAccount(
  ownerType: BankAccountOwnerType,
  ownerId: number,
  data: BankAccountFormValues,
) {
  return request<{ success: boolean; data: BankAccountItem }>(
    '/api/bank-accounts',
    {
      method: 'POST',
      data: { owner_type: ownerType, owner_id: ownerId, ...data },
    },
  );
}

/** 编辑账号 / 设为默认 PUT /api/bank-accounts/:id */
export async function updateBankAccount(
  id: number,
  data: Partial<BankAccountFormValues> & {
    is_default?: boolean;
    version: number;
  },
) {
  return request<{ success: boolean; data: BankAccountItem }>(
    `/api/bank-accounts/${id}`,
    {
      method: 'PUT',
      data,
    },
  );
}

/** 删除账号 DELETE /api/bank-accounts/:id */
export async function deleteBankAccount(id: number, version: number) {
  return request<{ success: boolean; data: Record<string, never> }>(
    `/api/bank-accounts/${id}`,
    {
      method: 'DELETE',
      params: { version },
    },
  );
}
