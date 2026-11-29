import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { type FinishStatus, useFinishSession } from '@/hooks/workout/useFinishSession';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { radius, spacing, useTheme } from '@/styles/theme';

import { countPendingSets } from './set-logic';
import type { ExerciseView } from './useSessionView';
import { OutlineButton } from './WorkoutButtons';

type Prompt = { message: string; actionLabel: string; status: FinishStatus };

/**
 * Câu hỏi trước khi kết thúc (spec fe-workout §2.2 "Kết thúc"; `AGENT_RESOURCES.md` §3.1 "còn set chưa log → hỏi
 * xác nhận, cho lưu một phần"). `null` = ghi đủ mọi hàng, kết thúc ngay không hỏi.
 */
export function finishPrompt(exercises: ExerciseView[]): Prompt | null {
  const logged = exercises.reduce((sum, exercise) => sum + exercise.item.sets.length, 0);
  if (logged === 0) {
    return { message: 'Bạn chưa ghi hiệp nào. Huỷ buổi tập này?', actionLabel: 'Huỷ buổi tập', status: 'abandoned' };
  }
  const pending = countPendingSets(exercises.map((exercise) => exercise.rows));
  if (pending === 0) return null;
  return {
    message: `Còn ${pending} hiệp chưa ghi. Kết thúc và lưu phần đã tập?`,
    actionLabel: 'Kết thúc',
    status: 'completed',
  };
}

type Props = { sessionId: string; exercises: ExerciseView[] };

/** Nút "Kết thúc buổi tập" dưới bảng hiệp và khung xác nhận "Kết thúc"/"Huỷ buổi tập" – "Tập tiếp". */
export function FinishSessionPanel({ sessionId, exercises }: Props) {
  const theme = useTheme();
  const { finish, isPending, error, clearError } = useFinishSession(sessionId);
  // Câu hỏi chốt lúc bấm nút, để khung không đổi nội dung khi dữ liệu buổi tải lại.
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const start = () => {
    const next = finishPrompt(exercises);
    if (next === null) finish('completed');
    else {
      clearError();
      setPrompt(next);
    }
  };
  const keepTraining = () => {
    clearError();
    setPrompt(null);
  };
  return (
    <View style={styles.group}>
      {prompt === null ? (
        <OutlineButton label="Kết thúc buổi tập" onPress={start} />
      ) : (
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <AppText variant="itemTitle">{prompt.message}</AppText>
          <GradientButton label={prompt.actionLabel} loading={isPending} onPress={() => finish(prompt.status)} />
          <OutlineButton label="Tập tiếp" onPress={keepTraining} />
        </View>
      )}
      {error != null && <AppText color={theme.flame}>{screenErrorMessage(error)}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
});
