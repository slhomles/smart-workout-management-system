/**
 * Cổng biên dung sai `margin_deg` bọc ngoài `evaluateChecks` (spec fe-pose-engine-v3 §2.2,
 * khớp câu chữ bản Python ở spec ai-pose-standards-v3 §2.4).
 */
import type { CheckType, FormCheck, Phase, PoseViolation } from '@/types/pose';

import { evaluateChecks, type MeasureFn, type PoseFrameContext } from './check';

export type MarginGate = {
  evaluate(
    checks: readonly FormCheck[],
    phase: Phase | null,
    measureFn: MeasureFn,
    frame?: PoseFrameContext,
  ): PoseViolation[];
  reset(): void;
};

function isAngleCheck(check: FormCheck): boolean {
  const checkType: CheckType = check.type ?? 'joint_angle';
  return checkType === 'joint_angle' || checkType === 'segment_tilt';
}

function widenCheck(check: FormCheck, marginDeg: number): FormCheck {
  return {
    ...check,
    min_deg: check.min_deg != null ? check.min_deg - marginDeg : check.min_deg,
    max_deg: check.max_deg != null ? check.max_deg + marginDeg : check.max_deg,
  };
}

function effectiveCheck(check: FormCheck, activeCodes: ReadonlySet<string>): FormCheck {
  const margin = check.margin_deg ?? 0;
  if (margin <= 0 || !isAngleCheck(check) || activeCodes.has(check.mistake_code)) return check;
  return widenCheck(check, margin);
}

/**
 * Tạo cổng biên dung sai có trạng thái theo `mistake_code` cho một phiên tập.
 * Bọc ngoài `evaluateChecks`: chỉ nới ngưỡng khi check chưa vi phạm; mọi check ngoài pha hoặc thiếu khớp
 * không xuất hiện trong kết quả nên tự động reset về trạng thái không vi phạm.
 */
export function createMarginGate(): MarginGate {
  let activeCodes = new Set<string>();

  return {
    evaluate(checks, phase, measureFn, frame) {
      const effective = checks.map((check) => effectiveCheck(check, activeCodes));
      const violations = evaluateChecks(effective, phase, measureFn, frame);
      activeCodes = new Set(violations.map((violation) => violation.mistake_code));
      return violations;
    },
    reset() {
      activeCodes.clear();
    },
  };
}
