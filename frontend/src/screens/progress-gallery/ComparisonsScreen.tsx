// Cặp so sánh đã lưu (spec fe-progress-gallery §2.1, §2.2 "Quyền", "Cặp so sánh đã lưu"; §4 "Giao diện").
// Học bố cục ảnh mẫu 04 (danh sách trong thẻ trắng, mũi tên tròn bên phải).
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';

import { AppText, EmptyState, ErrorState, GradientButton, LoadingState, Screen } from '@/components/common';
import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import { usePhotoComparisons, type PhotoComparisonsQuery } from '@/hooks/progress-gallery/usePhotoComparisons';
import { MeStates } from '@/screens/profile/MeStates';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { spacing, useTheme } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { PhotoComparison } from '@/types/progress-gallery';

import { ComparisonCard } from './ComparisonCard';
import { GalleryHeader } from './GalleryHeader';
import { hasGalleryPermission } from './gallery-utils';

type ContentProps = { query: PhotoComparisonsQuery; unitSystem: UnitSystem | null };

/** Cặp đã lưu mở thẳng màn So sánh qua store (spec §6 ý 7); có `comparisonId` nên màn đó không cho lưu lại. */
function openComparison(comparison: PhotoComparison) {
  const { before, after, id, title } = comparison;
  useComparePair.getState().setPair({ before, after, comparisonId: id, title });
  router.push('/progress/compare');
}

/** Trạng thái tải trang sau ở cuối danh sách; trang sau lỗi thì giữ các trang đã có và cho thử lại. */
function ComparisonListFooter({ query }: { query: PhotoComparisonsQuery }) {
  const theme = useTheme();
  if (query.isFetchingNextPage) return <ActivityIndicator color={theme.primary} style={styles.footer} />;
  if (!query.isFetchNextPageError) return null;
  return (
    <View style={styles.footer}>
      <AppText variant="meta" color={theme.flame} accessibilityRole="alert">
        {screenErrorMessage(query.error)}
      </AppText>
      <GradientButton label="Thử lại" onPress={() => void query.fetchNextPage()} />
    </View>
  );
}

function ComparisonList({ query, unitSystem, comparisons }: ContentProps & { comparisons: PhotoComparison[] }) {
  // Đọc cờ ngay khi render: `useInfiniteQuery` chỉ render lại theo field đã đọc, đọc trong callback thì không theo dõi.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const loadMore = () => {
    // `onEndReached` có thể gọi lặp: chỉ tải khi còn trang và không đang tải (cursor lấy nguyên từ server).
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage({ cancelRefetch: false });
  };
  return (
    <FlatList
      testID="photo-comparison-list"
      data={comparisons}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <ComparisonCard comparison={item} unitSystem={unitSystem} onPress={openComparison} />}
      ItemSeparatorComponent={Separator}
      ListFooterComponent={<ComparisonListFooter query={query} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      contentContainerStyle={styles.list}
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

/** Bốn trạng thái của `GET /photo-comparisons`; đã có dữ liệu thì luôn hiện danh sách để không mất trang đã tải. */
function ComparisonsContent({ query, unitSystem }: ContentProps) {
  if (query.data) {
    const comparisons = query.data.pages.flatMap((page) => page.data);
    if (comparisons.length > 0) return <ComparisonList query={query} unitSystem={unitSystem} comparisons={comparisons} />;
    return <EmptyState title="Chưa có cặp so sánh nào" icon="git-compare-outline" />;
  }
  // Lỗi rẽ nhánh theo `error.code` qua `screenErrorMessage` (403 → thông điệp riêng, lỗi mạng → getErrorMessage).
  if (query.isError) return <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.refetch()} />;
  return <LoadingState />;
}

/**
 * Query gọi ngay ở gốc màn, cùng lượt mount với `MeStates` (như `GalleryScreen`): mount sau khi `me` đã về thì
 * observer mới gọi lại `/auth/me` thừa. Query tự tắt khi thiếu PERM hoặc `me` chưa có.
 */
export default function ComparisonsScreen() {
  const query = usePhotoComparisons();
  return (
    <Screen scroll={false} header={<GalleryHeader title="Cặp so sánh đã lưu" />}>
      <MeStates>
        {(me) =>
          // Quyền chỉ đọc từ `me.permissions` (doc 04 §7 ý 7); thiếu PERM thì không gọi `/photo-comparisons`.
          hasGalleryPermission(me) ? (
            <ComparisonsContent query={query} unitSystem={me.unit_system} />
          ) : (
            <EmptyState title="Bạn không có quyền xem nhật ký ảnh" icon="lock-closed-outline" />
          )
        }
      </MeStates>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.lg },
  separator: { height: spacing.md },
  footer: { gap: spacing.md, paddingVertical: spacing.lg },
});
