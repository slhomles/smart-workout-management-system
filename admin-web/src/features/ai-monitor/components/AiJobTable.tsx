/** Bảng danh sách job video giám sát AI dùng DataTable chung với phân trang cursor. */
import { Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { type ReactNode, useMemo } from 'react';
import { DataTable, StatusTag } from '@/components/common';
import type { Pagination } from '@/types/api';
import type { AdminVideoJob, JobStatus } from '../types';
import {
  ERROR_PREVIEW_MAX,
  formatAttempts,
  formatJobTime,
  ID_PREVIEW_MAX,
  truncateText,
} from '../utils';

export type AiJobTableProps = {
  data?: AdminVideoJob[];
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
  hasPrev: boolean;
  pagination?: Pagination;
  onPrev: () => void;
  onNext: () => void;
  renderActions?: (job: AdminVideoJob) => ReactNode;
};

const EMPTY_JOBS_TEXT = 'Chưa có job video nào';
const EMPTY_ERROR_TEXT = '—';
const TABULAR_NUMS_STYLE = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;

function TruncatedIdCell({ value }: { value: string }) {
  return (
    <Tooltip title={value} trigger={['hover', 'focus']}>
      <span tabIndex={0}>{truncateText(value, ID_PREVIEW_MAX)}</span>
    </Tooltip>
  );
}

function ErrorMessageCell({ message }: { message: string | null }) {
  if (!message) {
    return <Typography.Text type="secondary">{EMPTY_ERROR_TEXT}</Typography.Text>;
  }
  return (
    <Tooltip title={message} trigger={['hover', 'focus']}>
      <span tabIndex={0}>{truncateText(message, ERROR_PREVIEW_MAX)}</span>
    </Tooltip>
  );
}

function TimeCell({ iso }: { iso: string | null }) {
  return <Typography.Text style={TABULAR_NUMS_STYLE}>{formatJobTime(iso)}</Typography.Text>;
}

function buildAiJobColumns(
  renderActions?: (job: AdminVideoJob) => ReactNode,
): ColumnsType<AdminVideoJob> {
  return [
    {
      title: 'Mã job',
      dataIndex: 'id',
      key: 'id',
      render: (id: string) => <TruncatedIdCell value={id} />,
    },
    {
      title: 'Người dùng',
      dataIndex: 'user_id',
      key: 'user_id',
      render: (userId: string) => <TruncatedIdCell value={userId} />,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (status: JobStatus) => <StatusTag status={status} />,
    },
    {
      title: 'Số lần thử',
      key: 'attempts',
      align: 'right',
      render: (_value: unknown, record: AdminVideoJob) => (
        <Typography.Text style={TABULAR_NUMS_STYLE}>
          {formatAttempts(record.attempt_count, record.max_attempts)}
        </Typography.Text>
      ),
    },
    {
      title: 'Lỗi',
      dataIndex: 'error_message',
      key: 'error_message',
      render: (message: string | null) => <ErrorMessageCell message={message} />,
    },
    {
      title: 'Tạo lúc',
      dataIndex: 'created_at',
      key: 'created_at',
      align: 'right',
      render: (createdAt: string) => <TimeCell iso={createdAt} />,
    },
    {
      title: 'Kết thúc',
      dataIndex: 'finished_at',
      key: 'finished_at',
      align: 'right',
      render: (finishedAt: string | null) => <TimeCell iso={finishedAt} />,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      render: (_value: unknown, record: AdminVideoJob) =>
        renderActions ? renderActions(record) : null,
    },
  ];
}

export function AiJobTable({
  data,
  loading,
  error,
  onRetry,
  hasPrev,
  pagination,
  onPrev,
  onNext,
  renderActions,
}: AiJobTableProps) {
  const columns = useMemo(() => buildAiJobColumns(renderActions), [renderActions]);

  return (
    <DataTable
      rowKey="id"
      columns={columns}
      data={data}
      loading={loading}
      error={error}
      onRetry={onRetry}
      emptyText={EMPTY_JOBS_TEXT}
      hasPrev={hasPrev}
      pagination={pagination}
      onPrev={onPrev}
      onNext={onNext}
      scrollX="max-content"
    />
  );
}
