// Trạng thái tải, lỗi và bị chặn của màn AI (spec fe-ai-trainer §2.2 "Quyền", "Giai đoạn intro";
// frontend-standards §4, §10.5). Bị chặn thì luôn có lối ra "Quay lại".
import { router } from 'expo-router';

import { EmptyState, ErrorState, GradientButton, LoadingState, Screen } from '@/components/common';
import type { IconName } from '@/components/common';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { getErrorCode } from '@/services/api/errors';

type StatusQuery = { isError: boolean; isFetching: boolean; error: unknown; refetch: () => unknown };

/** Lỗi 404 có thông điệp riêng (mã đã đăng ký ở Claude_api_respone.md §10.3). */
export type NotFoundView = { code: string; title: string };

export function BackButton() {
  return <GradientButton label="Quay lại" onPress={() => router.back()} />;
}

/** Không vào được màn (thiếu quyền, không tìm thấy, bài chưa hỗ trợ): thông điệp và "Quay lại". */
export function BlockedView({ title, icon = 'lock-closed-outline' }: { title: string; icon?: IconName }) {
  return (
    <Screen>
      <EmptyState title={title} icon={icon} />
      <BackButton />
    </Screen>
  );
}

export function LoadingView() {
  return (
    <Screen>
      <LoadingState />
    </Screen>
  );
}

/** Chưa có dữ liệu: đang tải, 404 có thông điệp riêng, hoặc lỗi kèm "Thử lại". Đang tải lại thì hiện tải. */
export function QueryStatusView({ query, notFound }: { query: StatusQuery; notFound?: NotFoundView }) {
  const hasFailed = query.isError && !query.isFetching;
  if (!hasFailed) return <LoadingView />;
  if (notFound !== undefined && getErrorCode(query.error) === notFound.code) {
    return <BlockedView title={notFound.title} icon="search-outline" />;
  }
  return (
    <Screen>
      <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.refetch()} />
    </Screen>
  );
}
