import type { DescriptionsProps } from 'antd';
import { Card, Descriptions, Flex } from 'antd';
import type { ReactNode } from 'react';

export interface ContractTabSummaryProps {
  items: DescriptionsProps['items'];
  /** 右侧附加内容（如新增按钮、记录数量） */
  extra?: ReactNode;
}

/** 合同详情业务 Tab 顶部汇总行：收款/付款、销项/进项开票、分包合同共用同一版式 */
const ContractTabSummary: React.FC<ContractTabSummaryProps> = ({
  items,
  extra,
}) => (
  <Card variant="borderless" styles={{ body: { padding: '12px 16px' } }}>
    <Flex justify="space-between" align="center" gap={12} wrap>
      <Descriptions
        size="small"
        colon={false}
        column={{ xs: 1, sm: 2, lg: 4 }}
        items={items}
      />
      {extra}
    </Flex>
  </Card>
);

export default ContractTabSummary;
