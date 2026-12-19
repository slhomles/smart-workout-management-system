/**
 * Định dạng chữ và thời gian của tab Tập luyện (spec fe-workout §2.3). Ngày xử lý bằng giờ địa phương của máy,
 * KHÔNG qua `toISOString()` (sẽ lệch ngày theo múi giờ). Khối lượng API là kg, hiển thị theo `unit_system`.
 */
// Import thẳng file nguồn: hàm thuần không cần kéo theo mọi component của `@/components/common`.
import { formatClock } from '@/components/common/FullscreenTimer';
import { startOfWeek } from '@/components/common/WeekStrip';
import type { UnitSystem } from '@/types/auth';
import type { ExerciseSet, PlanExerciseTarget, SessionStatus, WorkoutSessionSummary } from '@/types/workout';
import { formatNumber } from '@/utils/format';
import { formatWeight } from '@/utils/units';

import { isDurationTarget } from './set-logic';

const DAYS_PER_WEEK = 7;
const MS_PER_SECOND = 1000;
const MS_PER_HOUR = 3_600_000;
const EMPTY_VALUE = '—';

export type SetValue = Pick<ExerciseSet, 'reps' | 'weight_kg' | 'duration_seconds' | 'distance_m'>;

/** Khoảng rep dùng en dash ("6–8"); min = max hoặc thiếu max thì chỉ hiện một số. */
export function formatRepRange(min: number | null, max: number | null): string {
  if (min == null) return max == null ? '' : String(max);
  if (max == null || max === min) return String(min);
  return `${min}–${max}`;
}

function weightSuffix(weightKg: number | null, unit: UnitSystem | null): string {
  return weightKg == null ? '' : ` × ${formatWeight(weightKg, unit)}`;
}

function formatSeconds(seconds: number): string {
  return `${formatNumber(seconds, 0)} giây`;
}

/** "4 hiệp × 6–8 rep × 60 kg • nghỉ 02:30" (dòng bài trong chi tiết giáo án). */
export function formatPlanExerciseMeta(ex: PlanExerciseTarget, unit: UnitSystem | null): string {
  const amount =
    isDurationTarget(ex) && ex.target_duration_seconds != null
      ? formatSeconds(ex.target_duration_seconds)
      : `${formatRepRange(ex.target_reps_min, ex.target_reps_max)} rep`;
  const rest = ex.rest_seconds == null ? '' : ` • nghỉ ${formatClock(ex.rest_seconds)}`;
  return `${ex.target_sets} hiệp × ${amount}${weightSuffix(ex.target_weight_kg, unit)}${rest}`;
}

/** Cột "Mục tiêu" của bảng hiệp. */
export function formatTargetSet(target: PlanExerciseTarget | null | undefined, unit: UnitSystem | null): string {
  if (!target) return EMPTY_VALUE;
  if (isDurationTarget(target) && target.target_duration_seconds != null) {
    return formatSeconds(target.target_duration_seconds);
  }
  const range = formatRepRange(target.target_reps_min, target.target_reps_max);
  return `${range} rep${weightSuffix(target.target_weight_kg, unit)}`;
}

/** Cột "Lần trước" / "Hôm nay" của bảng hiệp. */
export function formatSetValue(set: SetValue | null | undefined, unit: UnitSystem | null): string {
  if (!set) return EMPTY_VALUE;
  if (set.reps != null && set.weight_kg != null) return `${set.reps} × ${formatWeight(set.weight_kg, unit)}`;
  if (set.reps != null) return `${set.reps} rep`;
  if (set.duration_seconds != null) return formatSeconds(set.duration_seconds);
  if (set.distance_m != null) return `${formatNumber(set.distance_m, 0)} m`;
  return EMPTY_VALUE;
}

/** Ngày địa phương `yyyy-mm-dd`. */
export function todayKey(d: Date): string {
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

/** Thứ Hai → Chủ nhật của tuần chứa `d`. */
export function weekRange(d: Date): { from: string; to: string } {
  const start = startOfWeek(d);
  const end = new Date(start);
  end.setDate(start.getDate() + DAYS_PER_WEEK - 1);
  return { from: todayKey(start), to: todayKey(end) };
}

/** Đồng hồ lưu thời điểm kết thúc; số giây còn lại tính lại mỗi lần (`AGENT_RESOURCES.md` §3.1). */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / MS_PER_SECOND));
}

/** Số giờ đến mốc ISO; hiện bằng giờ để không phụ thuộc múi giờ máy (spec §6 ý 10). */
export function hoursUntil(iso: string, now: Date): number {
  return Math.max(0, Math.ceil((Date.parse(iso) - now.getTime()) / MS_PER_HOUR));
}

/** Nhãn chữ của trạng thái buổi tập (spec fe-workout-history §2.4): không dùng màu làm tín hiệu duy nhất. */
export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  completed: 'Hoàn thành',
  abandoned: 'Đã huỷ',
  in_progress: 'Đang tập',
};

const pad2 = (value: number) => String(value).padStart(2, '0');

/** Thời điểm ISO → `dd/mm/yyyy HH:mm` theo giờ máy (spec fe-workout-history §2.4); không đọc được thì giữ nguyên. */
export function formatSessionDateTime(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return iso;
  const d = new Date(time);
  const date = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  return `${date} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

type SessionMetaInput = Pick<WorkoutSessionSummary, 'started_at' | 'duration_minutes' | 'completed_set_count'>;

/** Dòng phụ của một buổi trong lịch sử: "ngày giờ • N phút • M hiệp" (bỏ vế phút khi chưa kết thúc). */
export function formatSessionMeta(session: SessionMetaInput): string {
  const parts = [formatSessionDateTime(session.started_at)];
  if (session.duration_minutes != null) parts.push(`${formatNumber(session.duration_minutes, 0)} phút`);
  parts.push(`${session.completed_set_count} hiệp`);
  return parts.join(' • ');
}
