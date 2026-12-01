/** Bảng nhật ký thao tác quản trị dùng DataTable chung với phân trang cursor. */
import { Button, Flex, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMemo } from 'react';
import { DataTable } from '@/components/common';
import type { Pagination } from '@/types/api';
import { getActionLabel, getResourceTypeLabel } from '../labels';
import type { AuditActor, AuditLog } from '../types';
import { formatAuditTime } from '../utils';

export type AuditLogTableProps = {
  data?: AuditLog[];
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
  hasPrev: boolean;
  pagination?: Pagination;
  onPrev: () => void;
  onNext: () => void;
  onViewDetail: (log: AuditLog) => void;
};

const EMPTY_AUDIT_TEXT = 'Chưa có nhật ký nào';

export function ActorCell({ actor }: { actor: AuditActor | null }) {
  if (actor === null) {
    return <Typography.Text type="secondary">Hệ thống</Typography.Text>;
  }
  if (!actor.display_name) {
    return (
      <Typography.Text ellipsis={{ tooltip: actor.email }}>{actor.email}</Typography.Text>
    );
  }
  return (
    <Flex vertical>
      <Typography.Text>{actor.display_name}</Typography.Text>
      <Typography.Text type="secondary" ellipsis={{ tooltip: actor.email }}>
        {actor.email}
      </Typography.Text>
    </Flex>
  );
}

function ResourceCell({ record }: { record: AuditLog }) {
  const typeLabel = getResourceTypeLabel(record.resource_type);
  if (!record.resource_id) {
    return <Typography.Text>{typeLabel}</Typography.Text>;
  }
  return (
    <Flex vertical>
      <Typography.Text>{typeLabel}</Typography.Text>
      <Typography.Text type="secondary" ellipsis={{ tooltip: record.resource_id }}>
        {record.resource_id}
      </Typography.Text>
    </Flex>
  );
}

function buildAuditLogColumns(onViewDetail: (log: AuditLog) => void): ColumnsType<AuditLog> {
  return [
    {
      title: 'Thời gian',
      dataIndex: 'created_at',
      key: 'created_at',
      align: 'right',
      render: (value: string) => (
        <Typography.Text style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
          {formatAuditTime(value)}
        </Typography.Text>
      ),
    },
    {
      title: 'Người làm',
      dataIndex: 'actor',
      key: 'actor',
      render: (actor: AuditActor | null) => <ActorCell actor={actor} />,
    },
    {
      title: 'Hành động',
      dataIndex: 'action',
      key: 'action',
      render: (action: string) => <Typography.Text>{getActionLabel(action)}</Typography.Text>,
    },
    {
      title: 'Tài nguyên',
      key: 'resource',
      render: (_value: unknown, record: AuditLog) => <ResourceCell record={record} />,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      render: (_value: unknown, record: AuditLog) => (
        <Button type="link" onClick={() => onViewDetail(record)}>
          Xem chi tiết
        </Button>
      ),
    },
  ];
}

export function AuditLogTable({
  data,
  loading,
  error,
  onRetry,
  hasPrev,
  pagination,
  onPrev,
  onNext,
  onViewDetail,
}: AuditLogTableProps) {
  const columns = useMemo(() => buildAuditLogColumns(onViewDetail), [onViewDetail]);

  return (
    <DataTable
      rowKey="id"
      columns={columns}
      data={data}
      loading={loading}
      error={error}
      onRetry={onRetry}
      emptyText={EMPTY_AUDIT_TEXT}
      hasPrev={hasPrev}
      pagination={pagination}
      onPrev={onPrev}
      onNext={onNext}
      scrollX="max-content"
    />
  );
}
