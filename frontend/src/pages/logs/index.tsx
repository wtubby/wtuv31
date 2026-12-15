import type { TableProps } from 'antd';
import {
  Button,
  DatePicker,
  Flex,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import type { Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { request } from '@/api/request';
import {
  enumText,
  LOG_ACTION,
  LOG_ACTION_OPTIONS,
  LOG_MODULE,
  LOG_MODULE_OPTIONS,
} from '@/constants/enums';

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

interface LogSearchValues {
  keyword?: string;
  module?: string;
  action?: string;
  dateRange?: [Dayjs | null, Dayjs | null] | null;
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

const LogPage: React.FC = () => {
  const [form] = Form.useForm<LogSearchValues>();
  const [params, setParams] = useState<LogQueryParams>({
    current: 1,
    pageSize: 10,
  });
  const [rows, setRows] = useState<LogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<LogRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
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
        if (cancelled) return;
        setRows([]);
        setTotal(0);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params]);

  const handleSearch = (values: LogSearchValues) => {
    const [start, end] = values.dateRange ?? [];
    setParams({
      current: 1,
      pageSize: params.pageSize,
      keyword: values.keyword?.trim() || undefined,
      module: values.module || undefined,
      action: values.action || undefined,
      start_date: start ? start.format('YYYY-MM-DD') : undefined,
      end_date: end ? end.format('YYYY-MM-DD') : undefined,
    });
  };

  const handleReset = () => {
    form.resetFields();
    setParams({ current: 1, pageSize: params.pageSize });
  };

  const columns: TableProps<LogRow>['columns'] = [
    {
      title: '时间',
      dataIndex: 'created_at',
      width: 175,
      render: (_, record) => record.created_at ?? '-',
    },
    {
      title: '模块',
      dataIndex: 'module',
      width: 110,
      render: (_, record) => enumText(LOG_MODULE, record.module, record.module),
    },
    {
      title: '操作',
      dataIndex: 'action',
      width: 100,
      render: (_, record) => enumText(LOG_ACTION, record.action, record.action),
    },
    {
      title: '记录',
      dataIndex: 'record_label',
      width: 200,
      ellipsis: true,
      render: (_, record) => record.record_label || `#${record.record_id}`,
    },
    {
      title: '记录ID',
      dataIndex: 'record_id',
      width: 90,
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
      width: 110,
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
    <Flex vertical gap="middle">
      <Typography.Title level={4} style={{ margin: 0 }}>
        日志设置
      </Typography.Title>
      <Form<LogSearchValues>
        form={form}
        layout="inline"
        onFinish={handleSearch}
        style={{ rowGap: 12 }}
      >
        <Form.Item name="keyword" label="关键字">
          <Input
            allowClear
            placeholder="记录标识 / 操作人 / 记录ID"
            style={{ width: 220 }}
          />
        </Form.Item>
        <Form.Item name="module" label="模块">
          <Select
            allowClear
            placeholder="全部"
            options={LOG_MODULE_OPTIONS}
            style={{ width: 140 }}
          />
        </Form.Item>
        <Form.Item name="action" label="操作">
          <Select
            allowClear
            placeholder="全部"
            options={LOG_ACTION_OPTIONS}
            style={{ width: 130 }}
          />
        </Form.Item>
        <Form.Item name="dateRange" label="时间范围">
          <DatePicker.RangePicker allowClear />
        </Form.Item>
        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit">
              查询
            </Button>
            <Button onClick={handleReset}>重置</Button>
          </Space>
        </Form.Item>
      </Form>
      <Table<LogRow>
        rowKey="id"
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 1400 }}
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
      <Modal
        title="变更内容"
        open={Boolean(detail)}
        onCancel={() => setDetail(null)}
        footer={null}
        width={640}
        destroyOnHidden
      >
        <pre
          style={{
            maxHeight: 480,
            overflow: 'auto',
            margin: 0,
            fontSize: 12,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
          }}
        >
          {detail ? formatChanges(detail.changes) : ''}
        </pre>
      </Modal>
    </Flex>
  );
};

export default LogPage;
