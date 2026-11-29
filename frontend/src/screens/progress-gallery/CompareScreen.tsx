// So sánh Before/After (spec fe-progress-gallery §2.1, §2.2 "So sánh", "ComparisonSlider"; §2.4; §4 "Giao diện").
// Học bố cục ảnh mẫu 08: ảnh lớn phía trên, tấm thông tin `surface` bên dưới, nút gradient.
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText, EmptyState, Screen } from '@/components/common';
import { useComparePair, type ComparePair } from '@/hooks/progress-gallery/useComparePair';
import { usePhotoMediaUrl } from '@/hooks/progress-gallery/usePhotoMediaUrl';
import { MeStates } from '@/screens/profile/MeStates';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { ProgressPhoto } from '@/types/progress-gallery';

import { ComparisonSlider } from './ComparisonSlider';
import { GalleryHeader } from './GalleryHeader';
import { hasGalleryPermission, photoCaption, pickFullMediaId } from './gallery-utils';
import { SaveComparisonForm } from './SaveComparisonForm';
import { useSaveComparison, type PhotoPair } from './useSaveComparison';

type SavedInfo = { comparisonId: string | null; title: string | null };

type PanelProps = { pair: PhotoPair; saved: SavedInfo; unitSystem: UnitSystem | null };

/** Nhãn "Trước"/"Sau" và chú thích; chú thích là một `Text` riêng chứa đúng chuỗi `photoCaption` (spec §2.2). */
function CaptionRow({ label, photo, unitSystem }: { label: string; photo: ProgressPhoto; unitSystem: UnitSystem | null }) {
  const theme = useTheme();
  return (
    <View style={styles.captionRow}>
      <AppText variant="label" color={theme.textMuted} style={styles.captionLabel}>
        {label}
      </AppText>
      <AppText variant="body">{photoCaption(photo, unitSystem)}</AppText>
    </View>
  );
}

function SavedNotice() {
  const theme = useTheme();
  return (
    <View style={styles.savedRow}>
      <Ionicons name="checkmark-circle" size={sizes.tabIcon} color={theme.primary} />
      <AppText variant="itemTitle" color={theme.primary}>
        Đã lưu cặp so sánh
      </AppText>
    </View>
  );
}

/**
 * Chỉ render khi đã có đủ cặp: hook lấy URL ảnh không gọi có điều kiện, và store rỗng thì không gọi `getMedia`.
 * So sánh dùng ảnh watermark, chưa có thì ảnh gốc (spec §6 ý 6).
 */
function ComparePanel({ pair, saved, unitSystem }: PanelProps) {
  const theme = useTheme();
  const beforeUri = usePhotoMediaUrl(pickFullMediaId(pair.before));
  const afterUri = usePhotoMediaUrl(pickFullMediaId(pair.after));
  const form = useSaveComparison(pair);
  const isUnsaved = saved.comparisonId === null;
  return (
    <View style={styles.content}>
      <ComparisonSlider beforeUri={beforeUri} afterUri={afterUri} />
      <View style={[styles.sheet, { backgroundColor: theme.surface }]}>
        {!isUnsaved && saved.title !== null && <AppText variant="title">{saved.title}</AppText>}
        <CaptionRow label="Trước" photo={pair.before} unitSystem={unitSystem} />
        <CaptionRow label="Sau" photo={pair.after} unitSystem={unitSystem} />
        {isUnsaved ? <SaveComparisonForm form={form} /> : form.isJustSaved && <SavedNotice />}
      </View>
    </View>
  );
}

function toPhotoPair({ before, after }: ComparePair): PhotoPair | null {
  return before !== null && after !== null ? { before, after } : null;
}

/** Cặp ảnh đến qua store `useComparePair` (spec §6 ý 7); mở thẳng route khi store rỗng thì hiện trạng thái rỗng. */
function CompareContent({ unitSystem }: { unitSystem: UnitSystem | null }) {
  const state = useComparePair();
  const pair = toPhotoPair(state);
  if (pair === null) return <EmptyState title="Chưa chọn ảnh để so sánh" icon="images-outline" />;
  return <ComparePanel pair={pair} saved={state} unitSystem={unitSystem} />;
}

export default function CompareScreen() {
  return (
    <Screen header={<GalleryHeader title="So sánh Before/After" />}>
      <MeStates>
        {(me) =>
          // Quyền chỉ đọc từ `me.permissions` (doc 04 §7 ý 7), như các màn khác của nhật ký ảnh (spec §6 ý 11).
          hasGalleryPermission(me) ? (
            <CompareContent unitSystem={me.unit_system} />
          ) : (
            <EmptyState title="Bạn không có quyền xem nhật ký ảnh" icon="lock-closed-outline" />
          )
        }
      </MeStates>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg },
  sheet: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.hero },
  captionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // Hai nhãn cùng bề rộng để chú thích "Trước"/"Sau" thẳng cột.
  captionLabel: { minWidth: sizes.touch },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
