import type { TableProps } from 'antd';
import { Button, Card, Modal, Table, Typography } from 'antd';
import type { FC } from 'react';
import { useMemo, useState } from 'react';
import { enumText, LOG_ACTION } from '@/constants/enums';

export interface OperationLogRow {
  id: number;
  action: string;
  operator_name?: string | null;
  changes?: unknown;
  created_at?: string | null;
  [key: string]: unknown;
}

interface LogChangeRow {
  key: string;
  field: string;
  before: string;
  after: string;
}

interface ParsedLogChanges {
  isDiff: boolean;
  rows: LogChangeRow[];
}

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** 解析 op_logs.changes：更新是 {字段:{before,after}}，新建/删除是字段快照 */
function parseLogChanges(
  changes: unknown,
  fieldLabels: Record<string, string>,
): ParsedLogChanges | null {
  let data: unknown = changes;
  if (typeof changes === 'string') {
    try {
      data = JSON.parse(changes);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const entries = Object.entries(data as Record<string, unknown>);
  if (entries.length === 0) return null;
  const isDiff = entries.some(
    ([, value]) =>
      Boolean(value) &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      (Object.hasOwn(value as object, 'before') ||
        Object.hasOwn(value as object, 'after')),
  );
  const rows: LogChangeRow[] = entries.map(([key, value]) => {
    const field = fieldLabels[key] ?? key;
    if (isDiff && value && typeof value === 'object' && !Array.isArray(value)) {
      const diff = value as { before?: unknown; after?: unknown };
      return {
        key,
        field,
        before: stringifyValue(diff.before),
        after: stringifyValue(diff.after),
      };
    }
    return {
      key,
      field,
      before: '-',
      after: stringifyValue(value),
    };
  });
  return { isDiff, rows };
}

function formatChanges(changes: unknown): string {
  if (changes === null || changes === undefined || changes === '') {
    return '-';
  }
  if (typeof changes === 'string') {
    try {
      return JSON.stringify(JSON.parse(changes), null, 2);
    } catch {
      return changes;
    }
  }
  return JSON.stringify(changes, null, 2);
}

/** 操作日志变更内容：更新按字段对比展示，新建/删除按快照展示 */
const LogChangeDetail: FC<{
  changes: unknown;
  fieldLabels: Record<string, string>;
}> = ({ changes, fieldLabels }) => {
  const parsed = useMemo(
    () => parseLogChanges(changes, fieldLabels),
    [changes, fieldLabels],
  );
  if (!parsed) {
    return (
      <Typography.Paragraph copyable={{ text: formatChanges(changes) }}>
        {formatChanges(changes)}
      </Typography.Paragraph>
    );
  }
  const columns: TableProps<LogChangeRow>['columns'] = parsed.isDiff
    ? [
        { title: '字段', dataIndex: 'field', width: 140 },
        { title: '变更前', dataIndex: 'before' },
        { title: '变更后', dataIndex: 'after' },
      ]
    : [
        { title: '字段', dataIndex: 'field', width: 160 },
        { title: '内容', dataIndex: 'after' },
      ];
  return (
    <Table<LogChangeRow>
      rowKey="key"
      size="small"
      pagination={false}
      dataSource={parsed.rows}
      columns={columns}
      scroll={{ y: 420 }}
    />
  );
};

export interface OperationLogPanelProps {
  logs: OperationLogRow[];
  loading?: boolean;
  /** 字段英文名 → 中文名，用于变更内容展示 */
  fieldLabels?: Record<string, string>;
}

/** 操作记录面板：日志表格 + 变更内容弹窗 */
const OperationLogPanel: FC<OperationLogPanelProps> = ({
  logs,
  loading = false,
  fieldLabels = {},
}) => {
  const [detail, setDetail] = useState<OperationLogRow | null>(null);
  const columns: TableProps<OperationLogRow>['columns'] = [
    {
      title: '时间',
      dataIndex: 'created_at',
      width: 170,
      render: (_, record) => record.created_at ?? '-',
    },
    {
      title: '操作',
      dataIndex: 'action',
      width: 80,
      render: (_, record) =>
        enumText(LOG_ACTION, record.action, record.action ?? '-'),
    },
    {
      title: '操作人',
      dataIndex: 'operator_name',
      width: 110,
      render: (_, record) => record.operator_name || '-',
    },
    {
      title: '变更内容',
      dataIndex: 'changes',
      width: 90,
      render: (_, record) =>
        record.changes ? (
          <Button type="link" size="small" onClick={() => setDetail(record)}>
            查看
          </Button>
        ) : (
          '-'
        ),
    },
  ];
  return (
    <>
      <Card>
        <Table<OperationLogRow>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={logs}
          columns={columns}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      </Card>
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
          <LogChangeDetail changes={detail.changes} fieldLabels={fieldLabels} />
        ) : null}
      </Modal>
    </>
  );
};

export default OperationLogPanel;
