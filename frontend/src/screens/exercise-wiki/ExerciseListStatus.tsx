// Trạng thái của danh sách `GET /exercises` (spec fe-exercise-wiki §2.2 "4 trạng thái của danh sách";
// frontend-standards §4): tải, lỗi có "Thử lại", rỗng. Trạng thái "có dữ liệu" do `FlatList` hiện.
import { ActivityIndicator, StyleSheet } from 'react-native';

import { EmptyState, ErrorState, LoadingState } from '@/components/common';
import type { ExerciseSearchQuery } from '@/hooks/exercise-wiki/useExerciseSearch';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { spacing, useTheme } from '@/styles/theme';

type Props = { query: ExerciseSearchQuery };

/** `ListEmptyComponent`: chỉ hiện khi chưa có bài nào, nên bộ lọc phía trên vẫn dùng được khi đang tải/lỗi. */
export function ExerciseListStatus({ query }: Props) {
  if (query.isError && !query.isFetching) {
    return <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  if (query.isPending || query.isFetching) return <LoadingState />;
  return <EmptyState title="Không tìm thấy bài tập phù hợp" message="Thử từ khoá khác hoặc bỏ bớt bộ lọc" icon="search-outline" />;
}

/** Cuối danh sách: đang tải trang sau, hoặc trang sau lỗi thì giữ các trang đã có và cho thử lại. */
export function ExerciseListFooter({ query }: Props) {
  const theme = useTheme();
  if (query.isFetchingNextPage) return <ActivityIndicator color={theme.primary} style={styles.footer} />;
  if (!query.isFetchNextPageError) return null;
  return <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.fetchNextPage()} />;
}

const styles = StyleSheet.create({ footer: { paddingVertical: spacing.lg } });
