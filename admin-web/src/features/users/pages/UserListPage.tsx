/** Trang danh sách người dùng (/users): đồng bộ lọc status trên URL, phân trang cursor và xử lý 403. */
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { PageHeader, useCursorPagination } from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import { UserStatusFilter } from '../components/UserStatusFilter';
import { UserTable } from '../components/UserTable';
import { useUserList } from '../hooks';
import { buildUserListQuery, parseStatusParam } from '../list-query';
import type { UserStatus } from '../types';

function buildNextStatusParams(
  current: URLSearchParams,
  nextStatus?: UserStatus,
): URLSearchParams {
  const next = new URLSearchParams(current);
  if (nextStatus) {
    next.set('status', nextStatus);
  } else {
    next.delete('status');
  }
  return next;
}

function useStatusSyncedPagination(status?: UserStatus) {
  const pagination = useCursorPagination();
  const [trackedStatus, setTrackedStatus] = useState(status);

  // Khi status trên URL đổi (chọn lọc hoặc Back/Forward), đặt lại cursor ngay trong lần render này.
  if (trackedStatus !== status) {
    setTrackedStatus(status);
    pagination.reset();
  }

  const isSynced = trackedStatus === status;
  return {
    cursor: isSynced ? pagination.cursor : null,
    hasPrev: isSynced ? pagination.hasPrev : false,
    goNext: pagination.goNext,
    goPrev: pagination.goPrev,
  };
}

function isPermissionDeniedError(isError: boolean, error: unknown): boolean {
  return isError && getErrorCode(error) === 'permission_denied';
}

export function UserListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = parseStatusParam(searchParams.get('status'));
  const { cursor, hasPrev, goNext, goPrev } = useStatusSyncedPagination(status);
  const query = buildUserListQuery({ status, cursor });
  const { data, error, isError, isPending, isFetching, refetch } = useUserList(query);

  if (isPermissionDeniedError(isError, error)) {
    return <ForbiddenPage />;
  }

  const handleStatusChange = (nextStatus?: UserStatus) => {
    setSearchParams(buildNextStatusParams(searchParams, nextStatus));
  };

  return (
    <div>
      <PageHeader title="Người dùng" />
      <UserStatusFilter value={status} onChange={handleStatusChange} />
      <UserTable
        data={data?.data}
        loading={isPending || isFetching}
        error={isError && !isFetching ? error : undefined}
        onRetry={() => {
          void refetch();
        }}
        hasPrev={hasPrev}
        pagination={data?.pagination}
        onPrev={goPrev}
        onNext={() => goNext(data?.pagination.next_cursor ?? null)}
      />
    </div>
  );
}
