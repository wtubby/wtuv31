import type { TableProps } from 'antd';
import { Button, Card, Modal, Table, Typography } from 'antd';
import type { FC } from 'react';
import { useMemo, useState } from 'react';
import { enumText, LOG_ACTION } from '@/constants/enums';
import {
  formatPermissionText,
  logFieldLabel,
  logFieldValueText,
  logModuleLabel,
} from '@/constants/logFields';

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

function isDiffEntry(
  value: unknown,
): value is { from?: unknown; to?: unknown } {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.hasOwn(value as object, 'from') ||
      Object.hasOwn(value as object, 'to'))
  );
}

function isNestedPermissionEntry(key: string, value: unknown): boolean {
  if (
    key !== 'permissions' ||
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return false;
  }
  return Object.values(value as Record<string, unknown>).some((item) =>
    isDiffEntry(item),
  );
}

/** 解析 op_logs.changes：更新是 {字段:{from,to}}，新建/删除是扁平字段快照 */
function parseLogChanges(
  changes: unknown,
  fieldLabels: Record<string, string>,
  moduleKey?: string,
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
  const module = moduleKey ?? '';
  const isDiff = entries.some(
    ([key, value]) => isDiffEntry(value) || isNestedPermissionEntry(key, value),
  );
  const rows: LogChangeRow[] = [];
  for (const [key, value] of entries) {
    const field = fieldLabels[key] ?? logFieldLabel(module, key);
    if (isNestedPermissionEntry(key, value)) {
      for (const [modKey, item] of Object.entries(
        value as Record<string, unknown>,
      )) {
        if (!isDiffEntry(item)) continue;
        rows.push({
          key: `${key}.${modKey}`,
          field: `${field}·${logModuleLabel(modKey)}`,
          before: formatPermissionText(item.from),
          after: formatPermissionText(item.to),
        });
      }
      continue;
    }
    if (isDiffEntry(value)) {
      rows.push({
        key,
        field,
        before: logFieldValueText(module, key, value.from),
        after: logFieldValueText(module, key, value.to),
      });
      continue;
    }
    rows.push({
      key,
      field,
      before: '-',
      after: logFieldValueText(module, key, value),
    });
  }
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
export const LogChangeDetail: FC<{
  changes: unknown;
  fieldLabels: Record<string, string>;
  moduleKey?: string;
}> = ({ changes, fieldLabels, moduleKey }) => {
  const parsed = useMemo(
    () => parseLogChanges(changes, fieldLabels, moduleKey),
    [changes, fieldLabels, moduleKey],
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
  /** 模块标识：用于复用 logFields 字典做字段与枚举翻译 */
  moduleKey?: string;
}

/** 操作记录面板：日志表格 + 变更内容弹窗 */
const OperationLogPanel: FC<OperationLogPanelProps> = ({
  logs,
  loading = false,
  fieldLabels = {},
  moduleKey,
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
          <LogChangeDetail
            changes={detail.changes}
            fieldLabels={fieldLabels}
            moduleKey={moduleKey}
          />
        ) : null}
      </Modal>
    </>
  );
};

export default OperationLogPanel;
