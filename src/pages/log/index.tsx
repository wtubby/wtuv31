import type { ProColumns } from '@ant-design/pro-components';
import { PageContainer, ProTable } from '@ant-design/pro-components';
import { request } from '@umijs/max';
import { Button, Modal } from 'antd';
import { useState } from 'react';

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

const MODULE_VALUE_ENUM: Record<string, { text: string }> = {
  main: { text: '总包合同' },
  sub: { text: '分包合同' },
  receive: { text: '收款管理' },
  pay: { text: '付款管理' },
  in: { text: '进项发票' },
  out: { text: '销项发票' },
  bond: { text: '担保管理' },
  company: { text: '单位管理' },
  org: { text: '组织管理' },
  user: { text: '用户管理' },
  system: { text: '系统管理' },
  file: { text: '文件管理' },
  log: { text: '日志设置' },
};

const ACTION_VALUE_ENUM: Record<string, { text: string }> = {
  create: { text: '新增' },
  update: { text: '修改' },
  delete: { text: '删除' },
  login: { text: '登录' },
  logout: { text: '退出' },
  export: { text: '导出' },
  import: { text: '导入' },
  batch_update: { text: '批量修改' },
  batch_delete: { text: '批量删除' },
};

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
  const [detail, setDetail] = useState<LogRow | null>(null);

  const columns: ProColumns<LogRow>[] = [
    {
      title: '关键字',
      dataIndex: 'keyword',
      hideInTable: true,
      fieldProps: { placeholder: '记录标识 / 操作人 / 记录ID' },
    },
    {
      title: '时间',
      dataIndex: 'created_at',
      width: 175,
      search: false,
      render: (_, record) => record.created_at ?? '-',
    },
    {
      title: '模块',
      dataIndex: 'module',
      width: 110,
      valueEnum: MODULE_VALUE_ENUM,
    },
    {
      title: '操作',
      dataIndex: 'action',
      width: 100,
      valueEnum: ACTION_VALUE_ENUM,
    },
    {
      title: '记录',
      dataIndex: 'record_label',
      width: 200,
      search: false,
      ellipsis: true,
      render: (_, record) => record.record_label || `#${record.record_id}`,
    },
    {
      title: '记录ID',
      dataIndex: 'record_id',
      width: 90,
      search: false,
    },
    {
      title: '操作人',
      dataIndex: 'operator_name',
      width: 110,
      search: false,
      render: (_, record) => record.operator_name || '-',
    },
    {
      title: '变更内容',
      dataIndex: 'changes',
      width: 110,
      search: false,
      render: (_, record) =>
        record.changes ? (
          <Button type="link" size="small" onClick={() => setDetail(record)}>
            查看
          </Button>
        ) : (
          '-'
        ),
    },
    {
      title: '开始日期',
      dataIndex: 'start_date',
      hideInTable: true,
      valueType: 'date',
      fieldProps: { placeholder: '开始日期' },
    },
    {
      title: '结束日期',
      dataIndex: 'end_date',
      hideInTable: true,
      valueType: 'date',
      fieldProps: { placeholder: '结束日期' },
    },
  ];

  return (
    <PageContainer>
      <ProTable<LogRow>
        headerTitle="日志设置"
        rowKey="id"
        scroll={{ x: 1400 }}
        search={{ labelWidth: 'auto' }}
        columns={columns}
        request={async (params) => {
          const res = await request<{
            success: boolean;
            data: LogRow[];
            total: number;
          }>('/api/logs', { method: 'GET', params });
          return {
            data: res.data,
            total: res.total,
            success: res.success,
          };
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
    </PageContainer>
  );
};

export default LogPage;
