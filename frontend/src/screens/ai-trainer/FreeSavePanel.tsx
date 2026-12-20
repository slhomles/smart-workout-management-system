// Phần lưu hiệp của tổng kết ở chế độ tự do (spec fe-ai-free-save §2.1). Dùng lại form và các trạng thái của
// `SaveSetPanel`; khác ở chỗ buổi, bài được xác định lúc bấm lưu (`resolveFreeSaveTarget`) và ô "Mức tạ" để trống.
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { useSaveAiSet } from '@/hooks/ai-trainer/useSaveAiSet';
import { useMe } from '@/hooks/auth/useMe';
import { spacing, useTheme } from '@/styles/theme';
import type { PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import { resolveFreeSaveTarget } from './free-save-target';
import { AnalysisFailedView, SaveSetForm } from './SaveSetPanel';
import { SecondaryButton } from './SecondaryButton';

export const FREE_SAVE_NOTICE = 'Hiệp sẽ được lưu vào buổi đang tập. Chưa có buổi thì tạo buổi mới.';

export type FreeSavePanelProps = {
  result: PoseSessionResult;
  /** Thời lượng giữ (ms) cho bài isometric; `null` với bài đếm rep. */
  holdMs: number | null;
  exerciseId: number;
  mistakes: readonly ExerciseMistake[];
  onRetry: () => void;
  onBack: () => void;
  onSetSaved: () => void;
};

type SavedProps = { setNo: number; sessionId: string; onBack: () => void };

function FreeSavedView({ setNo, sessionId, onBack }: SavedProps) {
  const theme = useTheme();
  return (
    <View style={styles.block}>
      <AppText variant="title" color={theme.primary} align="center" accessibilityLiveRegion="polite">
        {`Đã lưu hiệp ${setNo} vào buổi tập`}
      </AppText>
      <GradientButton label="Mở buổi tập" onPress={() => router.replace('/workout/session/' + sessionId)} />
      <SecondaryButton label="Quay lại" onPress={onBack} />
    </View>
  );
}

export function FreeSavePanel({ result, holdMs, exerciseId, mistakes, onRetry, onBack, onSetSaved }: FreeSavePanelProps) {
  const theme = useTheme();
  const unit = useMe().data?.unit_system;
  const isIsometric = holdMs !== null;
  const [weight, setWeight] = useState('');
  const save = useSaveAiSet({
    target: () => resolveFreeSaveTarget(exerciseId),
    mistakes,
    restSeconds: null,
    onSetSaved,
  });
  if (save.isDone && save.savedSet !== null && save.savedTarget !== null) {
    return <FreeSavedView setNo={save.savedSet.set_no} sessionId={save.savedTarget.sessionId} onBack={onBack} />;
  }
  if (save.hasAnalysisFailed) return <AnalysisFailedView save={save} />;
  return (
    <View style={styles.block}>
      <AppText color={theme.textMuted}>{FREE_SAVE_NOTICE}</AppText>
      <SaveSetForm
        isIsometric={isIsometric}
        weight={weight}
        unit={unit}
        save={save}
        onChangeWeight={setWeight}
        onSave={() => save.save({ result, weight: isIsometric ? '' : weight, unit, holdMs })}
        onRetry={onRetry}
      />
      <SecondaryButton label="Quay lại" onPress={onBack} isDisabled={save.isSaving} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
});
