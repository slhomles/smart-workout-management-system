/** Trang danh sách người dùng (/users): đọc status từ URL và phân trang cursor. */
import { useSearchParams } from 'react-router';
import { PageHeader, useCursorPagination } from '@/components/common';
import { UserTable } from '../components/UserTable';
import { useUserList } from '../hooks';
import { buildUserListQuery } from '../list-query';

export function UserListPage() {
  const [searchParams] = useSearchParams();
  const { cursor, hasPrev, goNext, goPrev } = useCursorPagination();
  const query = buildUserListQuery({
    status: searchParams.get('status'),
    cursor,
  });
  const { data, error, isError, isPending, isFetching, refetch } = useUserList(query);

  return (
    <div>
      <PageHeader title="Người dùng" />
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
