import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Chip, GradientButton, TextField } from '@/components/common';
import { FormAlert } from '@/screens/profile/FormAlert';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { PhotoAngle } from '@/types/progress-gallery';

import type { PhotoDraft } from './add-photo-form';
import { angleLabel } from './gallery-utils';
import type { AddPhotoForm } from './useAddPhotoForm';

// Ảnh vóc dáng chụp dọc 3:4, cùng tỉ lệ ô ảnh trên lưới và khung so sánh (spec §4 "Giao diện").
const PREVIEW_ASPECT_RATIO = 3 / 4;
const PHOTO_ANGLES: readonly PhotoAngle[] = ['front', 'side', 'back'];

/** `draft` tách riêng để chắc chắn đã có ảnh (trong `form` nó có thể là `null`). */
type Props = { draft: PhotoDraft; form: AddPhotoForm };

/** Ảnh xem trước lớn phía trên (ảnh mẫu 08), lỗi field `file` của server hiện ngay dưới ảnh. */
function PhotoPreview({ uri, error }: { uri: string; error?: string }) {
  return (
    <View style={styles.section}>
      <Image
        source={{ uri }}
        accessibilityLabel="Ảnh xem trước"
        style={styles.preview}
        contentFit="cover"
      />
      <FormAlert message={error ?? null} />
    </View>
  );
}

function AnglePicker({ angle, onChange }: { angle: PhotoAngle; onChange: (angle: PhotoAngle) => void }) {
  return (
    <View style={styles.chips}>
      {PHOTO_ANGLES.map((item) => (
        <Chip key={item} label={angleLabel(item)} solid selected={angle === item} onPress={() => onChange(item)} />
      ))}
    </View>
  );
}

function PickAgainLink({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Chọn ảnh khác" style={styles.link}>
      <Ionicons name="refresh-outline" size={sizes.tabIcon} color={theme.link} />
      <AppText variant="itemTitle" color={theme.link}>
        Chọn ảnh khác
      </AppText>
    </Pressable>
  );
}

/** Bước 2 của màn Thêm ảnh (spec fe-progress-gallery §2.2 "Thêm ảnh"): xem trước, góc chụp, ghi chú, lưu. */
export function PhotoDraftForm({ draft, form }: Props) {
  return (
    <View style={styles.section}>
      <PhotoPreview uri={draft.asset.uri} error={form.errors.fields.file} />
      <PickAgainLink onPress={form.pickAgain} />
      <AnglePicker angle={form.angle} onChange={form.setAngle} />
      <TextField label="Ghi chú" value={form.note} onChangeText={form.setNote} error={form.errors.fields.note} />
      <FormAlert message={form.errors.form} />
      <GradientButton label="Lưu vào nhật ký" onPress={() => void form.save()} loading={form.isSaving} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.lg },
  preview: { width: '100%', aspectRatio: PREVIEW_ASPECT_RATIO, borderRadius: radius.hero },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: sizes.touch },
});
