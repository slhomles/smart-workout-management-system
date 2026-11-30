import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, MediaThumb } from '@/components/common';
import { usePhotoMediaUrl } from '@/hooks/progress-gallery/usePhotoMediaUrl';
import { palettes, radius, spacing, useTheme, type Palette } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { ProcessingStatus, ProgressPhoto } from '@/types/progress-gallery';
import { formatDate } from '@/utils/format';

import { angleLabel, photoCaption, statusLabel } from './gallery-utils';

type Props = {
  photo: ProgressPhoto;
  unitSystem: UnitSystem | null;
  selected: boolean;
  onPress: (photo: ProgressPhoto) => void;
};

// Ảnh tiến độ chụp dọc 3:4 (spec §4 "Giao diện"), cùng tỉ lệ khung của `ComparisonSlider`.
const PHOTO_ASPECT_RATIO = 3 / 4;
// Viền ô đang chọn 2 px, cùng độ dày viền `Chip` đang chọn (frontend-standards §8.2).
const SELECTED_BORDER_WIDTH = 2;
const TICK_ICON_SIZE = 16;

/** Màu viên trạng thái (spec §4): "Đang xử lý" nền `tagPeach`, "Xử lý lỗi" chữ `flame`, còn lại nền xám. */
function statusColors(status: ProcessingStatus, theme: Palette): { bg: string; fg: string } {
  // `tagPeach` không đổi theo chế độ tối nên chữ trên nó luôn dùng màu chữ của bảng sáng để đủ tương phản.
  if (status === 'queued' || status === 'processing') return { bg: theme.tagPeach, fg: palettes.light.text };
  if (status === 'failed') return { bg: theme.surfaceMuted, fg: theme.flame };
  return { bg: theme.surfaceMuted, fg: theme.textMuted };
}

function StatusPill({ status }: { status: ProcessingStatus }) {
  const theme = useTheme();
  const label = statusLabel(status);
  if (!label) return null;
  const colors = statusColors(status, theme);
  return (
    <View style={[styles.pill, { backgroundColor: colors.bg }]}>
      <AppText variant="label" color={colors.fg}>
        {label}
      </AppText>
    </View>
  );
}

function SelectedTick() {
  const theme = useTheme();
  return (
    <View style={[styles.tick, { backgroundColor: theme.primary }]}>
      <Ionicons name="checkmark" size={TICK_ICON_SIZE} color={theme.onPrimary} />
    </View>
  );
}

/** Ô ảnh trên lưới (spec §2.2 "Lưới ảnh" ý 5): thumbnail 3:4, chú thích ngày · cân nặng · % mỡ, nhãn trạng thái. */
export function PhotoTile({ photo, unitSystem, selected, onPress }: Props) {
  const theme = useTheme();
  const uri = usePhotoMediaUrl(photo.thumbnail_media_id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ảnh ${formatDate(photo.taken_date)}, ${angleLabel(photo.angle)}`}
      accessibilityState={{ selected }}
      onPress={() => onPress(photo)}
      style={styles.tile}
    >
      <View style={[styles.frame, { borderColor: selected ? theme.primary : 'transparent' }]}>
        <MediaThumb uri={uri} size="100%" aspectRatio={PHOTO_ASPECT_RATIO} fallbackIcon="image-outline" />
        <View style={styles.overlay}>
          <StatusPill status={photo.processing_status} />
          {selected && <SelectedTick />}
        </View>
      </View>
      <AppText variant="meta" color={theme.textMuted}>
        {photoCaption(photo, unitSystem)}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, gap: spacing.xs },
  frame: { borderRadius: radius.thumb, borderWidth: SELECTED_BORDER_WIDTH, overflow: 'hidden' },
  overlay: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  pill: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  tick: {
    marginLeft: 'auto',
    width: TICK_ICON_SIZE + spacing.sm,
    height: TICK_ICON_SIZE + spacing.sm,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
