// Giai đoạn `summary` (spec fe-ai-trainer §2.2 "Giai đoạn summary"; §4 "Summary": thẻ chỉ số như ảnh mẫu 11,
// ô "Mức tạ" trong `KeyboardAvoidingView`). Phủ kín camera đã tắt; nội dung cuộn chừa chỗ cho hàng nút tròn
// của `LiveView` ở trên và vùng an toàn ở dưới (frontend-standards §10.3).
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, GradientButton } from '@/components/common';
import { sizes, spacing, useTheme } from '@/styles/theme';
import type { PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import { MistakeList } from './MistakeList';
import { SaveSetPanel } from './SaveSetPanel';
import { SecondaryButton } from './SecondaryButton';
import { summaryStats, tallyMistakes, tempoSummaryLine } from './summary-format';
import { SummaryStats } from './SummaryStats';
import type { SessionTarget } from './trainer-access';

const NO_REP_MESSAGE = 'Chưa đếm được rep nào, hiệp không được lưu';
const FREE_MODE_NOTICE = 'Kết quả chưa được lưu. Mở AI từ một hiệp trong buổi tập để lưu vào sổ tập.';
const RETRY_LABEL = 'Tập lại';

export type AiSummaryProps = {
  result: PoseSessionResult;
  /** Thời lượng giữ (ms) cho bài isometric; `null`/`undefined` với bài đếm rep (spec fe-ai-trainer-ux-v3 §2.5). */
  holdMs?: number | null;
  mistakes: readonly ExerciseMistake[];
  /** Hiệp sẽ ghi (chế độ hiệp); `null` ở chế độ tự do. */
  session: SessionTarget | null;
  onRetry: () => void;
  onBack: () => void;
  onSetSaved: () => void;
  /** Chỉ truyền khi `perf=1` để hiện nút chia sẻ báo cáo JSON `sw-perf/v1`. */
  onSharePerf?: () => void;
};

/** Chế độ tự do không lưu được vì `/ai/pose-analyses` cần `set_id` (spec §2.2, Q2). */
function FreeModeActions({ onRetry, onBack }: Pick<AiSummaryProps, 'onRetry' | 'onBack'>) {
  const theme = useTheme();
  return (
    <View style={styles.block}>
      <AppText color={theme.textMuted}>{FREE_MODE_NOTICE}</AppText>
      <GradientButton label={RETRY_LABEL} onPress={onRetry} />
      <SecondaryButton label="Quay lại" onPress={onBack} />
    </View>
  );
}

function SummaryContent(props: AiSummaryProps) {
  const { result, holdMs = null, mistakes, session } = props;
  if (holdMs === null && result.rep_count === 0) {
    return (
      <View style={styles.block}>
        <AppText variant="itemTitle" align="center">
          {NO_REP_MESSAGE}
        </AppText>
        <GradientButton label={RETRY_LABEL} onPress={props.onRetry} />
      </View>
    );
  }
  const tempoLine = tempoSummaryLine(result);
  return (
    <>
      <SummaryStats stats={summaryStats(result, holdMs)} />
      {tempoLine !== null && <AppText align="center">{tempoLine}</AppText>}
      <MistakeList tallies={tallyMistakes(result.issues, mistakes)} />
      {session === null ? (
        <FreeModeActions onRetry={props.onRetry} onBack={props.onBack} />
      ) : (
        <SaveSetPanel
          result={result}
          holdMs={holdMs}
          session={session}
          mistakes={mistakes}
          onRetry={props.onRetry}
          onSetSaved={props.onSetSaved}
        />
      )}
    </>
  );
}

export function AiSummary(props: AiSummaryProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Chừa hàng nút tròn (cao `touch`) của `LiveView` ở trên.
  const paddingTop = insets.top + spacing.lg + sizes.touch + spacing.lg;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop, paddingBottom: insets.bottom + spacing.section }]}
          keyboardShouldPersistTaps="handled"
        >
          <SummaryContent {...props} />
          {props.onSharePerf !== undefined && <SecondaryButton label="Chia sẻ số đo" onPress={props.onSharePerf} />}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  block: { gap: spacing.md },
});
