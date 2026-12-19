import {
  DollarOutlined,
  EditOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  HistoryOutlined,
  PaperClipOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { Button, Flex, Popconfirm, Space, Spin } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '@/api/request';
import ContractBondsTab from '@/components/contract-detail/ContractBondsTab';
import ContractDetailShell, {
  type ContractDetailCard,
  type ContractDetailTab,
} from '@/components/contract-detail/ContractDetailShell';
import ContractFilesTab from '@/components/contract-detail/ContractFilesTab';
import ContractOpLogsTab from '@/components/contract-detail/ContractOpLogsTab';
import { SUB_ARCHIVE_FILE_MODULES } from '@/components/contract-detail/constants';
import type { SubSummary } from '@/components/contract-detail/types';
import { CONTRACT_STATUS } from '@/constants/enums';
import MainContractDetailDrawer from '@/pages/main-contracts/components/MainContractDetailDrawer';
import { useAuth } from '@/stores/authStore';
import { formatCurrencyOrDash } from '@/utils/format';
import SubInvoicesInTab from './SubInvoicesInTab';
import SubOverviewTab from './SubOverviewTab';
import SubPaymentsTab from './SubPaymentsTab';

export interface SubContractDetailDrawerProps {
  open: boolean;
  record: { id: number; contract_name?: string } | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  onChanged?: () => void;
  zIndex?: number;
}

/** 分包合同详情抽屉（6 个 Tab）：调用 /api/sub/:id/summary，概览下方可嵌套打开总包详情 */
const SubContractDetailDrawer: React.FC<SubContractDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
  onChanged,
  zIndex,
}) => {
  const { canAccessModule, canEditModule } = useAuth();
  const [summary, setSummary] = useState<SubSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeKey, setActiveKey] = useState('overview');
  const [refreshToken, setRefreshToken] = useState(0);
  const [mainDetail, setMainDetail] = useState<{
    id: number;
    contract_name?: string;
  } | null>(null);
  const dirtyRef = useRef(false);
  const contractId = record?.id ?? null;

  const loadSummary = useCallback(async () => {
    if (!contractId) return;
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: SubSummary }>(
        `/api/sub/${contractId}/summary`,
        { method: 'GET' },
      );
      setSummary(res.data ?? null);
    } catch {
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [contractId]);

  useEffect(() => {
    if (!open || !contractId) return;
    setActiveKey('overview');
    setSummary(null);
    setMainDetail(null);
    dirtyRef.current = false;
    void loadSummary();
  }, [open, contractId, loadSummary]);

  useEffect(() => {
    if (!open) setMainDetail(null);
  }, [open]);

  const handleChanged = useCallback(() => {
    dirtyRef.current = true;
    void loadSummary();
    setRefreshToken((prev) => prev + 1);
  }, [loadSummary]);

  const handleClose = () => {
    if (dirtyRef.current) onChanged?.();
    setMainDetail(null);
    onClose();
  };

  const contract = summary?.contract ?? null;
  const metrics = summary?.metrics ?? null;
  const counts = summary?.counts ?? null;

  const cards: ContractDetailCard[] =
    contract && metrics
      ? [
          {
            key: 'contract',
            label: '合同金额',
            value: contract.contract_amt ?? null,
            caption: `签约日期 ${contract.sign_date || '-'}`,
          },
          {
            key: 'settle',
            label: '结算金额',
            value: contract.settle_amt ?? null,
            caption: `结算日期 ${contract.settle_date || '-'}`,
          },
          {
            key: 'pay',
            label: '付款总额',
            value: metrics.paid_amt,
            pct: metrics.paid_pct,
            hint: '仅统计已付款（paid）；基数为结算金额或合同金额',
            caption: `在途申请 ${formatCurrencyOrDash(metrics.applied_amt)}`,
          },
          {
            key: 'invoice',
            label: '开票总额（净额）',
            value: metrics.inv_in_net_amt,
            pct: metrics.inv_in_pct,
            hint: '净额 = 进项开票合计（含红冲负数）；基数为结算金额或合同金额',
            caption: `差额 ${formatCurrencyOrDash(metrics.inv_in_diff_amt)}`,
          },
        ]
      : [];

  const tabs: ContractDetailTab[] =
    contract && metrics
      ? [
          {
            key: 'overview',
            label: '合同概览',
            icon: <FileTextOutlined />,
            children: (
              <SubOverviewTab
                contract={contract}
                metrics={metrics}
                mainContract={summary?.main_contract ?? null}
                canOpenMain={canAccessModule('main')}
                onOpenMain={(id) =>
                  setMainDetail({
                    id,
                    contract_name: summary?.main_contract?.contract_name,
                  })
                }
              />
            ),
          },
          ...(canAccessModule('pay')
            ? [
                {
                  key: 'pay',
                  label: '付款记录',
                  icon: <DollarOutlined />,
                  count: counts?.payments,
                  children: (
                    <SubPaymentsTab
                      subContractId={contract.id}
                      canEdit={canEditModule('pay')}
                      onChanged={handleChanged}
                      refreshToken={refreshToken}
                      paidAmt={metrics.paid_amt}
                      appliedAmt={metrics.applied_amt}
                      baseAmt={metrics.base_amt}
                      paidPct={metrics.paid_pct}
                    />
                  ),
                },
              ]
            : []),
          ...(canAccessModule('in')
            ? [
                {
                  key: 'in',
                  label: '进项开票',
                  icon: <FileDoneOutlined />,
                  count: counts?.invoice_in,
                  children: (
                    <SubInvoicesInTab
                      subContractId={contract.id}
                      netAmt={metrics.inv_in_net_amt}
                      pct={metrics.inv_in_pct}
                      refreshToken={refreshToken}
                    />
                  ),
                },
              ]
            : []),
          ...(canAccessModule('bond')
            ? [
                {
                  key: 'bond',
                  label: '保函/担保',
                  icon: <SafetyCertificateOutlined />,
                  count: counts?.bonds,
                  children: (
                    <ContractBondsTab
                      subContractId={contract.id}
                      refreshToken={refreshToken}
                    />
                  ),
                },
              ]
            : []),
          ...(canAccessModule('file')
            ? [
                {
                  key: 'file',
                  label: '合同资料',
                  icon: <PaperClipOutlined />,
                  count: counts?.files,
                  children: (
                    <ContractFilesTab
                      mainContractId={Number(contract.main_contract_id)}
                      subContractId={contract.id}
                      hostScope="SUB"
                      moduleKeys={SUB_ARCHIVE_FILE_MODULES}
                      defaultModule="sub_contract"
                      canEdit={canEditModule('file')}
                      onChanged={handleChanged}
                    />
                  ),
                },
              ]
            : []),
          {
            key: 'log',
            label: '操作日志',
            icon: <HistoryOutlined />,
            count: counts?.op_logs,
            children: (
              <ContractOpLogsTab
                moduleKey="sub"
                recordId={contract.id}
                refreshToken={refreshToken}
              />
            ),
          },
        ]
      : [];

  return (
    <>
      <ContractDetailShell
        open={open}
        onClose={handleClose}
        drawerTitle="分包合同详情"
        title={contract?.contract_name ?? record?.contract_name ?? '分包合同'}
        status={contract?.status}
        statusDict={CONTRACT_STATUS}
        headerActions={
          onEdit ? (
            <Button type="primary" icon={<EditOutlined />} onClick={onEdit}>
              编辑
            </Button>
          ) : null
        }
        cards={cards}
        tabs={
          loading && !contract
            ? [
                {
                  key: 'loading',
                  label: '加载中',
                  children: (
                    <Flex
                      justify="center"
                      align="center"
                      style={{ padding: 32 }}
                    >
                      <Spin />
                    </Flex>
                  ),
                },
              ]
            : tabs
        }
        activeKey={loading && !contract ? 'loading' : activeKey}
        onActiveKeyChange={setActiveKey}
        zIndex={zIndex}
        shareUrl={
          contractId
            ? `${window.location.origin}${window.location.pathname}?detailId=${contractId}`
            : undefined
        }
        footer={
          <Flex align="center" justify="space-between" gap={12}>
            <div>
              {onDelete ? (
                <Popconfirm
                  title="确定删除该分包合同吗？"
                  okText="删除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => onDelete()}
                >
                  <Button danger>删除</Button>
                </Popconfirm>
              ) : null}
            </div>
            <Space>
              <Button onClick={handleClose}>关闭</Button>
            </Space>
          </Flex>
        }
      />

      {/* 嵌套总包详情抽屉：保留分包上下文，higher zIndex 避免被父遮罩覆盖 */}
      {mainDetail ? (
        <MainContractDetailDrawer
          open={Boolean(mainDetail)}
          record={mainDetail}
          zIndex={1100}
          onClose={() => setMainDetail(null)}
        />
      ) : null}
    </>
  );
};

export default SubContractDetailDrawer;
