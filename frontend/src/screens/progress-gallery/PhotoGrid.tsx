import { ActivityIndicator, SectionList, StyleSheet, View } from 'react-native';

import { AppText, GradientButton, SectionHeader } from '@/components/common';
import type { ProgressPhotosQuery } from '@/hooks/progress-gallery/useProgressPhotos';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { spacing, useTheme } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { ProgressPhoto } from '@/types/progress-gallery';

import { groupPhotosByMonth } from './gallery-utils';
import { PhotoTile } from './PhotoTile';

// Lưới 2 cột: ô đủ rộng cho chú thích "ngày · cân nặng · % mỡ" (spec §2.2 "Lưới ảnh" ý 4 cho phép 2 hoặc 3).
const GRID_COLUMNS = 2;

type PhotoRow = { key: string; photos: ProgressPhoto[] };
type MonthSection = { key: string; title: string; data: PhotoRow[] };

export type PhotoGridProps = {
  query: ProgressPhotosQuery;
  unitSystem: UnitSystem | null;
  selectedIds: string[];
  onTogglePhoto: (photo: ProgressPhoto) => void;
};

function toRows(photos: ProgressPhoto[]): PhotoRow[] {
  const rows: PhotoRow[] = [];
  for (let start = 0; start < photos.length; start += GRID_COLUMNS) {
    const chunk = photos.slice(start, start + GRID_COLUMNS);
    rows.push({ key: chunk.map((photo) => photo.id).join('|'), photos: chunk });
  }
  return rows;
}

/** Nhóm tháng giữ nguyên thứ tự server trả (`groupPhotosByMonth`), mỗi nhóm chia thành hàng theo số cột. */
function toSections(photos: ProgressPhoto[]): MonthSection[] {
  return groupPhotosByMonth(photos).map((group) => ({ key: group.key, title: group.title, data: toRows(group.data) }));
}

function PhotoRowView({ row, props }: { row: PhotoRow; props: PhotoGridProps }) {
  // Ô trống giữ bề rộng cột khi hàng cuối thiếu ảnh.
  const fillers = Array.from({ length: GRID_COLUMNS - row.photos.length }, (_, index) => index);
  return (
    <View style={styles.row}>
      {row.photos.map((photo) => (
        <PhotoTile
          key={photo.id}
          photo={photo}
          unitSystem={props.unitSystem}
          selected={props.selectedIds.includes(photo.id)}
          onPress={props.onTogglePhoto}
        />
      ))}
      {fillers.map((index) => (
        <View key={`filler-${index}`} style={styles.filler} />
      ))}
    </View>
  );
}

/** Trạng thái tải trang sau ở cuối lưới; trang sau lỗi thì giữ các trang đã có và cho thử lại. */
function PhotoGridFooter({ query }: { query: ProgressPhotosQuery }) {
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

/** Lưới ảnh nhóm theo tháng, phân trang cursor khi cuộn tới cuối (spec §2.2 "Lưới ảnh" ý 4). */
export function PhotoGrid(props: PhotoGridProps) {
  const { query } = props;
  const photos = (query.data?.pages ?? []).flatMap((page) => page.data);
  const loadMore = () => {
    // `onEndReached` có thể gọi lặp: chỉ tải khi còn trang và không đang tải, `cancelRefetch: false` để
    // lần gọi chen giữa không gửi trùng request.
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage({ cancelRefetch: false });
  };
  return (
    <SectionList
      testID="progress-photo-list"
      sections={toSections(photos)}
      keyExtractor={(row) => row.key}
      renderSectionHeader={({ section }) => <SectionHeader title={section.title} />}
      renderItem={({ item }) => <PhotoRowView row={item} props={props} />}
      ListFooterComponent={<PhotoGridFooter query={query} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={styles.list}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.lg },
  filler: { flex: 1 },
  footer: { gap: spacing.md, paddingVertical: spacing.lg },
});
