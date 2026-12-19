import { CopyOutlined } from '@ant-design/icons';
import type { TabsProps } from 'antd';
import {
  App,
  Button,
  Card,
  Col,
  Drawer,
  Flex,
  Progress,
  Row,
  Statistic,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  theme,
} from 'antd';
import type { ReactNode } from 'react';
import { type EnumDict, enumColor, enumText } from '@/constants/enums';

/** 顶部 4 格资金进度卡片配置 */
export interface ContractDetailCard {
  key: string;
  label: string;
  /** null 表示无权限或无数值，展示 '-' */
  value: number | string | null;
  pct?: number | null;
  caption?: string;
  hint?: string;
  accent?: { bg?: string; color?: string };
}

export interface ContractDetailTab {
  key: string;
  label: string;
  icon?: ReactNode;
  /** 数量后缀（括号展示）；null / undefined 不显示 */
  count?: number | null;
  children: ReactNode;
}

export interface ContractDetailShellProps {
  open: boolean;
  onClose: () => void;
  drawerTitle: ReactNode;
  /** 合同名称 */
  title: ReactNode;
  status?: string | null;
  statusDict?: EnumDict;
  /** 右侧高频操作按钮插槽 */
  headerActions?: ReactNode;
  cards: ContractDetailCard[];
  tabs: ContractDetailTab[];
  activeKey: string;
  onActiveKeyChange: (key: string) => void;
  footer?: ReactNode;
  /** 传入后显示「复制直达链接」按钮 */
  shareUrl?: string;
  zIndex?: number;
}

/**
 * 合同详情公共外壳：
 * - Drawer（size=min(1120px, 94vw)、destroyOnHidden）
 * - 固定头部标题行 + 4 格资金进度卡片 + 带数量 Tabs
 * - Tabs 只渲染激活项：避免隐藏页签跟随 refreshToken 发请求
 */
const ContractDetailShell: React.FC<ContractDetailShellProps> = ({
  open,
  onClose,
  drawerTitle,
  title,
  status,
  statusDict,
  headerActions,
  cards,
  tabs,
  activeKey,
  onActiveKeyChange,
  footer,
  shareUrl,
  zIndex,
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      message.success('直达链接已复制');
    } catch {
      message.error('复制失败，请手动复制地址栏链接');
    }
  };

  const items: TabsProps['items'] = tabs.map((tab) => ({
    key: tab.key,
    icon: tab.icon,
    label: (
      <span>
        {tab.label}
        {tab.count === null || tab.count === undefined
          ? null
          : ` (${tab.count})`}
      </span>
    ),
    // 只渲染激活项：隐藏 Tab 不挂载，不会跟随 refreshToken 触发请求
    children: activeKey === tab.key ? tab.children : null,
  }));

  return (
    <Drawer
      title={drawerTitle}
      open={open}
      size="min(1120px, 94vw)"
      zIndex={zIndex}
      onClose={onClose}
      destroyOnHidden
      styles={{
        body: {
          padding: '16px 24px',
          background: token.colorBgLayout,
        },
        footer: { background: token.colorBgContainer },
      }}
      footer={footer}
    >
      <Flex vertical gap={16}>
        {/* 固定头部：名称 + 状态 + 副信息 + 右侧操作 */}
        <Flex vertical gap={8}>
          <Flex align="center" justify="space-between" gap={12} wrap>
            <Flex align="center" gap={8} wrap>
              <Typography.Title level={4} style={{ margin: 0 }}>
                {title}
              </Typography.Title>
              {status ? (
                <Tag color={enumColor(statusDict ?? {}, status)}>
                  {enumText(statusDict ?? {}, status, status)}
                </Tag>
              ) : null}
            </Flex>
            <Flex align="center" gap={8} wrap>
              {headerActions}
              {shareUrl ? (
                <Button icon={<CopyOutlined />} onClick={handleCopy}>
                  复制直达链接
                </Button>
              ) : null}
            </Flex>
          </Flex>
        </Flex>

        {/* 4 格资金进度卡片 */}
        <Row gutter={[12, 12]}>
          {cards.map((card) => {
            const isNull = card.value === null || card.value === undefined;
            const numeric = isNull ? Number.NaN : Number(card.value);
            const hasValue = Number.isFinite(numeric);
            const pct = card.pct;
            const over = pct !== null && pct !== undefined && pct > 100;
            const titleNode = card.hint ? (
              <Tooltip title={card.hint}>
                <span style={{ cursor: 'help' }}>{card.label}</span>
              </Tooltip>
            ) : (
              card.label
            );
            return (
              <Col key={card.key} xs={24} sm={12} xl={6}>
                <Card
                  size="small"
                  variant="borderless"
                  style={{ height: '100%', borderRadius: 10 }}
                  styles={{
                    body: { padding: '12px 16px' },
                    root: card.accent?.bg
                      ? { background: card.accent.bg }
                      : undefined,
                  }}
                >
                  <Statistic
                    title={titleNode}
                    value={hasValue ? numeric : '-'}
                    prefix={hasValue ? '¥' : undefined}
                    precision={hasValue ? 2 : undefined}
                    styles={{
                      content: {
                        fontSize: 18,
                        fontWeight: 600,
                        color: over ? token.colorError : undefined,
                      },
                    }}
                  />
                  <div
                    style={{
                      minHeight: 22,
                      marginTop: 4,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                    }}
                  >
                    {pct !== null && pct !== undefined ? (
                      <Progress
                        percent={Math.min(Math.max(pct, 0), 100)}
                        format={() => `${pct.toFixed(2)}%`}
                        status={over ? 'exception' : 'normal'}
                        size={['100%', 6]}
                        strokeColor={
                          over ? token.colorError : card.accent?.color
                        }
                        railColor={
                          card.accent?.bg ? token.colorBgContainer : undefined
                        }
                        style={{ marginBottom: 0 }}
                      />
                    ) : null}
                    {card.caption ? (
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: 12 }}
                      >
                        {card.caption}
                      </Typography.Text>
                    ) : null}
                  </div>
                </Card>
              </Col>
            );
          })}
        </Row>

        <Tabs
          activeKey={activeKey}
          onChange={onActiveKeyChange}
          items={items}
        />
      </Flex>
    </Drawer>
  );
};

export default ContractDetailShell;
