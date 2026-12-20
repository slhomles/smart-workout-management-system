/**
 * Dữ liệu xem lại phân tích tư thế của một hiệp trong chi tiết buổi tập (spec fe-session-pose-review §2.2).
 * Hàm thuần: UI chỉ việc hiển thị `RepFormList` và `MistakeList` của fe-ai-trainer.
 */
import type { MistakeTally } from '@/screens/ai-trainer/summary-format';
import type { RepFormRow } from '@/screens/ai-trainer/rep-form';
import type { PoseAnalysis, PostureIssue } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';

const UNKNOWN_MISTAKE = 'Lỗi tư thế';

export type PoseReview = {
  /** Số rep của hiệp; null với bài giữ isometric (không đếm rep). */
  repCount: number | null;
  okRepCount: number | null;
  repRows: RepFormRow[];
  tallies: MistakeTally[];
};

function repRows(repCount: number | null, issues: readonly PostureIssue[]): RepFormRow[] {
  if (repCount === null) return [];
  const issueRepNos = new Set(issues.map((issue) => issue.rep_no).filter((repNo) => repNo !== null));
  return Array.from({ length: repCount }, (_, index) => {
    const repNo = index + 1;
    const hasIssue = issueRepNos.has(repNo);
    return { repNo, hasIssue, label: hasIssue ? `Rep ${repNo}: có lỗi` : `Rep ${repNo}: đạt` };
  });
}

function newTally(mistakeId: number, mistakes: readonly ExerciseMistake[]): MistakeTally {
  const mistake = mistakes.find((item) => item.id === mistakeId);
  const cue = mistake?.correction_cue?.trim() ?? '';
  return {
    code: mistake?.code ?? `mistake-${mistakeId}`,
    title: mistake?.title ?? UNKNOWN_MISTAKE,
    count: 0,
    correctionCue: cue.length > 0 ? cue : null,
  };
}

/** Gộp lỗi theo `mistake_id`, giữ thứ tự xuất hiện đầu tiên. */
function tallyIssues(issues: readonly PostureIssue[], mistakes: readonly ExerciseMistake[]): MistakeTally[] {
  const byId = new Map<number, MistakeTally>();
  for (const issue of issues) {
    const tally = byId.get(issue.mistake_id) ?? newTally(issue.mistake_id, mistakes);
    tally.count += 1;
    byId.set(issue.mistake_id, tally);
  }
  return [...byId.values()];
}

export function poseReview(
  analysis: PoseAnalysis,
  setReps: number | null,
  mistakes: readonly ExerciseMistake[],
): PoseReview {
  const repCount = analysis.detected_rep_count ?? setReps;
  const rows = repRows(repCount, analysis.issues);
  const okRepCount = repCount === null ? null : rows.filter((row) => !row.hasIssue).length;
  return { repCount, okRepCount, repRows: rows, tallies: tallyIssues(analysis.issues, mistakes) };
}
