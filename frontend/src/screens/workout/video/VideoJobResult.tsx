// Phần kết quả của thẻ job theo `status` (spec fe-video-analysis §2.2 ý 6; §6 ý 7, 8, 9): `completed` dùng `StatCard`
// 3 chỉ số (ảnh mẫu 11), `failed` chỉ hiện thông điệp chung (API không trả lý do lỗi), job chờ báo sẽ tự cập nhật.
// Không có nút xem video và không gọi `/media` (spec §6 ý 7).
import { AppText, type Stat, StatCard } from '@/components/common';
import { useTheme } from '@/styles/theme';
import type { VideoJob } from '@/types/video-jobs';

import { formatCount, formatJobTime, formatPercent, formatScore, isPendingJob } from './video-job-format';
import { VideoResultPreview } from './VideoResultPreview';

const FAILED_MESSAGE = 'Không phân tích được video này. Hãy thử gửi video khác.';
const PENDING_MESSAGE = 'Kết quả sẽ tự cập nhật khi AI xử lý xong.';

function resultStats(job: VideoJob): Stat[] {
  return [
    { icon: 'trophy-outline', value: formatScore(job.overall_score), label: 'Điểm /100' },
    { icon: 'checkmark-done-outline', value: formatPercent(job.correct_form_pct), label: 'Đúng form' },
    { icon: 'repeat-outline', value: formatCount(job.detected_rep_count), label: 'Rep AI đếm' },
  ];
}

function CompletedResult({ job }: { job: VideoJob }) {
  const theme = useTheme();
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
      {job.result_video_media_id !== null && <VideoResultPreview mediaId={job.result_video_media_id} />}
    </>
  );
}

/** `cancelled` không có phần kết quả: thẻ chỉ còn dòng trạng thái và thời gian. */
export function VideoJobResult({ job }: { job: VideoJob }) {
  if (job.status === 'completed') return <CompletedResult job={job} />;
  if (job.status === 'failed') return <AppText variant="body">{FAILED_MESSAGE}</AppText>;
  if (isPendingJob(job)) return <AppText variant="body">{PENDING_MESSAGE}</AppText>;
  return null;
}
