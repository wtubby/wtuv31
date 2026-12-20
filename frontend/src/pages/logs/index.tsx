import { SearchOutlined } from '@ant-design/icons';
import type { TableProps } from 'antd';
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Flex,
  Input,
  Select,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { Dayjs } from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { request } from '@/api/request';
import {
  enumText,
  LOG_ACTION,
  LOG_ACTION_OPTIONS,
  LOG_MODULE,
  LOG_MODULE_OPTIONS,
} from '@/constants/enums';
import {
  formatPermissionText,
  logFieldLabel,
  logFieldValueText,
  logModuleLabel,
} from '@/constants/logFields';

interface LogRow {
  id: number;
  org_id?: number | null;
  module: string;
  record_id: number;
  record_label?: string | null;
  action: string;
  operator_id?: number | null;
  operator_name?: string | null;
  changes?: unknown;
  created_at: string;
  [key: string]: any;
}

interface LogQueryParams {
  current: number;
  pageSize: number;
  keyword?: string;
  module?: string;
  action?: string;
  start_date?: string;
  end_date?: string;
}

const ACTION_TAG_COLOR: Record<string, string> = {
  create: 'success',
  update: 'processing',
  delete: 'error',
  login: 'blue',
  logout: 'default',
  export: 'cyan',
  import: 'purple',
  batch_update: 'processing',
  batch_delete: 'error',
};

