import { CopyOutlined, EditOutlined } from '@ant-design/icons';
import type { TabsProps } from 'antd';
import {
  App,
  Button,
  Card,
  Col,
  Drawer,
  Flex,
  Row,
  Space,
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
  /** 数量后缀（空格分隔展示，不加括号）；null / undefined 不显示 */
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
  cards: ContractDetailCard[];
  /** 传入标签 key 时，4 张卡片渲染到该标签内容顶部（标签栏移至最上方）；不传则保持在标签栏上方 */
  cardsInTab?: string;
  tabs: ContractDetailTab[];
  activeKey: string;
  onActiveKeyChange: (key: string) => void;
  /** 标签栏右侧附加操作区（如合同附件的上传/打包下载按钮） */
  tabBarExtra?: ReactNode;
  /** 底部左侧主操作区（如删除按钮），编辑与复制链接按钮渲染在其右侧 */
  footerLeading?: ReactNode;
  /** 传入后在底部删除按钮右侧显示「编辑」按钮 */
  onEdit?: () => void;
  /** 传入后在底部删除按钮右侧显示「复制直达链接」按钮 */
  shareUrl?: string;
  /** 底部右侧辅助按钮（如关闭按钮） */
  footerTrailing?: ReactNode;
  zIndex?: number;
}

/**
 * 合同详情公共外壳：
 * - Drawer（size=min(1120px, 94vw)、destroyOnHidden）：标题栏为「抽屉标题：合同名称 + 状态」
 * - 4 格资金进度卡片 + 带数量 Tabs（cardsInTab 指定标签时卡片置于该标签内容顶部）
 * - Tabs 只渲染激活项：避免隐藏页签跟随 refreshToken 发请求
 * - 底部操作栏：左侧 删除 → 编辑 → 复制直达链接，右侧 关闭
 */
const ContractDetailShell: React.FC<ContractDetailShellProps> = ({
  open,
  onClose,
  drawerTitle,
  title,
  status,
  statusDict,
  cards,
  cardsInTab,
  tabs,
  activeKey,
  onActiveKeyChange,
  tabBarExtra,
  footerLeading,
  onEdit,
  footerTrailing,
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

  const cardsNode = (
    <Row gutter={[12, 12]}>
      {cards.map((card) => {
        const isNull = card.value === null || card.value === undefined;
        const numeric = isNull ? Number.NaN : Number(card.value);
        const hasValue = Number.isFinite(numeric);
        const pct = card.pct;
        const hasPct = pct !== null && pct !== undefined;
        const clampedPct = hasPct ? Math.min(Math.max(pct, 0), 100) : 0;
        const over = hasPct && pct > 100;
        const progressColor = over ? token.colorError : token.colorPrimary;
        const titleNode = (
          <Flex justify="space-between" align="center" gap={8}>
            <span style={{ minWidth: 0 }}>
              {card.hint ? (
                <Tooltip title={card.hint}>
                  <span style={{ cursor: 'help' }}>{card.label}</span>
                </Tooltip>
              ) : (
                card.label
              )}
            </span>
            {hasPct ? (
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  lineHeight: '20px',
                  color: progressColor,
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                }}
              >
                {pct.toFixed(2)}%
              </span>
            ) : null}
          </Flex>
        );
        return (
          <Col key={card.key} xs={24} sm={12} xl={6}>
            <Card
              size="small"
              variant="borderless"
              style={{ height: 100, borderRadius: 10 }}
              styles={{
                root: {
                  overflow: 'hidden',
                  ...(card.accent?.bg ? { background: card.accent.bg } : {}),
                },
                body: {
                  position: 'relative',
                  boxSizing: 'border-box',
                  height: '100%',
                  padding: '8px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                },
              }}
            >
              {/* 以整张卡片背景作为进度条：按比例从左向右填充浅色底 */}
              {hasPct ? (
                <div
                  aria-hidden
                  style={{
                    position: 'absolute',
                    insetBlock: 0,
                    insetInlineStart: 0,
                    width: `${clampedPct}%`,
                    background: progressColor,
                    opacity: 0.12,
                    transition: 'width 0.3s ease',
                    pointerEvents: 'none',
                  }}
                />
              ) : null}
              <Statistic
                title={titleNode}
                value={hasValue ? numeric : '-'}
                prefix={hasValue ? '¥' : undefined}
                precision={hasValue ? 2 : undefined}
                styles={{
                  root: { position: 'relative', flexShrink: 0 },
                  // 标题行 20px + 数值行 26px = 46px
                  header: { paddingBottom: 0, lineHeight: '20px' },
                  title: { fontSize: 14, lineHeight: '20px' },
                  content: {
                    fontSize: 18,
                    lineHeight: '26px',
                    fontWeight: 600,
                    textAlign: 'center',
                    color: over ? token.colorError : undefined,
                  },
                }}
              />
              {/* 说明行固定 18px 高贴卡片最底部（签约/结算日期、在途、差额），四张卡片基线一致 */}
              <div
                style={{
                  position: 'relative',
                  height: 18,
                  marginTop: 'auto',
                  flexShrink: 0,
                }}
              >
                {card.caption ? (
                  <Typography.Text
                    type="secondary"
                    title={card.caption}
                    style={{
                      display: 'block',
                      fontSize: 12,
                      lineHeight: '18px',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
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
  );

  const items: TabsProps['items'] = tabs.map((tab) => ({
    key: tab.key,
    icon: tab.icon,
    label: (
      <span>
        {tab.label}
        {tab.count === null || tab.count === undefined ? null : ` ${tab.count}`}
      </span>
    ),
    // 只渲染激活项：隐藏 Tab 不挂载，不会跟随 refreshToken 触发请求
    children:
      activeKey === tab.key ? (
        cardsInTab === tab.key ? (
          <Flex key={`${tab.key}-cards`} vertical gap={16}>
            {cardsNode}
            {tab.children}
          </Flex>
        ) : (
          tab.children
        )
      ) : null,
  }));

  return (
    <Drawer
      title={
        <Flex align="center" gap={8} style={{ minWidth: 0 }}>
          <Typography.Text
            strong
            style={{ fontSize: 16, whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            {drawerTitle}：
          </Typography.Text>
          <Typography.Text
            ellipsis={{ tooltip: title }}
            style={{ fontSize: 16, minWidth: 0 }}
          >
            {title}
          </Typography.Text>
          {status ? (
            <Tag
              color={enumColor(statusDict ?? {}, status)}
              style={{ marginInlineEnd: 0, flexShrink: 0 }}
            >
              {enumText(statusDict ?? {}, status, status)}
            </Tag>
          ) : null}
        </Flex>
      }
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
      footer={
        <Flex align="center" justify="space-between" gap={12}>
          <Space wrap>
            {footerLeading}
            {onEdit ? (
              <Button type="primary" icon={<EditOutlined />} onClick={onEdit}>
                编辑
              </Button>
            ) : null}
            {shareUrl ? (
              <Button icon={<CopyOutlined />} onClick={handleCopy}>
                复制直达链接
              </Button>
            ) : null}
          </Space>
          <Space>{footerTrailing}</Space>
        </Flex>
      }
    >
      <Flex vertical gap={16}>
        {/* 4 格资金进度卡片：未指定 cardsInTab 时显示在标签栏上方 */}
        {cardsInTab ? null : cardsNode}

        <Tabs
          activeKey={activeKey}
          onChange={onActiveKeyChange}
          items={items}
          tabBarExtraContent={tabBarExtra}
        />
      </Flex>
    </Drawer>
  );
};

export default ContractDetailShell;
