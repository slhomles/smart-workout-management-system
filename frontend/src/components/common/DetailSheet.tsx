import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';

import type { IconName } from './FilterTile';

// Nới vùng chạm của nút tròn 44 pt lên ≥ 48 dp cho Android (frontend-standards §10.2) mà không đổi kích thước hiển thị.
const HIT_SLOP = spacing.xs;
// Cỡ icon giữ như trước: mũi tên 24, dấu ba chấm 22 (ảnh mẫu 08).
const BACK_ICON_SIZE = 24;
const MENU_ICON_SIZE = 22;

type RoundButtonProps = { label: string; icon: IconName; iconSize: number; onPress: () => void };

/** Nút tròn mờ chỉ có icon trên ảnh (ảnh mẫu 08); nhãn tiếng Việt cho trình đọc màn hình (§10.1). */
function RoundButton({ label, icon, iconSize, onPress }: RoundButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={HIT_SLOP}
      style={({ pressed }) => [styles.round, { backgroundColor: theme.scrim, opacity: pressed ? opacity.pressed : 1 }]}
    >
      <Ionicons name={icon} size={iconSize} color={theme.onPrimary} />
    </Pressable>
  );
}

type Props = { media: ReactNode; children: ReactNode; onBack?: () => void; onMenu?: () => void; mediaHeight?: number };

/** Màn chi tiết (ảnh mẫu 08): media lớn phía trên, tấm trắng bo góc 24 phủ lên; nút tròn mờ trên ảnh. */
export function DetailSheet({ media, children, onBack, onMenu, mediaHeight = 300 }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.fill, { backgroundColor: theme.surface }]}>
      <ScrollView bounces={false}>
        <View style={{ height: mediaHeight }}>{media}</View>
        <View style={[styles.sheet, { backgroundColor: theme.surface }]}>{children}</View>
      </ScrollView>
      <View style={[styles.topBar, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
        {onBack && <RoundButton label="Quay lại" icon="arrow-back" iconSize={BACK_ICON_SIZE} onPress={onBack} />}
        <View style={styles.fill} />
        {onMenu && <RoundButton label="Tuỳ chọn" icon="ellipsis-vertical" iconSize={MENU_ICON_SIZE} onPress={onMenu} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: {
    marginTop: -radius.hero,
    borderTopLeftRadius: radius.hero,
    borderTopRightRadius: radius.hero,
    padding: spacing.xl,
    gap: spacing.xl,
    minHeight: 400,
  },
  topBar: { position: 'absolute', left: spacing.lg, right: spacing.lg, flexDirection: 'row' },
  round: { width: sizes.touch, height: sizes.touch, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