interface ChangeEntry {
  label: string;
  text: string;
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

/** 解析变更内容：{字段:{from,to}} 解析为字段差异，其余作为扁平快照 */
function parseChanges(
  changes: unknown,
  moduleKey?: string,
): {
  entries: ChangeEntry[];
  raw: string;
} {
  const raw = formatChanges(changes);
  if (changes === null || changes === undefined || changes === '') {
    return { entries: [], raw };
  }
  let value: unknown = changes;
  if (typeof changes === 'string') {
    try {
      value = JSON.parse(changes);
    } catch {
      return { entries: [], raw };
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { entries: [], raw };
  }
  const module = moduleKey ?? '';
  const entries: ChangeEntry[] = [];
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (key === 'id') continue;
    const label = logFieldLabel(module, key);
    if (isNestedPermissionEntry(key, val)) {
      for (const [modKey, item] of Object.entries(
        val as Record<string, unknown>,
      )) {
        if (!isDiffEntry(item)) continue;
        entries.push({
          label: `${label}·${logModuleLabel(modKey)}`,
          text: `${formatPermissionText(item.from)} → ${formatPermissionText(item.to)}`,
        });
      }
      continue;
    }
    if (isDiffEntry(val)) {
      entries.push({
        label,
        text: `${logFieldValueText(module, key, val.from)} → ${logFieldValueText(module, key, val.to)}`,
      });
      continue;
    }
    entries.push({ label, text: logFieldValueText(module, key, val) });
  }
  return { entries, raw };
}

const LogPage: React.FC = () => {
  const [params, setParams] = useState<LogQueryParams>({
    current: 1,
    pageSize: 10,
  });
  const [keyword, setKeyword] = useState('');
  const [dateRange, setDateRange] = useState<
    [Dayjs | null, Dayjs | null] | null
  >(null);
  const [rows, setRows] = useState<LogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [detail, setDetail] = useState<LogRow | null>(null);
  const keywordTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    request<{ success: boolean; data: LogRow[]; total: number }>('/api/logs', {
      method: 'GET',
      params,
    })
      .then((res) => {
        if (cancelled) return;
        setRows(res.data ?? []);
        setTotal(res.total ?? 0);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params]);

  useEffect(
    () => () => {
      if (keywordTimer.current) clearTimeout(keywordTimer.current);
    },
    [],
  );

  const setFilter = (patch: Partial<LogQueryParams>) => {
    setParams((prev) => ({ ...prev, current: 1, ...patch }));
  };

  const handleKeywordChange = (value: string) => {
    setKeyword(value);
    if (keywordTimer.current) clearTimeout(keywordTimer.current);
    keywordTimer.current = setTimeout(() => {
      setFilter({ keyword: value.trim() || undefined });
    }, 300);
  };

  const handleDateRangeChange = (
    dates: [Dayjs | null, Dayjs | null] | null,
  ) => {
    setDateRange(dates);
    const [start, end] = dates ?? [];
    setFilter({
      start_date: start ? start.format('YYYY-MM-DD') : undefined,
      end_date: end ? end.format('YYYY-MM-DD') : undefined,
    });
  };

  const columns: TableProps<LogRow>['columns'] = [
    {
      title: '对象',
      dataIndex: 'record_label',
      width: 220,
      render: (_, record) => {
        const target = record.record_label
          ? `${record.record_label} (#${record.record_id})`
          : `#${record.record_id}`;
        return (
          <Flex vertical gap={2}>
            <span>{enumText(LOG_MODULE, record.module, record.module)}</span>
            <Typography.Text
              type="secondary"
              ellipsis={{ tooltip: target }}
              style={{ fontSize: 12 }}
            >
              {target}
            </Typography.Text>
          </Flex>
        );
      },
    },
    {
      title: '操作类型',
      dataIndex: 'action',
      width: 100,
      render: (_, record) => (
        <Tag color={ACTION_TAG_COLOR[record.action] ?? 'default'}>
          {enumText(LOG_ACTION, record.action, record.action)}
        </Tag>
      ),
    },
    {
      title: '变更内容',
      dataIndex: 'changes',
      render: (_, record) => {
        if (!record.changes) {
          return '-';
        }
        const { entries, raw } = parseChanges(record.changes, record.module);
        if (entries.length === 0) {
          return (
            <Flex align="center" gap={8}>
              <Typography.Text
                type="secondary"
                ellipsis={{ tooltip: raw }}
                style={{ maxWidth: 420 }}
              >
                {raw.replace(/\s+/g, ' ')}
              </Typography.Text>
              <Typography.Link onClick={() => setDetail(record)}>
                查看
              </Typography.Link>
            </Flex>
          );
        }
        return (
          <Flex vertical gap={2}>
            {entries.slice(0, 3).map((item) => (
              <Typography.Text
                key={item.label}
                ellipsis={{ tooltip: `${item.label}：${item.text}` }}
                style={{ maxWidth: 480 }}
              >
                <Typography.Text strong>{item.label}</Typography.Text>：
                {item.text}
              </Typography.Text>
            ))}
            <Flex align="center" gap={8}>
              {entries.length > 3 ? (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  共 {entries.length} 项变更
                </Typography.Text>
              ) : null}
              <Typography.Link onClick={() => setDetail(record)}>
                查看
              </Typography.Link>
            </Flex>
          </Flex>
        );
      },
    },
    {
      title: '操作人',
      dataIndex: 'operator_name',
      width: 110,
      render: (_, record) => record.operator_name || '-',
    },
    {
      title: '操作时间',
      dataIndex: 'created_at',
      width: 170,
      render: (_, record) => record.created_at ?? '-',
    },
  ];

  return (
    <Flex vertical gap="middle">
      <Typography.Title level={4} style={{ margin: 0 }}>
        日志设置
      </Typography.Title>
      <Flex gap={12} wrap="wrap" align="center">
        <Select
          allowClear
          placeholder="全部模块"
          value={params.module}
          onChange={(value) => setFilter({ module: value })}
          options={LOG_MODULE_OPTIONS}
          style={{ width: 140 }}
        />
        <Select
          allowClear
          placeholder="全部操作"
          value={params.action}
          onChange={(value) => setFilter({ action: value })}
          options={LOG_ACTION_OPTIONS}
          style={{ width: 120 }}
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="记录标识 / 操作人 / 记录ID"
          value={keyword}
          onChange={(event) => handleKeywordChange(event.target.value)}
          style={{ width: 240 }}
        />
        <DatePicker.RangePicker
          allowClear
          value={dateRange}
          onChange={(dates) =>
            handleDateRangeChange(
              (dates as [Dayjs | null, Dayjs | null] | null) ?? null,
            )
          }
          placeholder={['开始日期', '结束日期']}
          style={{ width: 240 }}
        />
      </Flex>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title={
            rows.length > 0
              ? '日志列表加载失败，当前展示上次成功加载的数据'
              : '日志列表加载失败，请重试'
          }
          action={
            <Button
              size="small"
              loading={loading}
              onClick={() => setParams((prev) => ({ ...prev }))}
            >
              重试
            </Button>
          }
        />
      ) : null}
      <Table<LogRow>
        rowKey="id"
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 1200 }}
        pagination={{
          current: params.current,
          pageSize: params.pageSize,
          total,
          showSizeChanger: true,
          showTotal: (count) => `共 ${count} 条`,
          onChange: (current, pageSize) =>
            setParams((prev) => ({ ...prev, current, pageSize })),
        }}
      />
      <Drawer
        title="变更内容"
        open={Boolean(detail)}
        size={640}
        onClose={() => setDetail(null)}
        destroyOnHidden
      >
        <pre
          style={{
            margin: 0,
            fontSize: 12,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
          }}
        >
          {detail ? formatChanges(detail.changes) : ''}
        </pre>
      </Drawer>
    </Flex>
  );
};

export default LogPage;
