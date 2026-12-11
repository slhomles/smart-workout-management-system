/**
 * Hàm thuần của màn phân tích video (spec fe-video-analysis §2.3, §6 ý 4, ý 8): đọc tham số hiệp, nhãn trạng thái,
 * chu kỳ tải lại khi còn job chờ, phát hiện job vừa xong và định dạng số/giờ kiểu Việt Nam (frontend-standards §4).
 */
import type { VideoJob, VideoJobStatus } from '@/types/video-jobs';
import { formatNumber } from '@/utils/format';

const EMPTY_VALUE = '—';
// Chỉ số nguyên dương thập phân, không dấu, không khoảng trắng, không số 0 đứng đầu.
const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/;

export const VIDEO_JOB_STATUS_LABELS: Record<VideoJobStatus, string> = {
  queued: 'Đang chờ xử lý',
  processing: 'Đang phân tích',
  completed: 'Đã phân tích xong',
  failed: 'Phân tích thất bại',
  cancelled: 'Đã huỷ',
};

// Bằng chu kỳ worker lấy job (`06-ai-contracts.md` §3.3: `AI_WORKER_POLL_SECONDS` mặc định 5 giây);
// tải nhanh hơn cũng không thấy trạng thái mới sớm hơn.
export const VIDEO_JOB_POLL_MS = 5000;

/** `setId` của route; mảng (tham số lặp) hay số vượt `MAX_SAFE_INTEGER` (mất chính xác) đều coi là sai. */
export function parseSetId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !POSITIVE_INTEGER_PATTERN.test(value)) return null;
  const setId = Number(value);
  return setId <= Number.MAX_SAFE_INTEGER ? setId : null;
}

export function isPendingJob(job: VideoJob): boolean {
  return job.status === 'queued' || job.status === 'processing';
}

/** Dùng cho `refetchInterval`: chỉ tải lại khi còn job chờ, để không gọi API mãi khi đã xong hết. */
export function videoJobsRefetchInterval(jobs: VideoJob[]): number | false {
  return jobs.some(isPendingJob) ? VIDEO_JOB_POLL_MS : false;
}

/** Job đang chờ ở lần tải trước và đã `completed` ở lần này (để invalidate rep của buổi tập, spec §6 ý 4). */
export function newlyCompletedIds(prev: VideoJob[] | undefined, next: VideoJob[]): string[] {
  if (prev === undefined) return [];
  const pendingIds = new Set(prev.filter(isPendingJob).map((job) => job.id));
  return next.filter((job) => job.status === 'completed' && pendingIds.has(job.id)).map((job) => job.id);
}

export function formatScore(value: number | null): string {
  return value === null ? EMPTY_VALUE : formatNumber(value, 1);
}

export function formatPercent(value: number | null): string {
  return value === null ? EMPTY_VALUE : `${formatNumber(value, 0)}%`;
}

export function formatCount(value: number | null): string {
  return value === null ? EMPTY_VALUE : String(value);
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO UTC → `dd/mm/yyyy HH:mm` theo giờ máy (frontend-standards §3); không parse được thì giữ nguyên. */
export function formatJobTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = `${twoDigits(date.getDate())}/${twoDigits(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `${day} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

/** Mili giây của một pha tempo → giây gọn kiểu Việt Nam (vd `2200` → `"2,2s"`, `0` → `"0s"`). */
export function formatPhaseSeconds(ms: number): string {
  const sec = ms / 1000;
  return Number.isInteger(sec) ? `${sec}s` : `${formatNumber(sec, 1)}s`;
}

/** Bộ 4 pha tempo `Hạ – Đáy – Nâng – Đỉnh` dạng gọn (vd `"2,2 – 0,2 – 1,0 – 0,3s"`). */
export function formatTempoTuple(
  eccentricMs: number,
  pauseBottomMs: number,
  concentricMs: number,
  pauseTopMs: number,
): string {
  const fmt = (ms: number) => formatNumber(ms / 1000, 1);
  return `${fmt(eccentricMs)} – ${fmt(pauseBottomMs)} – ${fmt(concentricMs)} – ${fmt(pauseTopMs)}s`;
}

/** Thời điểm `offset_ms` tính từ đầu video → `mm:ss` (vd `5200` → `"00:05"`). */
export function formatOffsetTimestamp(offsetMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(offsetMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${twoDigits(minutes)}:${twoDigits(seconds)}`;
}

/** Biên độ góc min–max của một rep (vd `"82° – 170°"`). */
export function formatAngleRange(minDeg: number | null, maxDeg: number | null): string {
  if (minDeg === null || maxDeg === null) return EMPTY_VALUE;
  return `${formatNumber(minDeg, 0)}° – ${formatNumber(maxDeg, 0)}°`;
}
