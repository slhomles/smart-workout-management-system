// Banner lỗi tư thế khi tracking (spec fe-ai-trainer §2.2 "Giai đoạn tracking", §4: nền `flame`, icon
// `@expo/vector-icons` cùng chữ). Tên lỗi tra `detail.mistakes` theo `mistake_code`, không có thì hiện mã.
// Số dòng nhỏ (≤ số mã lỗi của bài) nên dùng `View` thay vì danh sách cuộn (frontend-standards §10.6).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseMistake } from '@/types/exercise-wiki';

type Props = { codes: readonly string[]; mistakes: readonly ExerciseMistake[] };

export function mistakeTitle(code: string, mistakes: readonly ExerciseMistake[]): string {
  return mistakes.find((mistake) => mistake.code === code)?.title ?? code;
}

export function ViolationBanner({ codes, mistakes }: Props) {
  const theme = useTheme();
  if (codes.length === 0) return null;
  return (
    <View style={[styles.banner, { backgroundColor: theme.flame }]} accessibilityLiveRegion="polite">
      {codes.map((code) => (
        <View key={code} style={styles.row}>
          <View accessible={false} importantForAccessibility="no-hide-descendants">
            <Ionicons name="warning" size={sizes.tabIcon} color={theme.onPrimary} />
          </View>
          <AppText variant="itemTitle" color={theme.onPrimary} style={styles.text}>
            {mistakeTitle(code, mistakes)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: radius.card, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { flex: 1 },
});
