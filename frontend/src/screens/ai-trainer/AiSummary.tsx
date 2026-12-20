// Giai đoạn `summary` (spec fe-ai-trainer §2.2 "Giai đoạn summary"; §4 "Summary": thẻ chỉ số như ảnh mẫu 11,
// ô "Mức tạ" trong `KeyboardAvoidingView`). Phủ kín camera đã tắt; nội dung cuộn chừa chỗ cho hàng nút tròn
// của `LiveView` ở trên và vùng an toàn ở dưới (frontend-standards §10.3).
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, GradientButton } from '@/components/common';
import { useExerciseDetail } from '@/hooks/exercise-wiki/useExerciseDetail';
import { useMe } from '@/hooks/auth/useMe';
import { sizes, spacing, useTheme } from '@/styles/theme';
import type { PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';
import type { ExerciseRule } from '@/utils/pose';

import { FreeSavePanel } from './FreeSavePanel';
import { MistakeList } from './MistakeList';
import { repFormRows } from './rep-form';
import { RepFormList } from './RepFormList';
import { SaveSetPanel } from './SaveSetPanel';
import { SecondaryButton } from './SecondaryButton';
import { summaryStats, tallyMistakes, tempoSummaryLine } from './summary-format';
import { SummaryStats } from './SummaryStats';
import { type SessionTarget, WORKOUT_MANAGE_PERMISSION } from './trainer-access';
import { mistakeTitle } from './ViolationBanner';
import { whyInfo } from './why-format';
import { WhyPanel } from './WhyPanel';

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
  /** Slug bài tập để tra nguồn gốc ngưỡng cho tấm "Vì sao?" (spec fe-ai-trainer-ux-v3 §2.6). */
  slug?: string | null;
  /** Luật tư thế của bài để tính ngưỡng ± biên cho tấm "Vì sao?". */
  rule?: ExerciseRule | null;
  /** Chỉ truyền khi `perf=1` để hiện nút chia sẻ báo cáo JSON `sw-perf/v1`. */
  onSharePerf?: () => void;
};

/** Chế độ tự do khi thiếu `workout:manage_own`: không lưu được (spec fe-ai-free-save §2.1 "Quyền"). */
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

type FreeModeProps = AiSummaryProps & { slug: string };

/** Chế độ tự do: đủ quyền ghi buổi thì cho lưu vào buổi đang tập hoặc buổi mới (spec fe-ai-free-save §2.1). */
function FreeModeSection(props: FreeModeProps) {
  const canSave = useMe().data?.permissions.includes(WORKOUT_MANAGE_PERMISSION) ?? false;
  // Màn AI đã tải chi tiết bài với cùng khoá nên đây đọc từ cache, không gọi lại API.
  const exerciseId = useExerciseDetail(props.slug).data?.id;
  if (!canSave || exerciseId === undefined) return <FreeModeActions onRetry={props.onRetry} onBack={props.onBack} />;
  return (
    <FreeSavePanel
      result={props.result}
      holdMs={props.holdMs ?? null}
      exerciseId={exerciseId}
      mistakes={props.mistakes}
      onRetry={props.onRetry}
      onBack={props.onBack}
      onSetSaved={props.onSetSaved}
    />
  );
}

type SummaryContentProps = AiSummaryProps & { onWhy: (code: string) => void };

function SummaryContent(props: SummaryContentProps) {
  const { result, holdMs = null, mistakes, session, onWhy } = props;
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
      {holdMs === null && result.rep_events.length > 0 && (
        <RepFormList rows={repFormRows(result.rep_events, result.issues)} />
      )}
      <MistakeList tallies={tallyMistakes(result.issues, mistakes)} onWhy={onWhy} />
      {session === null ? (
        props.slug ? (
          <FreeModeSection {...props} slug={props.slug} />
        ) : (
          <FreeModeActions onRetry={props.onRetry} onBack={props.onBack} />
        )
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
  const [whyCode, setWhyCode] = useState<string | null>(null);
  // Chừa hàng nút tròn (cao `touch`) của `LiveView` ở trên.
  const paddingTop = insets.top + spacing.lg + sizes.touch + spacing.lg;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop, paddingBottom: insets.bottom + spacing.section }]}
          keyboardShouldPersistTaps="handled"
        >
          <SummaryContent {...props} onWhy={setWhyCode} />
          {props.onSharePerf !== undefined && <SecondaryButton label="Chia sẻ số đo" onPress={props.onSharePerf} />}
        </ScrollView>
      </KeyboardAvoidingView>
      {whyCode !== null && (
        <WhyPanel
          title={mistakeTitle(whyCode, props.mistakes)}
          info={whyInfo(props.slug, whyCode, props.rule, props.result.issues)}
          onClose={() => setWhyCode(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  block: { gap: spacing.md },
});
