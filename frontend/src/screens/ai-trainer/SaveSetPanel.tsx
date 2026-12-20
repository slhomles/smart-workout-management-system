// Phần lưu hiệp của tổng kết, chế độ hiệp (spec fe-ai-trainer §2.2 "Chế độ hiệp", "Lưu hiệp"; §6 ý 10).
// Ô "Mức tạ" điền sẵn theo `aiWeightPrefill`, hiện theo `me.unit_system`; lưu qua `useSaveAiSet`.
// Ba trạng thái: nhập và lưu → đã lưu hiệp nhưng lỗi phân tích ("Thử lại") → đã lưu (phản hồi, §10.5).
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton, TextField } from '@/components/common';
import { useSaveAiSet, type SaveAiSet } from '@/hooks/ai-trainer/useSaveAiSet';
import { useMe } from '@/hooks/auth/useMe';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { useActiveWorkout } from '@/store/active-workout';
import { spacing, useTheme } from '@/styles/theme';
import type { PoseSessionResult } from '@/types/ai-trainer';
import type { UnitSystem } from '@/types/auth';
import type { ExerciseMistake } from '@/types/exercise-wiki';
import type { PlanExerciseTarget } from '@/types/workout';
import { formatNumber } from '@/utils/format';
import { kgToLb } from '@/utils/units';

import { aiWeightPrefill } from './requests';
import { SecondaryButton } from './SecondaryButton';
import { createSetErrorMessage } from './summary-format';
import type { SessionTarget } from './trainer-access';

const WEIGHT_LABEL = 'Mức tạ';
const SAVE_LABEL = 'Lưu hiệp';
const RETRY_LABEL = 'Tập lại';
const ANALYSIS_FAILED = 'Đã lưu hiệp nhưng chưa lưu được phân tích tư thế';

export type SaveSetPanelProps = {
  result: PoseSessionResult;
  /** Thời lượng giữ (ms) cho bài isometric; `null`/`undefined` với bài đếm rep (spec fe-ai-trainer-ux-v3 §2.5). */
  holdMs?: number | null;
  session: SessionTarget;
  mistakes: readonly ExerciseMistake[];
  onRetry: () => void;
  onSetSaved: () => void;
};

function weightText(kg: number | null, unit: UnitSystem | null | undefined): string {
  if (kg === null) return '';
  return formatNumber(unit === 'imperial' ? kgToLb(kg) : kg);
}

/** Mục tiêu giáo án của bài, chỉ khi store đang giữ đúng buổi này (spec §2.2 "Chế độ hiệp"). */
function usePlanTarget(session: SessionTarget): PlanExerciseTarget | null {
  return useActiveWorkout((state) =>
    state.sessionId === session.session_id ? (state.targets[session.se.id] ?? null) : null,
  );
}

export function ErrorLine({ message }: { message: string }) {
  const theme = useTheme();
  return (
    <AppText color={theme.flame} accessibilityLiveRegion="polite">
      {message}
    </AppText>
  );
}

export function AnalysisFailedView({ save }: { save: SaveAiSet }) {
  const hasError = save.analysisError !== null && !save.isSaving;
  return (
    <View style={styles.block}>
      <AppText variant="itemTitle">{ANALYSIS_FAILED}</AppText>
      {hasError && <ErrorLine message={screenErrorMessage(save.analysisError)} />}
      <GradientButton label="Thử lại" onPress={save.retryAnalysis} loading={save.isSaving} />
    </View>
  );
}

function SavedView({ setNo }: { setNo: number }) {
  const theme = useTheme();
  return (
    <View style={styles.block}>
      <AppText variant="title" color={theme.primary} align="center" accessibilityLiveRegion="polite">
        {`Đã lưu hiệp ${setNo}`}
      </AppText>
      <GradientButton label="Về buổi tập" onPress={() => router.back()} />
    </View>
  );
}

export type SaveFormProps = {
  isIsometric: boolean;
  weight: string;
  unit: UnitSystem | null | undefined;
  save: SaveAiSet;
  onChangeWeight: (text: string) => void;
  onSave: () => void;
  onRetry: () => void;
};

export function SaveSetForm({ isIsometric, weight, unit, save, onChangeWeight, onSave, onRetry }: SaveFormProps) {
  const hasSetError = save.setError !== null && !save.isSaving;
  return (
    <View style={styles.block}>
      {isIsometric ? (
        save.holdError !== null && <ErrorLine message={save.holdError} />
      ) : (
        <TextField
          label={WEIGHT_LABEL}
          value={weight}
          onChangeText={onChangeWeight}
          keyboardType="decimal-pad"
          suffix={unit === 'imperial' ? 'lb' : 'kg'}
          error={save.weightError}
        />
      )}
      {hasSetError && <ErrorLine message={createSetErrorMessage(save.setError)} />}
      <GradientButton label={SAVE_LABEL} onPress={onSave} loading={save.isSaving} />
      {/* Khoá khi đang lưu: bỏ kết quả giữa chừng vẫn có thể tạo hiệp trên server. */}
      <SecondaryButton label={RETRY_LABEL} onPress={onRetry} isDisabled={save.isSaving} />
    </View>
  );
}

export function SaveSetPanel({ result, holdMs = null, session, mistakes, onRetry, onSetSaved }: SaveSetPanelProps) {
  const unit = useMe().data?.unit_system;
  const planTarget = usePlanTarget(session);
  const isIsometric = holdMs !== null;
  // Điền sẵn một lần: buổi tải lại sau khi lưu không được ghi đè số người dùng đã sửa.
  const [weight, setWeight] = useState(() => weightText(aiWeightPrefill(session.se, planTarget), unit));
  const save = useSaveAiSet({
    target: { sessionId: session.session_id, sessionExerciseId: session.se.id },
    mistakes,
    restSeconds: planTarget?.rest_seconds,
    onSetSaved,
  });
  if (save.isDone && save.savedSet !== null) return <SavedView setNo={save.savedSet.set_no} />;
  if (save.hasAnalysisFailed) return <AnalysisFailedView save={save} />;
  return (
    <SaveSetForm
      isIsometric={isIsometric}
      weight={weight}
      unit={unit}
      save={save}
      onChangeWeight={setWeight}
      onSave={() => save.save({ result, weight: isIsometric ? '' : weight, unit, holdMs })}
      onRetry={onRetry}
    />
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
});
