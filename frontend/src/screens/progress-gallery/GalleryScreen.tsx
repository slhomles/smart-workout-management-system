// Lưới ảnh tiến độ (spec fe-progress-gallery §2.1, §2.2 "Quyền", "Lưới ảnh", "4 trạng thái"; §4 "Giao diện").
// Học phong cách ảnh mẫu 11 (tab Báo cáo), 07 (Chip lọc), 08 (GradientButton); không có ảnh mẫu riêng.
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EmptyState, ErrorState, GradientButton, LoadingState, Screen } from '@/components/common';
import { useProgressPhotos, type ProgressPhotosQuery } from '@/hooks/progress-gallery/useProgressPhotos';
import { MeStates } from '@/screens/profile/MeStates';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { spacing } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { PhotoAngle, ProgressPhoto } from '@/types/progress-gallery';

import { AngleFilter } from './AngleFilter';
import { CompareBar } from './CompareBar';
import { GalleryHeader } from './GalleryHeader';
import { hasGalleryPermission, toggleSelection } from './gallery-utils';
import { PhotoGrid } from './PhotoGrid';

type GalleryView = ReturnType<typeof useGalleryView>;
type ContentProps = { unitSystem: UnitSystem | null; view: GalleryView; query: ProgressPhotosQuery };

const openComparisons = () => router.push('/progress/comparisons');
const openAddPhoto = () => router.push('/progress/new');

/** Góc đang lọc và các ảnh đang chọn để so sánh; đổi góc thì xoá lựa chọn (spec §2.2 "Lưới ảnh" ý 3, 5). */
function useGalleryView() {
  const [angle, setAngle] = useState<PhotoAngle | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const changeAngle = (next: PhotoAngle | null) => {
    setAngle(next);
    setSelectedIds([]);
  };
  const togglePhoto = (photo: ProgressPhoto) => setSelectedIds((ids) => toggleSelection(ids, photo.id));
  return { angle, selectedIds, changeAngle, togglePhoto };
}

/**
 * Bốn trạng thái của `GET /progress-photos`. Đã có dữ liệu thì luôn hiện lưới, kể cả khi lần tải lại sau đó lỗi,
 * để không mất các trang đã tải. Lỗi rẽ nhánh theo `error.code` qua `screenErrorMessage` (403 → thông điệp riêng).
 */
function GalleryPhotos({ unitSystem, view, query }: ContentProps) {
  if (query.data) {
    const photos = query.data.pages.flatMap((page) => page.data);
    if (photos.length > 0) {
      // Thanh so sánh chỉ hiện khi có ảnh (spec §2.2 "Lưới ảnh" ý 6).
      return (
        <View style={styles.photos}>
          <PhotoGrid query={query} unitSystem={unitSystem} selectedIds={view.selectedIds} onTogglePhoto={view.togglePhoto} />
          <CompareBar photos={photos} selectedIds={view.selectedIds} />
        </View>
      );
    }
    if (view.angle !== null) return <EmptyState title="Chưa có ảnh ở góc chụp này" icon="images-outline" />;
    return <EmptyState title="Chưa có ảnh tiến độ" message={'Bấm "Thêm ảnh mới" để bắt đầu nhật ký'} icon="images-outline" />;
  }
  if (query.isError) return <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.refetch()} />;
  return <LoadingState />;
}

function GalleryContent(props: ContentProps) {
  return (
    <View style={styles.content}>
      <GradientButton label="Thêm ảnh mới" onPress={openAddPhoto} />
      <AngleFilter angle={props.view.angle} onChange={props.view.changeAngle} />
      <View style={styles.photos}>
        <GalleryPhotos {...props} />
      </View>
    </View>
  );
}

/**
 * Query ảnh gọi ngay ở gốc màn, cùng lượt mount với `MeStates`: `useProgressPhotos` tự đọc `useMe`, nếu mount
 * sau khi `me` đã về thì observer mới sẽ gọi lại `/auth/me` thừa. Query tự tắt khi thiếu PERM hoặc `me` chưa có.
 */
export default function GalleryScreen() {
  const view = useGalleryView();
  const query = useProgressPhotos(view.angle);
  const header = <GalleryHeader title="Nhật ký ảnh" action={{ label: 'Cặp so sánh đã lưu', onPress: openComparisons }} />;
  return (
    <Screen scroll={false} header={header}>
      <MeStates>
        {(me) =>
          // Quyền chỉ đọc từ `me.permissions` (doc 04 §7 ý 7); thiếu PERM thì không gọi API ảnh nào.
          hasGalleryPermission(me) ? (
            <GalleryContent unitSystem={me.unit_system} view={view} query={query} />
          ) : (
            <EmptyState title="Bạn không có quyền xem nhật ký ảnh" icon="lock-closed-outline" />
          )
        }
      </MeStates>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, gap: spacing.lg },
  photos: { flex: 1 },
});
