import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { sizes, spacing, useTheme } from '@/styles/theme';

import type { ScanSource } from './scan-picker';

/** Lỗi quyền camera hoặc ảnh không hợp lệ: icon kèm chữ để màu `flame` không là tín hiệu duy nhất (frontend-standards §10.1). */
function PickNotice({ message }: { message: string }) {
  const theme = useTheme();
  return (
    <View style={styles.notice}>
      <Ionicons name="alert-circle" size={sizes.tabIcon} color={theme.flame} accessible={false} importantForAccessibility="no" />
      <AppText variant="meta" color={theme.flame} accessibilityRole="alert" style={styles.noticeText}>
        {message}
      </AppText>
    </View>
  );
}

type Props = { isDisabled: boolean; pickError: string | null; onPick: (source: ScanSource) => void };

/**
 * Hai nút chọn nguồn ảnh xếp dọc (spec fe-equipment-scanner §2.2 "Màn quét" ý 3–4; ảnh mẫu 08) và dòng
 * thông báo chọn ảnh. Hai nút khoá trong lúc đang nhận diện để không gửi lần hai.
 */
export function ScanActions({ isDisabled, pickError, onPick }: Props) {
  return (
    <View style={styles.actions}>
      <GradientButton label="Chụp ảnh" onPress={() => onPick('camera')} disabled={isDisabled} />
      <GradientButton variant="white" label="Chọn từ thư viện" onPress={() => onPick('library')} disabled={isDisabled} />
      {pickError !== null && <PickNotice message={pickError} />}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.md },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  noticeText: { flex: 1 },
});
