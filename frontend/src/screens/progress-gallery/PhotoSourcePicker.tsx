import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, type IconName } from '@/components/common';
import { FormAlert } from '@/screens/profile/FormAlert';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { CaptureSource } from '@/types/progress-gallery';

type SourceOption = { source: CaptureSource; label: string; icon: IconName };

const SOURCE_OPTIONS: readonly SourceOption[] = [
  { source: 'camera', label: 'Chụp ảnh trực tiếp', icon: 'camera-outline' },
  { source: 'library', label: 'Tải ảnh từ thư viện', icon: 'images-outline' },
];

type Props = { error: string | null; isPicking: boolean; onPick: (source: CaptureSource) => void };

function SourceCard({ option, isPicking, onPick }: { option: SourceOption } & Omit<Props, 'error'>) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => onPick(option.source)}
      disabled={isPicking}
      accessibilityRole="button"
      accessibilityLabel={option.label}
      style={[styles.card, { backgroundColor: theme.surface }]}
    >
      <View style={[styles.icon, { backgroundColor: theme.primarySoft }]}>
        <Ionicons name={option.icon} size={sizes.tabIcon} color={theme.primary} />
      </View>
      <AppText variant="itemTitle" style={styles.label}>
        {option.label}
      </AppText>
      <Ionicons name="chevron-forward" size={sizes.tabIcon} color={theme.textMuted} />
    </Pressable>
  );
}

/**
 * Bước 1 của màn Thêm ảnh (spec fe-progress-gallery §2.2 "Thêm ảnh", §4 "Giao diện"): hai thẻ `surface` chọn
 * nguồn ảnh; lỗi quyền camera hoặc ảnh không hợp lệ hiện ngay dưới hai thẻ.
 */
export function PhotoSourcePicker({ error, isPicking, onPick }: Props) {
  return (
    <View style={styles.list}>
      {SOURCE_OPTIONS.map((option) => (
        <SourceCard key={option.source} option={option} isPicking={isPicking} onPick={onPick} />
      ))}
      <FormAlert message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: sizes.button,
    borderRadius: radius.card,
    padding: spacing.lg,
  },
  icon: { width: sizes.touch, height: sizes.touch, borderRadius: radius.icon, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1 },
});
