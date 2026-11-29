import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { radius, useTheme } from '@/styles/theme';

// Cùng kích thước mũi tên tròn của `ListItem` (ảnh mẫu 04); theme chưa có token riêng cho nút trang trí này.
const ARROW_ICON_SIZE = 18;
const ARROW_CIRCLE_SIZE = 32;

/** Mũi tên tròn nền `text` bên phải thẻ (spec §4 "Giao diện", ảnh 04). Chỉ trang trí: cả thẻ mới là nút bấm. */
export function RoundArrow() {
  const theme = useTheme();
  return (
    <View style={[styles.circle, { backgroundColor: theme.text }]} importantForAccessibility="no-hide-descendants">
      <Ionicons name="arrow-forward" size={ARROW_ICON_SIZE} color={theme.surface} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: ARROW_CIRCLE_SIZE,
    height: ARROW_CIRCLE_SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
