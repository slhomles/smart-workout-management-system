// Danh sách lỗi tư thế chi tiết theo mốc thời gian/rep; bấm vào mỗi lỗi để tua video khung xương tới đúng giây.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, type IconName } from '@/components/common';
import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { Severity } from '@/types/pose';
import type { VideoJobPostureIssue } from '@/types/video-jobs';
import { formatNumber } from '@/utils/format';

import { formatOffsetTimestamp } from './video-job-format';

type Props = {
  issues: VideoJobPostureIssue[];
  onSeek?: (seconds: number) => void;
};

const ICON_SIZE = 18;

const SEVERITY_META: Record<Severity, { icon: IconName; label: string; tone: 'flame' | 'accentOrange' | 'primary' }> = {
  critical: { icon: 'alert-circle-outline', label: 'Nghiêm trọng', tone: 'flame' },
  warning: { icon: 'warning-outline', label: 'Cảnh báo', tone: 'accentOrange' },
  info: { icon: 'information-circle-outline', label: 'Lưu ý', tone: 'primary' },
};

function issueMetaLine(issue: VideoJobPostureIssue): string {
  const parts = [formatOffsetTimestamp(issue.offset_ms)];
  if (issue.rep_no !== null) parts.push(`Rep ${issue.rep_no}`);
  if (issue.measured_angle_deg !== null) parts.push(`Góc ${formatNumber(issue.measured_angle_deg, 1)}°`);
  return parts.join(' • ');
}

function IssueRow({ issue, onSeek }: { issue: VideoJobPostureIssue; onSeek?: (seconds: number) => void }) {
  const theme = useTheme();
  const meta = SEVERITY_META[issue.severity];
  const color = theme[meta.tone];
  const timestamp = formatOffsetTimestamp(issue.offset_ms);
  const content = (
    <View style={[styles.issueCard, { backgroundColor: theme.surfaceMuted, borderColor: theme.divider }]}>
      <View style={styles.topLine}>
        <View style={styles.severity}>
          <Ionicons name={meta.icon} size={ICON_SIZE} color={color} accessible={false} importantForAccessibility="no" />
          <AppText variant="label" color={color}>
            {meta.label}
          </AppText>
        </View>
        <AppText variant="meta" color={theme.primary}>
          {issueMetaLine(issue)}
        </AppText>
      </View>
      <AppText variant="itemTitle">{issue.mistake_title}</AppText>
      {issue.correction_cue !== null && issue.correction_cue.trim() !== '' && (
        <AppText variant="meta" color={theme.text}>
          {`Cách sửa: ${issue.correction_cue}`}
        </AppText>
      )}
    </View>
  );

  if (!onSeek) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Tua video tới ${timestamp}, ${issue.mistake_title}`}
      onPress={() => onSeek(issue.offset_ms / 1000)}
      style={({ pressed }) => [styles.pressable, pressed && { opacity: opacity.pressed }]}
    >
      {content}
    </Pressable>
  );
}

export function PostureIssuesSection({ issues, onSeek }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Lỗi tư thế theo thời gian
      </AppText>
      {issues.length === 0 ? (
        <View style={[styles.emptyRow, { backgroundColor: theme.surfaceMuted }]}>
          <Ionicons
            name="checkmark-circle-outline"
            size={ICON_SIZE}
            color={theme.accentSuccess}
            accessible={false}
            importantForAccessibility="no"
          />
          <AppText variant="body" color={theme.text} style={styles.emptyText}>
            Không phát hiện lỗi tư thế đáng kể trong video này.
          </AppText>
        </View>
      ) : (
        <View style={styles.list}>
          {onSeek !== undefined && (
            <AppText variant="meta" color={theme.textMuted}>
              Chạm vào một lỗi để tua video khung xương tới đúng thời điểm đó.
            </AppText>
          )}
          {issues.map((issue) => (
            <IssueRow key={issue.id} issue={issue} onSeek={onSeek} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  list: { gap: spacing.sm },
  pressable: { minHeight: sizes.touch },
  issueCard: { borderRadius: radius.icon, borderWidth: 1, padding: spacing.md, gap: spacing.xs },
  topLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  severity: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.icon, padding: spacing.md },
  emptyText: { flex: 1 },
});
