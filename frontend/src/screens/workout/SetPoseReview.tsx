// Khối phân tích tư thế của một hiệp AI trong chi tiết buổi tập (spec fe-session-pose-review §2.1).
// Tái dùng "Form từng rep" và "Lỗi tư thế" của màn tổng kết AI; mặc định thu gọn (spec §6 ý 2).
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { useSetPoseAnalysis } from '@/hooks/workout/useSetPoseAnalysis';
import { formatFormPct } from '@/screens/ai-trainer/ai-format';
import { MistakeList } from '@/screens/ai-trainer/MistakeList';
import { RepFormList } from '@/screens/ai-trainer/RepFormList';
import { opacity, sizes, spacing, useTheme } from '@/styles/theme';
import type { PoseAnalysis } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import { poseReview, type PoseReview } from './pose-review';

export type SetPoseReviewProps = {
  setId: number;
  setReps: number | null;
  mistakes: readonly ExerciseMistake[];
};

type LinkProps = { label: string; onPress: () => void; isExpanded?: boolean };

function LinkButton({ label, onPress, isExpanded }: LinkProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={isExpanded === undefined ? undefined : { expanded: isExpanded }}
      onPress={onPress}
      style={({ pressed }) => [styles.link, { opacity: pressed ? opacity.pressed : 1 }]}
    >
      <AppText variant="meta" color={theme.link}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function summaryLine(analysis: PoseAnalysis, review: PoseReview): string {
  const parts = [`Đúng form ${formatFormPct(analysis.correct_form_pct)}`];
  if (review.repCount !== null) parts.push(`${review.okRepCount ?? 0}/${review.repCount} rep đạt`);
  parts.push(analysis.issue_count > 0 ? `${analysis.issue_count} lỗi` : 'Không có lỗi');
  return parts.join(' • ');
}

function ReviewContent({ analysis, setReps, mistakes }: { analysis: PoseAnalysis } & Omit<SetPoseReviewProps, 'setId'>) {
  const theme = useTheme();
  const [isExpanded, setIsExpanded] = useState(false);
  const review = poseReview(analysis, setReps, mistakes);
  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <View accessible={false} importantForAccessibility="no-hide-descendants">
          <Ionicons name="body-outline" size={sizes.tabIcon} color={theme.primary} />
        </View>
        <AppText variant="body" style={styles.flex}>
          {summaryLine(analysis, review)}
        </AppText>
      </View>
      <LinkButton
        label={isExpanded ? 'Ẩn chi tiết' : 'Xem chi tiết'}
        isExpanded={isExpanded}
        onPress={() => setIsExpanded((value) => !value)}
      />
      {isExpanded && (
        <>
          <RepFormList rows={review.repRows} />
          <MistakeList tallies={review.tallies} />
        </>
      )}
    </View>
  );
}

export function SetPoseReview({ setId, setReps, mistakes }: SetPoseReviewProps) {
  const theme = useTheme();
  const query = useSetPoseAnalysis(setId);
  if (query.data === undefined) {
    if (!query.isError) return <AppText color={theme.textMuted}>Đang tải phân tích tư thế…</AppText>;
    return (
      <View style={styles.group}>
        <AppText color={theme.flame}>Không tải được phân tích tư thế</AppText>
        <LinkButton label="Thử lại" onPress={() => void query.refetch()} />
      </View>
    );
  }
  if (query.data === null) return <AppText color={theme.textMuted}>Hiệp này chưa có phân tích tư thế</AppText>;
  return <ReviewContent analysis={query.data} setReps={setReps} mistakes={mistakes} />;
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  link: { minHeight: sizes.touch, justifyContent: 'center', alignSelf: 'flex-start' },
});
