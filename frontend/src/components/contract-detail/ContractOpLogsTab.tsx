import { HistoryOutlined } from '@ant-design/icons';
import type { TimelineProps } from 'antd';
import {
  Button,
  Card,
  Empty,
  Flex,
  Modal,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';
import {
  LogChangeDetail,
  type OperationLogRow,
} from '@/components/OperationLogPanel';
import { enumColor, enumText, LOG_ACTION } from '@/constants/enums';

export interface ContractOpLogsTabProps {
  moduleKey: 'main' | 'sub';
  recordId: number;
  refreshToken?: number;
}

function actionColor(action: string): string {
  if (action === 'create') return 'green';
  if (action === 'update') return 'blue';
  if (action === 'delete') return 'red';
  return 'gray';
}

/** 合同操作日志 Tab：Timeline 倒序展示 + 复用 LogChangeDetail 字段级对比弹窗 */
const ContractOpLogsTab: React.FC<ContractOpLogsTabProps> = ({
  moduleKey,
  recordId,
  refreshToken,
}) => {
  const [rows, setRows] = useState<OperationLogRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<OperationLogRow | null>(null);

  const load = useCallback(async () => {
    if (!recordId) {
      setRows([]);
      return;
    }
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: OperationLogRow[] }>(
        `/api/${moduleKey}/${recordId}/logs`,
        { method: 'GET' },
      );
      setRows(res.data ?? []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [moduleKey, recordId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const items: TimelineProps['items'] = rows.map((row) => ({
    key: row.id,
    color: actionColor(String(row.action)),
    children: (
      <Flex vertical gap={4}>
        <Flex align="center" gap={8} wrap>
          <Typography.Text type="secondary">
            {row.created_at ?? '-'}
          </Typography.Text>
          <Tag color={enumColor(LOG_ACTION, row.action)}>
            {enumText(LOG_ACTION, row.action, String(row.action ?? '-'))}
          </Tag>
          <Typography.Text>{row.operator_name || '-'}</Typography.Text>
          {row.changes ? (
            <Button type="link" size="small" onClick={() => setDetail(row)}>
              变更明细
            </Button>
          ) : null}
        </Flex>
      </Flex>
    ),
  }));

  return (
    <Card variant="borderless" styles={{ body: { padding: 16 } }}>
      <Flex vertical gap={12}>
        <Typography.Text type="secondary">
          <HistoryOutlined /> 共 {rows.length} 条操作记录（倒序）
        </Typography.Text>
        {loading ? (
          <Timeline items={[]} />
        ) : rows.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="暂无操作日志"
          />
        ) : (
          <Timeline items={items} />
        )}
      </Flex>
      <Modal
        title="变更内容"
        open={Boolean(detail)}
        onCancel={() => setDetail(null)}
        footer={null}
        width={640}
        destroyOnHidden
        mask={{ closable: false }}
      >
        {detail ? (
          <LogChangeDetail
            changes={detail.changes}
            fieldLabels={{}}
            moduleKey={moduleKey}
          />
        ) : null}
      </Modal>
    </Card>
  );
};

export default ContractOpLogsTab;
