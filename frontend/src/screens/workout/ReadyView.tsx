import { StyleSheet, View } from 'react-native';

import { AppText, CountdownRing, GradientButton, Screen } from '@/components/common';
import { useCountdown } from '@/hooks/workout/useCountdown';
import { useActiveWorkout } from '@/store/active-workout';
import { spacing, useTheme } from '@/styles/theme';

import { READY_SECONDS } from './set-logic';

type Props = { endsAt: number; exerciseName: string | null };

/**
 * Màn "ĐÃ SẴN SÀNG TẬP!" (ảnh mẫu 09; spec fe-workout §2.2 "Sẵn sàng", §4): tên bài đang chọn và vòng đếm ngược.
 * Bấm "Bắt đầu ngay" hoặc hết giờ thì xoá đồng hồ sẵn sàng, màn về bảng hiệp.
 */
export function ReadyView({ endsAt, exerciseName }: Props) {
  const theme = useTheme();
  const clearReady = useActiveWorkout((state) => state.clearReady);
  const remaining = useCountdown(endsAt, clearReady);
  return (
    <Screen scroll={false}>
      <View style={styles.center}>
        <AppText variant="display" color={theme.primary} align="center">
          ĐÃ SẴN SÀNG TẬP!
        </AppText>
        {exerciseName !== null && (
          <AppText variant="title" align="center">
            {exerciseName}
          </AppText>
        )}
        <CountdownRing remaining={remaining} total={READY_SECONDS} />
      </View>
      <GradientButton label="Bắt đầu ngay" onPress={clearReady} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl },
});
