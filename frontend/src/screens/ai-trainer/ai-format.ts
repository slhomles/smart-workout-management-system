/** Chuỗi hiển thị của màn AI chỉnh tư thế (spec fe-ai-trainer §2.3): số kiểu vi-VN, ngày `dd/mm/yyyy`. */
import { todayKey } from '@/screens/workout/workout-format';
import type { PoseAnalysis } from '@/types/ai-trainer';
import { formatDate, formatNumber } from '@/utils/format';

const MS_PER_SECOND = 1000;
const NO_VALUE = '—';

export type TempoLineInput = { eccentric_ms: number; concentric_ms: number };

export function formatTempoLine({ eccentric_ms, concentric_ms }: TempoLineInput): string {
  const down = formatNumber(eccentric_ms / MS_PER_SECOND, 1);
  const up = formatNumber(concentric_ms / MS_PER_SECOND, 1);
  return `Xuống ${down} s • Lên ${up} s`;
}

export function formatFormPct(pct: number | null): string {
  return pct === null ? NO_VALUE : `${formatNumber(pct, 1)} %`;
}

/** Dòng tóm tắt lần phân tích trước; ngày theo giờ địa phương của máy (thời gian API là UTC). */
export function lastAnalysisLine(a: PoseAnalysis): string {
  const parts = [`Lần trước: ${formatFormPct(a.correct_form_pct)} đúng form`];
  if (a.detected_rep_count !== null) parts.push(`${a.detected_rep_count} rep`);
  parts.push(formatDate(todayKey(new Date(a.analyzed_at ?? a.created_at))));
  return parts.join(' • ');
}
