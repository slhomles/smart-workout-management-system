// Trạng thái tải, lỗi và "không tìm thấy" của màn buổi tập (đang tập, tổng kết) (spec fe-workout §2.2 "Đang tập",
// "Tổng kết"; §2.4; frontend-standards §4). Màn sau khi tập không có nút quay lại, lối ra là "Về trang chủ".
import { router } from 'expo-router';

import { EmptyState, ErrorState, GradientButton, LoadingState, Screen } from '@/components/common';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { getErrorCode } from '@/services/api/errors';

// Mã đã đăng ký ở Claude_api_respone.md §10.3.
const WORKOUT_SESSION_NOT_FOUND = 'workout_session_not_found';

type StatusQuery = { isError: boolean; isFetching: boolean; error: unknown; refetch: () => unknown };

export function GoHomeButton() {
  return <GradientButton label="Về trang chủ" onPress={() => router.replace('/')} />;
}

/** Buổi tập không tồn tại hoặc không thuộc về tôi (404 `workout_session_not_found`). */
export function SessionNotFound() {
  return (
    <Screen>
      <EmptyState title="Không tìm thấy buổi tập" icon="search-outline" />
      <GoHomeButton />
    </Screen>
  );
}

/** Chưa có dữ liệu: đang tải, 404, hoặc lỗi kèm "Thử lại". Đang tải lại sau lỗi thì hiện trạng thái tải. */
export function SessionQueryStatus({ query }: { query: StatusQuery }) {
  const hasFailed = query.isError && !query.isFetching;
  if (hasFailed && getErrorCode(query.error) === WORKOUT_SESSION_NOT_FOUND) return <SessionNotFound />;
  return (
    <Screen>
      {hasFailed ? (
        <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <LoadingState />
      )}
    </Screen>
  );
}
