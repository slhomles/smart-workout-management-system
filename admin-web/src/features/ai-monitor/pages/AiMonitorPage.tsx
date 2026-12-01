/** Trang Giám sát AI: hiển thị hàng đợi job phân tích video với phân trang cursor. */
import { Alert, message } from 'antd';
import { type ReactNode, useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PageHeader, useCursorPagination } from '@/components/common';
import { useMe } from '@/features/auth/hooks';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { hasPermission } from '@/features/auth/permissions';
import { getErrorCode } from '@/services/api/errors';
import type { Page } from '@/types/api';
import { AiJobFilters as AiJobFiltersBar } from '../components/AiJobFilters';
import { AiJobTable } from '../components/AiJobTable';
import { AutoRefreshToggle } from '../components/AutoRefreshToggle';
import { RetryJobButton, type RetryNotificationKind } from '../components/RetryJobButton';
import { useAdminVideoJobs } from '../hooks';
import type { AdminVideoJob, AiJobFilters } from '../types';
import {
  buildFilterSearchParams,
  clearFilterSearchParams,
  parseAiJobFilters,
} from '../utils';

function buildFilterKey(filters: AiJobFilters): string {
  return [filters.status ?? '', filters.from ?? '', filters.to ?? ''].join('|');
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

function InvalidDateRangeAlert() {
  return (
    <Alert
      type="error"
      showIcon
      role="alert"
      title="Khoảng ngày không hợp lệ"
      description="Vui lòng kiểm tra định dạng ngày (YYYY-MM-DD) và đảm bảo ngày bắt đầu không lớn hơn ngày kết thúc."
    />
  );
}

type AiMonitorBodyProps = {
  isDateRangeValid: boolean;
  page?: Page<AdminVideoJob>;
  isLoading: boolean;
  error?: unknown;
  hasPrev: boolean;
  onRetry: () => void;
  onPrev: () => void;
  onNext: () => void;
  renderActions: (job: AdminVideoJob) => ReactNode;
};

function AiMonitorBody({
  isDateRangeValid,
  page,
  isLoading,
  error,
  hasPrev,
  onRetry,
  onPrev,
  onNext,
  renderActions,
}: AiMonitorBodyProps) {
  if (!isDateRangeValid) {
    return <InvalidDateRangeAlert />;
  }
  return (
    <AiJobTable
      data={page?.data}
      loading={isLoading}
      error={error}
      onRetry={onRetry}
      hasPrev={hasPrev}
      pagination={page?.pagination}
      onPrev={onPrev}
      onNext={onNext}
      renderActions={renderActions}
    />
  );
}

function isPermissionDeniedError(isDateRangeValid: boolean, isError: boolean, error: unknown) {
  return isDateRangeValid && isError && getErrorCode(error) === 'permission_denied';
}

function useRetryJobActionRenderer() {
  const [messageApi, messageContextHolder] = message.useMessage();
  const { data: me } = useMe();
  const canRetryJob = hasPermission(me?.permissions ?? [], 'ai_job:retry');

  const handleNotify = useCallback(
    (kind: RetryNotificationKind, content: string) => {
      void messageApi[kind](content);
    },
    [messageApi],
  );

  const renderActions = useCallback(
    (job: AdminVideoJob) =>
      canRetryJob && job.status === 'failed' ? (
        <RetryJobButton job={job} onNotify={handleNotify} />
      ) : null,
    [canRetryJob, handleNotify],
  );

  return { messageContextHolder, renderActions };
}

export function AiMonitorPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [isAutoRefresh, setIsAutoRefresh] = useState(true);
  const { messageContextHolder, renderActions } = useRetryJobActionRenderer();
  const { filters, isDateRangeValid } = parseAiJobFilters(searchParams);
  const { cursor, hasPrev, goNext, goPrev } = useFilterSyncedPagination(buildFilterKey(filters));

  const { data, error, isError, isPending, isFetching, refetch } = useAdminVideoJobs(
    filters,
    cursor,
    isAutoRefresh,
    { enabled: isDateRangeValid },
  );

  if (isPermissionDeniedError(isDateRangeValid, isError, error)) {
    return <ForbiddenPage />;
  }

  return (
    <div>
      {messageContextHolder}
      <PageHeader
        title="Giám sát AI"
        extra={
          <AutoRefreshToggle
            isAutoRefresh={isAutoRefresh}
            onToggle={() => setIsAutoRefresh((prev) => !prev)}
          />
        }
      />
      <AiJobFiltersBar
        filters={filters}
        onFilterChange={(patch) => setSearchParams(buildFilterSearchParams(searchParams, patch))}
        onClear={() => setSearchParams(clearFilterSearchParams(searchParams))}
      />
      <AiMonitorBody
        isDateRangeValid={isDateRangeValid}
        page={data}
        isLoading={isPending}
        error={isError && !isFetching ? error : undefined}
        hasPrev={hasPrev}
        onRetry={() => {
          void refetch();
        }}
        onPrev={goPrev}
        onNext={() => goNext(data?.pagination.next_cursor ?? null)}
        renderActions={renderActions}
      />
    </div>
  );
}
