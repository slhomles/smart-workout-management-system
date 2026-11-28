// Một lỗi thường gặp trên màn chi tiết (spec fe-exercise-wiki §2.2 "Màn chi tiết" ý 6; §4 "Giao diện":
// icon cảnh báo màu `flame`): tên lỗi đậm, mô tả và "Cách sửa: …" khi có.
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseMistake } from '@/types/exercise-wiki';

export function MistakeItem({ mistake }: { mistake: ExerciseMistake }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Ionicons name="warning-outline" size={sizes.tabIcon} color={theme.flame} />
      <View style={styles.body}>
        <AppText variant="itemTitle">{mistake.title}</AppText>
        {mistake.description !== null && (
          <AppText variant="meta" color={theme.textMuted}>
            {mistake.description}
          </AppText>
        )}
        {mistake.correction_cue !== null && <AppText>{`Cách sửa: ${mistake.correction_cue}`}</AppText>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  body: { flex: 1, gap: spacing.xs },
});
