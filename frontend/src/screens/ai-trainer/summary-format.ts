/**
 * Chuỗi và số liệu của màn tổng kết hiệp AI (spec fe-ai-trainer §2.2 "Giai đoạn summary", §2.4).
 * Hàm thuần để màn chỉ việc vẽ; thông điệp lỗi rẽ nhánh theo `error.code` qua `screenErrorMessage`.
 */
import type { IconName } from '@/components/common';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import type { DetectedIssue, PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';
import { formatNumber } from '@/utils/format';

import { formatFormPct, formatHoldDuration, formatTempoLine } from './ai-format';
import { mistakeTitle } from './ViolationBanner';

const NO_VALUE = '—';

/** Một ô chỉ số: chữ hiển thị là `prefix + value + suffix`, trong đó `value` được nhấn mạnh. */
export type SummaryStat = { key: string; icon: IconName; prefix: string; value: string; suffix: string };

export type MistakeTally = { code: string; title: string; count: number; correctionCue: string | null };

// Mã đã đăng ký ở Claude_api_respone.md §10.3; thông điệp theo bảng spec §2.4. `permission_denied`,
// `validation_error`, mã khác và lỗi mạng do `screenErrorMessage` lo.
const CREATE_SET_MESSAGES: Partial<Record<string, string>> = {
  session_not_in_progress: 'Buổi tập đã kết thúc, không ghi thêm được',
  session_exercise_not_found: 'Không tìm thấy bài trong buổi tập',
  workout_session_not_found: 'Không tìm thấy buổi tập',
};

export function summaryStats(result: PoseSessionResult, holdMs: number | null = null): SummaryStat[] {
  const formStat: SummaryStat = {
    key: 'form',
    icon: 'checkmark-circle-outline',
    prefix: '',
    value: formatFormPct(result.correct_form_pct),
    suffix: ' đúng form',
  };
  if (holdMs !== null) {
    // Bài isometric hiển thị thời gian giữ "Giữ m:ss" thay cho số rep và biên độ (spec fe-ai-trainer-ux-v3 §2.5).
    return [{ key: 'hold', icon: 'time-outline', prefix: 'Giữ ', value: formatHoldDuration(holdMs), suffix: '' }, formStat];
  }
  const fullRom = result.tempo === null ? NO_VALUE : `${formatNumber(result.tempo.full_rom_pct, 1)} %`;
  return [
    { key: 'reps', icon: 'repeat', prefix: '', value: String(result.rep_count), suffix: ' rep' },
    formStat,
    { key: 'rom', icon: 'resize-outline', prefix: 'Đủ biên độ ', value: fullRom, suffix: '' },
  ];
}

/** "Tempo TB: Xuống … s • Lên … s"; `null` khi chưa có rep nào. */
export function tempoSummaryLine(result: PoseSessionResult): string | null {
  if (result.tempo === null) return null;
  const { avg_eccentric_ms, avg_concentric_ms } = result.tempo;
  return `Tempo TB: ${formatTempoLine({ eccentric_ms: avg_eccentric_ms, concentric_ms: avg_concentric_ms })}`;
}

function mistakeCorrectionCue(code: string, mistakes: readonly ExerciseMistake[]): string | null {
  const cue = mistakes.find((mistake) => mistake.code === code)?.correction_cue ?? null;
  return cue !== null && cue.trim().length > 0 ? cue : null;
}

/** Gộp lỗi theo `mistake_code`, giữ thứ tự xuất hiện đầu tiên trong `issues`. */
export function tallyMistakes(issues: readonly DetectedIssue[], mistakes: readonly ExerciseMistake[]): MistakeTally[] {
  const byCode = new Map<string, MistakeTally>();
  for (const issue of issues) {
    const tally = byCode.get(issue.mistake_code);
    if (tally === undefined) {
      byCode.set(issue.mistake_code, {
        code: issue.mistake_code,
        title: mistakeTitle(issue.mistake_code, mistakes),
        count: 1,
        correctionCue: mistakeCorrectionCue(issue.mistake_code, mistakes),
      });
    } else {
      tally.count += 1;
    }
  }
  return [...byCode.values()];
}

export function mistakeLine(tally: MistakeTally): string {
  return `${tally.title} • ${tally.count} lần`;
}

/** Lỗi khi tạo hiệp (bước 2 của "Lưu hiệp"). */
export function createSetErrorMessage(err: unknown): string {
  return screenErrorMessage(err, CREATE_SET_MESSAGES);
}
