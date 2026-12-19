import {
  DollarOutlined,
  EditOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  HistoryOutlined,
  PaperClipOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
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
import { MAIN_ARCHIVE_FILE_MODULES } from '@/components/contract-detail/constants';
import type { MainSummary } from '@/components/contract-detail/types';
import { CONTRACT_STATUS } from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import { formatCurrencyOrDash } from '@/utils/format';
import MainInvoicesOutTab from './MainInvoicesOutTab';
import MainOverviewTab from './MainOverviewTab';
import MainReceiptsTab from './MainReceiptsTab';
import MainSubContractsTab from './MainSubContractsTab';

export interface MainContractDetailDrawerProps {
  open: boolean;
  /** 仅依赖 id；直达链接打开时可只传 { id } */
  record: { id: number; contract_name?: string } | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  /** 关闭抽屉时通知主表刷新（仅本会话发生写操作时触发） */
  onChanged?: () => void;
  zIndex?: number;
}

/** 总包合同详情抽屉（7 个 Tab）：调用 /api/main/:id/summary 聚合数据 */
const MainContractDetailDrawer: React.FC<MainContractDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
  onChanged,
  zIndex,
}) => {
  const { canAccessModule, canEditModule } = useAuth();
  const [summary, setSummary] = useState<MainSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeKey, setActiveKey] = useState('overview');
  const [refreshToken, setRefreshToken] = useState(0);
  const dirtyRef = useRef(false);
  const contractId = record?.id ?? null;

  const loadSummary = useCallback(async () => {
    if (!contractId) return;
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: MainSummary }>(
        `/api/main/${contractId}/summary`,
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
    dirtyRef.current = false;
    void loadSummary();
  }, [open, contractId, loadSummary]);

  // 子 Tab 写操作后：重拉 summary + 递增 refreshToken（只影响当前激活 Tab）
  const handleChanged = useCallback(() => {
    dirtyRef.current = true;
    void loadSummary();
    setRefreshToken((prev) => prev + 1);
  }, [loadSummary]);

  const handleClose = () => {
    if (dirtyRef.current) onChanged?.();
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
            key: 'receive',
            label: '收款总额',
            value: metrics.received_amt,
            pct: metrics.received_pct,
            hint: '仅统计已到账（received）；基数为结算金额或合同金额',
            caption: `在途请款 ${formatCurrencyOrDash(metrics.applied_amt)}`,
          },
          {
            key: 'invoice',
            label: '开票总额（净额）',
            value: metrics.inv_out_net_amt,
            pct: metrics.inv_out_pct,
            hint: '净额 = 销项开票合计（含红冲负数）；基数为结算金额或合同金额',
            caption: `差额 ${formatCurrencyOrDash(metrics.inv_out_diff_amt)}`,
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
            children: <MainOverviewTab contract={contract} metrics={metrics} />,
          },
          ...(canAccessModule('receive')
            ? [
                {
                  key: 'receive',
                  label: '收款记录',
                  icon: <DollarOutlined />,
                  count: counts?.receipts,
                  children: (
                    <MainReceiptsTab
                      mainContractId={contract.id}
                      canEdit={canEditModule('receive')}
                      onChanged={handleChanged}
                      refreshToken={refreshToken}
                      receivedAmt={metrics.received_amt}
                      appliedAmt={metrics.applied_amt}
                      baseAmt={metrics.base_amt}
                      receivedPct={metrics.received_pct}
                    />
                  ),
                },
              ]
            : []),
          ...(canAccessModule('out')
            ? [
                {
                  key: 'out',
                  label: '销项开票',
                  icon: <FileDoneOutlined />,
                  count: counts?.invoice_out,
                  children: (
                    <MainInvoicesOutTab
                      mainContractId={contract.id}
                      netAmt={metrics.inv_out_net_amt}
                      pct={metrics.inv_out_pct}
                      refreshToken={refreshToken}
                    />
                  ),
                },
              ]
            : []),
          ...(canAccessModule('sub')
            ? [
                {
                  key: 'sub',
                  label: '分包合同',
                  icon: <TeamOutlined />,
                  count: counts?.sub_contracts,
                  children: (
                    <MainSubContractsTab
                      mainContractId={contract.id}
                      canAccessPay={canAccessModule('pay')}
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
                      mainContractId={contract.id}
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
                      mainContractId={contract.id}
                      hostScope="MAIN"
                      moduleKeys={MAIN_ARCHIVE_FILE_MODULES}
                      defaultModule="main_contract"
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
                moduleKey="main"
                recordId={contract.id}
                refreshToken={refreshToken}
              />
            ),
          },
        ]
      : [];

  return (
    <ContractDetailShell
      open={open}
      onClose={handleClose}
      drawerTitle="总包合同详情"
      title={contract?.contract_name ?? record?.contract_name ?? '总包合同'}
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
                  <Flex justify="center" align="center" style={{ padding: 32 }}>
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
                title="确定删除该总包合同吗？"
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
  );
};

export default MainContractDetailDrawer;
