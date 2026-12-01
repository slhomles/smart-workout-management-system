/** Trang Nhật ký thao tác quản trị: đọc bộ lọc từ URL, phân trang cursor và xử lý lỗi API. */
import { Alert } from 'antd';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { PageHeader, useCursorPagination } from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import { AuditLogTable } from '../components/AuditLogTable';
import { useAuditLogs } from '../hooks';
import type { AuditLogFilters } from '../types';
import { parseAuditFilters } from '../utils';

function buildFilterKey(filters: AuditLogFilters): string {
  return [
    filters.actor_user_id ?? '',
    filters.action ?? '',
    filters.resource_type ?? '',
    filters.from ?? '',
    filters.to ?? '',
  ].join('|');
}

function useFilterSyncedPagination(filterKey: string) {
  const pagination = useCursorPagination();
  const [trackedKey, setTrackedKey] = useState(filterKey);

  // Khi bộ lọc trên URL đổi, đặt lại cursor ngay trong lần render hiện tại để tránh gửi cursor cũ.
  if (trackedKey !== filterKey) {
    setTrackedKey(filterKey);
    pagination.reset();
  }

  const isSynced = trackedKey === filterKey;
  return {
    cursor: isSynced ? pagination.cursor : null,
    hasPrev: isSynced ? pagination.hasPrev : false,
    goNext: pagination.goNext,
    goPrev: pagination.goPrev,
    reset: pagination.reset,
  };
}

export function AuditLogPage() {
  const [searchParams] = useSearchParams();
  const { filters, isDateRangeValid } = parseAuditFilters(searchParams);
  const { cursor, hasPrev, goNext, goPrev } = useFilterSyncedPagination(buildFilterKey(filters));

  const { data, error, isError, isPending, isFetching, refetch } = useAuditLogs(filters, cursor, {
    enabled: isDateRangeValid,
  });

  if (isDateRangeValid && isError && getErrorCode(error) === 'permission_denied') {
    return <ForbiddenPage />;
  }

  const handleRetry = () => {
    void refetch();
  };

  const handleNext = () => {
    goNext(data?.pagination.next_cursor ?? null);
  };

  return (
    <div>
      <PageHeader title="Nhật ký thao tác quản trị" />
      {!isDateRangeValid ? (
        <Alert
          type="error"
          showIcon
          role="alert"
          title="Khoảng ngày không hợp lệ"
          description="Vui lòng kiểm tra định dạng ngày (YYYY-MM-DD) và đảm bảo ngày bắt đầu không lớn hơn ngày kết thúc."
        />
      ) : (
        <AuditLogTable
          data={data?.data}
          loading={isPending || isFetching}
          error={isError && !isFetching ? error : undefined}
          onRetry={handleRetry}
          hasPrev={hasPrev}
          pagination={data?.pagination}
          onPrev={goPrev}
          onNext={handleNext}
        />
      )}
    </div>
  );
}
