// Thẻ một lần phân tích video (spec fe-video-analysis §2.2 ý 6; §4 "Giao diện"): thẻ `surface` bo `radius.card`,
// dòng trạng thái (icon + chữ, màu không là tín hiệu duy nhất), giờ gửi và phần kết quả theo trạng thái.
// Bọc `React.memo` cho `FlatList` (§10.6).
import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, type IconName } from '@/components/common';
import { spacing, radius, useTheme } from '@/styles/theme';
import type { VideoJob, VideoJobStatus } from '@/types/video-jobs';

import { formatJobTime, VIDEO_JOB_STATUS_LABELS } from './video-job-format';
import { VideoJobResult } from './VideoJobResult';

const STATUS_ICON_SIZE = 20;

const STATUS_ICONS: Record<VideoJobStatus, IconName> = {
  queued: 'time-outline',
  processing: 'sync-outline',
  completed: 'checkmark-circle-outline',
  failed: 'alert-circle-outline',
  cancelled: 'close-circle-outline',
};

type StatusTone = 'primary' | 'flame' | 'textMuted';

// Token màu theo spec §4 "Giao diện": `primary` cho completed, `flame` cho failed, còn lại `textMuted`.
const STATUS_TONES: Record<VideoJobStatus, StatusTone> = {
  queued: 'textMuted',
  processing: 'textMuted',
  completed: 'primary',
  failed: 'flame',
  cancelled: 'textMuted',
};

function StatusLine({ status }: { status: VideoJobStatus }) {
  const theme = useTheme();
  const color = theme[STATUS_TONES[status]];
  return (
    <View style={styles.status}>
      <Ionicons name={STATUS_ICONS[status]} size={STATUS_ICON_SIZE} color={color} accessible={false} importantForAccessibility="no" />
      <AppText variant="itemTitle" color={color}>
        {VIDEO_JOB_STATUS_LABELS[status]}
      </AppText>
    </View>
  );
}

function VideoJobCardView({ job, showExerciseName = false }: { job: VideoJob; showExerciseName?: boolean }) {
  const theme = useTheme();
  return (
    <View testID={`video-job-${job.id}`} style={[styles.card, { backgroundColor: theme.surface }]}>
      {showExerciseName && (
        <AppText variant="itemTitle" numberOfLines={1}>
          {job.exercise_name}
        </AppText>
      )}
      <StatusLine status={job.status} />
      <AppText variant="meta" color={theme.textMuted}>
        {`Gửi lúc ${formatJobTime(job.created_at)}`}
      </AppText>
      <VideoJobResult job={job} />
    </View>
  );
}

export const VideoJobCard = memo(VideoJobCardView);

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
