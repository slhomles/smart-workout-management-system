/** Trang Nhật ký thao tác quản trị: đọc bộ lọc từ URL, phân trang cursor và xử lý lỗi API. */
import { Alert } from 'antd';
import { useCallback, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PageHeader, useCursorPagination } from '@/components/common';
import { useMe } from '@/features/auth/hooks';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { hasPermission } from '@/features/auth/permissions';
import { getErrorCode } from '@/services/api/errors';
import type { Page } from '@/types/api';
import { AuditLogDrawer } from '../components/AuditLogDrawer';
import { AuditLogFilters } from '../components/AuditLogFilters';
import { AuditLogTable } from '../components/AuditLogTable';
import { useAuditLogs } from '../hooks';
import type { AuditLog, AuditLogFilters as AuditLogFilterValues } from '../types';
import {
  type AuditFilterPatch,
  buildFilterSearchParams,
  clearFilterSearchParams,
  parseAuditFilters,
} from '../utils';

function buildFilterKey(filters: AuditLogFilterValues): string {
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

function useAuditLogDetail() {
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);

  const openDetail = useCallback((log: AuditLog) => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedLog(log);
    setIsOpen(true);
  }, []);

  const closeDetail = useCallback(() => {
    setIsOpen(false);
  }, []);

  const handleAfterOpenChange = useCallback((nextOpen: boolean) => {
    if (!nextOpen) {
      setSelectedLog(null);
      const trigger = openerRef.current;
      openerRef.current = null;
      trigger?.focus();
    }
  }, []);

  return { selectedLog, isOpen, openDetail, closeDetail, handleAfterOpenChange };
}

type AuditLogBodyProps = {
  isDateRangeValid: boolean;
  page?: Page<AuditLog>;
  isLoading: boolean;
  error?: unknown;
  hasPrev: boolean;
  onRetry: () => void;
  onPrev: () => void;
  onNext: () => void;
  onViewDetail: (log: AuditLog) => void;
};

function AuditLogBody({
  isDateRangeValid,
  page,
  isLoading,
  error,
  hasPrev,
  onRetry,
  onPrev,
  onNext,
  onViewDetail,
}: AuditLogBodyProps) {
  if (!isDateRangeValid) {
    return <InvalidDateRangeAlert />;
  }
  return (
    <AuditLogTable
      data={page?.data}
      loading={isLoading}
      error={error}
      onRetry={onRetry}
      hasPrev={hasPrev}
      pagination={page?.pagination}
      onPrev={onPrev}
      onNext={onNext}
      onViewDetail={onViewDetail}
    />
  );
}

function isPermissionDeniedError(isDateRangeValid: boolean, isError: boolean, error: unknown) {
  return isDateRangeValid && isError && getErrorCode(error) === 'permission_denied';
}

export function AuditLogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: me } = useMe();
  const canSearchUsers = hasPermission(me?.permissions ?? [], 'user:read');
  const { filters, isDateRangeValid } = parseAuditFilters(searchParams);
  const { cursor, hasPrev, goNext, goPrev } = useFilterSyncedPagination(buildFilterKey(filters));
  const detail = useAuditLogDetail();

  const { data, error, isError, isPending, isFetching, refetch } = useAuditLogs(filters, cursor, {
    enabled: isDateRangeValid,
  });

  if (isPermissionDeniedError(isDateRangeValid, isError, error)) {
    return <ForbiddenPage />;
  }

  return (
    <div>
      <PageHeader title="Nhật ký thao tác quản trị" />
      <AuditLogFilters
        filters={filters}
        canSearchUsers={canSearchUsers}
        onFilterChange={(patch: AuditFilterPatch) =>
          setSearchParams(buildFilterSearchParams(searchParams, patch))
        }
        onReset={() => setSearchParams(clearFilterSearchParams(searchParams))}
      />
      <AuditLogBody
        isDateRangeValid={isDateRangeValid}
        page={data}
        isLoading={isPending || isFetching}
        error={isError && !isFetching ? error : undefined}
        hasPrev={hasPrev}
        onRetry={() => {
          void refetch();
        }}
        onPrev={goPrev}
        onNext={() => goNext(data?.pagination.next_cursor ?? null)}
        onViewDetail={detail.openDetail}
      />
      <AuditLogDrawer
        log={detail.selectedLog}
        open={detail.isOpen}
        onClose={detail.closeDetail}
        afterOpenChange={detail.handleAfterOpenChange}
      />
    </div>
  );
}
