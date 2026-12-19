/** 合同详情 summary 接口返回结构（与 server/routes/contractDetail.mjs 对齐） */

export interface MainContractSummaryContract {
  id: number;
  org_id?: number | null;
  client_id?: number | null;
  org_name?: string | null;
  client_name?: string | null;
  contract_name: string;
  status: string;
  contract_amt?: string | number | null;
  settle_amt?: string | number | null;
  settle_date?: string | null;
  sign_date?: string | null;
  start_date?: string | null;
  finish_date?: string | null;
  warranty_years?: string | number | null;
  warranty_date?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  version?: number;
  [key: string]: unknown;
}

export interface MainSummaryMetrics {
  is_settled: boolean;
  base_amt: string | null;
  received_amt: string | null;
  received_pct: number | null;
  applied_amt: string | null;
  inv_out_net_amt: string | null;
  inv_out_pct: number | null;
  inv_out_diff_amt: string | null;
  sub_contract_amt: string | null;
  sub_paid_amt: string | null;
  bonds_in_force_count: number | null;
  bonds_near_due_count: number | null;
}

export interface MainSummaryCounts {
  receipts: number | null;
  invoice_out: number | null;
  sub_contracts: number | null;
  bonds: number | null;
  files: number | null;
  op_logs: number;
}

export interface MainSummary {
  contract: MainContractSummaryContract;
  metrics: MainSummaryMetrics;
  counts: MainSummaryCounts;
}

export interface SubMainContractRef {
  id: number;
  contract_name: string;
  status: string;
  client_name?: string | null;
  org_name?: string | null;
  contract_amt: string | null;
  settle_amt: string | null;
  settle_date: string | null;
  sign_date: string | null;
  start_date: string | null;
  finish_date: string | null;
  is_settled: boolean;
  base_amt: string | null;
}

export interface SubSummaryMetrics {
  is_settled: boolean;
  base_amt: string | null;
  paid_amt: string | null;
  paid_pct: number | null;
  applied_amt: string | null;
  inv_in_net_amt: string | null;
  inv_in_pct: number | null;
  inv_in_diff_amt: string | null;
  bonds_in_force_count: number | null;
  bonds_near_due_count: number | null;
}

export interface SubSummaryCounts {
  payments: number | null;
  invoice_in: number | null;
  bonds: number | null;
  files: number | null;
  op_logs: number;
}

export interface SubContractSummaryContract {
  id: number;
  contract_name: string;
  main_contract_id?: number | null;
  status: string;
  type?: string | null;
  org_name?: string | null;
  vendor_name?: string | null;
  contract_amt?: string | number | null;
  settle_amt?: string | number | null;
  settle_date?: string | null;
  sign_date?: string | null;
  start_date?: string | null;
  finish_date?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  version?: number;
  [key: string]: unknown;
}

export interface SubSummary {
  contract: SubContractSummaryContract;
  main_contract: SubMainContractRef | null;
  metrics: SubSummaryMetrics;
  counts: SubSummaryCounts;
}
