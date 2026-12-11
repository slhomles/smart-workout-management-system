// Phần kết quả của thẻ job theo `status`: điểm, % đúng form, số rep, nhận xét + chi tiết video khung xương, tempo & lỗi tư thế.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ErrorState, LoadingState, type Stat, StatCard } from '@/components/common';
import { useVideoJobDetail } from '@/hooks/workout/useVideoJobDetail';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { VideoJob } from '@/types/video-jobs';

import { PostureIssuesSection } from './PostureIssuesSection';
import { TempoSummarySection } from './TempoSummarySection';
import { formatCount, formatJobTime, formatPercent, formatScore, isPendingJob } from './video-job-format';
import { type SeekRequest, VideoResultPlayer } from './VideoResultPlayer';

const FAILED_MESSAGE = 'Không phân tích được video này. Hãy thử gửi video khác.';
const PENDING_MESSAGE = 'Kết quả sẽ tự cập nhật khi AI xử lý xong.';

function resultStats(job: VideoJob): Stat[] {
  return [
    { icon: 'trophy-outline', value: formatScore(job.overall_score), label: 'Điểm /100' },
    { icon: 'checkmark-done-outline', value: formatPercent(job.correct_form_pct), label: 'Đúng form' },
    { icon: 'repeat-outline', value: formatCount(job.detected_rep_count), label: 'Rep AI đếm' },
  ];
}

function JobDetailBody({ job }: { job: VideoJob }) {
  const [seekRequest, setSeekRequest] = useState<SeekRequest | null>(null);
  const detail = useVideoJobDetail(job.id, true);

  const handleSeek = (seconds: number) => {
    setSeekRequest((prev) => ({ seconds, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  return (
    <View style={styles.detailWrap}>
      {job.result_video_media_id !== null && (
        <VideoResultPlayer mediaId={job.result_video_media_id} seekRequest={seekRequest} />
      )}
      {detail.isPending && <LoadingState label="Đang tải chi tiết tempo và lỗi tư thế..." />}
      {detail.isError && (
        <ErrorState message={screenErrorMessage(detail.error)} onRetry={() => void detail.refetch()} />
      )}
      {detail.data !== undefined && (
        <>
          <TempoSummarySection tempo={detail.data.tempo} repEvents={detail.data.rep_events} />
          <PostureIssuesSection
            issues={detail.data.posture_issues}
            onSeek={job.result_video_media_id !== null ? handleSeek : undefined}
          />
        </>
      )}
    </View>
  );
}

function CompletedResult({ job, defaultExpanded }: { job: VideoJob; defaultExpanded: boolean }) {
  const theme = useTheme();
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const feedback = job.feedback_summary?.trim() ? job.feedback_summary : null;
  return (
    <>
      <StatCard stats={resultStats(job)} />
      {feedback !== null && <AppText variant="body">{`Nhận xét: ${feedback}`}</AppText>}
      {job.finished_at !== null && (
        <AppText variant="meta" color={theme.textMuted}>
          {`Xong lúc ${formatJobTime(job.finished_at)}`}
        </AppText>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        onPress={() => setIsExpanded((prev) => !prev)}
        style={({ pressed }) => [
          styles.toggleBtn,
          { backgroundColor: theme.surfaceMuted },
          pressed && { opacity: opacity.pressed },
        ]}
      >
        <AppText variant="itemTitle" color={theme.primary}>
          {isExpanded ? 'Thu gọn chi tiết' : 'Xem video khung xương, Tempo & Lỗi'}
        </AppText>
        <Ionicons
          name={isExpanded ? 'chevron-up' : 'chevron-down'}
          size={sizes.tabIcon}
          color={theme.primary}
          accessible={false}
          importantForAccessibility="no"
        />
      </Pressable>
      {isExpanded && <JobDetailBody job={job} />}
    </>
  );
}

/** `cancelled` không có phần kết quả: thẻ chỉ còn dòng trạng thái và thời gian. */
export function VideoJobResult({ job, isLatest = false }: { job: VideoJob; isLatest?: boolean }) {
  if (job.status === 'completed') return <CompletedResult job={job} defaultExpanded={isLatest} />;
  if (job.status === 'failed') return <AppText variant="body">{FAILED_MESSAGE}</AppText>;
  if (isPendingJob(job)) return <AppText variant="body">{PENDING_MESSAGE}</AppText>;
  return null;
}

const styles = StyleSheet.create({
  toggleBtn: {
    minHeight: sizes.touch,
    borderRadius: radius.icon,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  detailWrap: { gap: spacing.md, paddingTop: spacing.xs },
});
