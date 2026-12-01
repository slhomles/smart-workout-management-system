/** Các hàm thuần xử lý khoảng ngày, định dạng số/ngày và tóm tắt biểu đồ cho trang Tổng quan. */
import dayjs from 'dayjs';
import type {
  AiUsageChartPoint,
  DateRangeValidationResult,
  SystemAiUsage,
  SystemDailyStat,
  SystemSummaryResponse,
  WorkoutChartPoint,
} from './types';

export const MAX_DATE_RANGE_DAYS = 90;
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const VN_NUMBER_FORMATTER = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 2,
});

type ParsedSingleDate =
  | { value: null; ms: null; error: null }
  | { value: string; ms: number; error: null }
  | { value: string; ms: null; error: string };

function normalizeDateInput(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseStrictUtcDateMs(value: string): number | null {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const date = new Date(utcMs);

  // Xác nhận ngày lịch thực theo UTC để loại bỏ giá trị tự cuộn như 2026-13-01 hoặc 2026-02-30.
  const isSameCalendarDay =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  return isSameCalendarDay ? utcMs : null;
}

function parseSingleDate(raw: string | null | undefined, label: string): ParsedSingleDate {
  const value = normalizeDateInput(raw);
  if (!value) {
    return { value: null, ms: null, error: null };
  }
  const ms = parseStrictUtcDateMs(value);
  if (ms === null) {
    return {
      value,
      ms: null,
      error: `Định dạng ${label} không hợp lệ (cần YYYY-MM-DD)`,
    };
  }
  return { value, ms, error: null };
}

function invalidDateRange(error: string): DateRangeValidationResult {
  return { isValid: false, params: {}, dayCount: null, error };
}

function validateDateBounds(
  from: string,
  to: string,
  fromMs: number,
  toMs: number,
): DateRangeValidationResult {
  if (fromMs > toMs) {
    return invalidDateRange('Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc');
  }
  const dayCount = Math.round((toMs - fromMs) / MS_PER_DAY) + 1;
  if (dayCount > MAX_DATE_RANGE_DAYS) {
    return invalidDateRange(`Khoảng ngày tối đa ${MAX_DATE_RANGE_DAYS} ngày`);
  }
  return { isValid: true, params: { from, to }, dayCount, error: null };
}

export function isValidIsoDate(value: string): boolean {
  return parseStrictUtcDateMs(value) !== null;
}

export function parseDateRangeParams(
  rawFrom: string | null | undefined,
  rawTo: string | null | undefined,
): DateRangeValidationResult {
  const from = parseSingleDate(rawFrom, 'ngày bắt đầu');
  if (from.error) return invalidDateRange(from.error);

  const to = parseSingleDate(rawTo, 'ngày kết thúc');
  if (to.error) return invalidDateRange(to.error);

  if (from.ms !== null && to.ms !== null) {
    return validateDateBounds(from.value, to.value, from.ms, to.ms);
  }
  if (from.value !== null) {
    return { isValid: true, params: { from: from.value }, dayCount: null, error: null };
  }
  if (to.value !== null) {
    return { isValid: true, params: { to: to.value }, dayCount: null, error: null };
  }
  return { isValid: true, params: {}, dayCount: null, error: null };
}

export function formatVnNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return VN_NUMBER_FORMATTER.format(value);
}

export function formatVolumeKg(value: number): string {
  return `${formatVnNumber(value)} kg`;
}

export function formatUtcShortDate(isoDate: string): string {
  const match = ISO_DATE_REGEX.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}`;
}

export function formatUtcFullDate(isoDate: string): string {
  const match = ISO_DATE_REGEX.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatLocalDateTime(isoDateTime: string): string {
  const parsed = dayjs(isoDateTime);
  if (!parsed.isValid()) return isoDateTime;
  return parsed.format('DD/MM/YYYY HH:mm');
}

export function getTotalAiUsage(
  aiUsage: Pick<
    SystemAiUsage,
    'pose_analyses_total' | 'equipment_scans_total' | 'video_jobs_total'
  >,
): number {
  return (
    aiUsage.pose_analyses_total +
    aiUsage.equipment_scans_total +
    aiUsage.video_jobs_total
  );
}

export function toWorkoutChartData(daily: SystemDailyStat[]): WorkoutChartPoint[] {
  return daily.map((item) => ({
    date: item.date,
    dateLabel: formatUtcShortDate(item.date),
    fullDateLabel: formatUtcFullDate(item.date),
    completed_sessions: item.completed_sessions,
    total_volume_kg: item.total_volume_kg,
  }));
}

export function toAiUsageChartData(daily: SystemDailyStat[]): AiUsageChartPoint[] {
  return daily.map((item) => ({
    date: item.date,
    dateLabel: formatUtcShortDate(item.date),
    fullDateLabel: formatUtcFullDate(item.date),
    pose_analyses: item.pose_analyses,
    equipment_scans: item.equipment_scans,
    video_jobs: item.video_jobs,
  }));
}

export function hasWorkoutData(daily: SystemDailyStat[]): boolean {
  return daily.some((item) => item.completed_sessions > 0 || item.total_volume_kg > 0);
}

export function hasAiData(daily: SystemDailyStat[]): boolean {
  return daily.some(
    (item) => item.pose_analyses > 0 || item.equipment_scans > 0 || item.video_jobs > 0,
  );
}

export function buildWorkoutChartSummary(summary: SystemSummaryResponse): string {
  const startLabel = formatUtcFullDate(summary.start_date);
  const endLabel = formatUtcFullDate(summary.end_date);
  const totalSessions = formatVnNumber(summary.workouts.completed_sessions_total);
  const totalVolume = formatVolumeKg(summary.workouts.total_volume_kg);
  const dayCount = Math.max(summary.daily.length, 1);
  const avgSessions = formatVnNumber(summary.workouts.completed_sessions_total / dayCount);

  return `Trong khoảng ${startLabel} – ${endLabel} (UTC): tổng ${totalSessions} buổi tập hoàn thành, tổng khối lượng ${totalVolume}, trung bình ${avgSessions} buổi/ngày.`;
}

export function buildAiUsageChartSummary(summary: SystemSummaryResponse): string {
  const startLabel = formatUtcFullDate(summary.start_date);
  const endLabel = formatUtcFullDate(summary.end_date);
  const totalAi = formatVnNumber(getTotalAiUsage(summary.ai_usage));
  const poseCount = formatVnNumber(summary.ai_usage.pose_analyses_total);
  const scanCount = formatVnNumber(summary.ai_usage.equipment_scans_total);
  const videoCount = formatVnNumber(summary.ai_usage.video_jobs_total);

  return `Trong khoảng ${startLabel} – ${endLabel} (UTC): tổng ${totalAi} lượt dùng AI, gồm ${poseCount} phân tích tư thế, ${scanCount} quét thiết bị và ${videoCount} job video.`;
}

export function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}
