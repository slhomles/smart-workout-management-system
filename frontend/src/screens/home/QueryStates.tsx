import type { ReactNode } from 'react';

import { ErrorState, LoadingState } from '@/components/common';
import { screenErrorMessage } from '@/screens/profile/screen-error';

type QueryLike<T> = { data: T | undefined; isError: boolean; error: unknown; refetch: () => unknown };

/**
 * Trạng thái tải và lỗi riêng của một mục trên trang chủ (spec fe-workout §2.2: lỗi một mục không ẩn mục khác).
 * Đã có dữ liệu thì luôn hiện dữ liệu, kể cả khi lần tải lại sau đó lỗi.
 */
export function QueryStates<T>({ query, children }: { query: QueryLike<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return <LoadingState />;
}
