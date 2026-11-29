// Nút vào AI trên màn đang tập (spec fe-ai-trainer §2.1 dòng "Nút vào AI", §2.2 "Nút vào AI trên màn đang tập";
// README ui-refs ảnh 09: "Đồ án thêm nút 'AI đếm rep và chỉnh tư thế'"). Không gọi API riêng, chỉ đọc `useMe`.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { useMe } from '@/hooks/auth/useMe';
import type { ExerciseView } from '@/screens/workout/useSessionView';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import { canUseAiTrainer } from '@/utils/pose';

const LABEL = 'AI đếm rep và chỉnh tư thế';
const AI_USE_PERMISSION = 'ai:use';

type Props = { sessionId: string; exercise: ExerciseView | undefined };

function hasPendingRow(exercise: ExerciseView): boolean {
  return exercise.rows.some((row) => row.logged === null);
}

export function AiTrainerButton({ sessionId, exercise }: Props) {
  const theme = useTheme();
  const { data: me } = useMe();
  // Ẩn/hiện chỉ theo `me.permissions` (doc 04 §7 ý 7); bài phải vừa bật cờ AI vừa có luật (§8.3).
  const canUseAi = me?.permissions.includes(AI_USE_PERMISSION) ?? false;
  if (exercise === undefined || !canUseAi) return null;
  if (!canUseAiTrainer(exercise.item.exercise) || !hasPendingRow(exercise)) return null;
  const href = `/ai-trainer/${exercise.item.exercise.slug}?session_id=${sessionId}&session_exercise_id=${exercise.item.id}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={LABEL}
      onPress={() => router.push(href)}
      // Phản hồi nhấn chỉ bằng độ mờ để bố cục không xê dịch (frontend-standards §10.2).
      style={({ pressed }) => [styles.button, { backgroundColor: theme.primarySoft, opacity: pressed ? 0.85 : 1 }]}
    >
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <Ionicons name="body-outline" size={sizes.tabIcon} color={theme.primary} />
      </View>
      <AppText variant="button" color={theme.primary}>
        {LABEL}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: sizes.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
  },
});
