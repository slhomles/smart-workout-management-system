/**
 * Bộ đếm thời gian giữ tư thế isometric (spec fe-pose-engine-v3 §2.3):
 * cộng `Σ min(Δt, maxGapMs)` giữa hai khung liền nhau đều đang giữ (`isHolding`), trả giá trị đang chạy
 * để cả bộ replay lẫn màn plank (`fe-ai-trainer-ux-v3`) dùng chung một công thức.
 */

export const DEFAULT_HOLD_MAX_GAP_MS = 500;

export type HoldTimer = {
  update(tMs: number, isHolding: boolean): number;
  getHoldMs(): number;
  reset(): void;
};

/** Tạo bộ đếm thời gian giữ isometric tất định theo `tMs` (không dùng đồng hồ hệ thống). */
export function createHoldTimer(maxGapMs: number = DEFAULT_HOLD_MAX_GAP_MS): HoldTimer {
  if (!Number.isFinite(maxGapMs) || maxGapMs < 0) {
    throw new RangeError(`maxGapMs phải là số hữu hạn >= 0, nhận ${maxGapMs}`);
  }
  let totalMs = 0;
  let prevHoldMs: number | null = null;

  return {
    update(tMs: number, isHolding: boolean): number {
      if (!isHolding) {
        prevHoldMs = null;
        return totalMs;
      }
      if (prevHoldMs !== null && tMs > prevHoldMs) {
        totalMs += Math.min(tMs - prevHoldMs, maxGapMs);
      }
      prevHoldMs = tMs;
      return totalMs;
    },
    getHoldMs(): number {
      return totalMs;
    },
    reset(): void {
      totalMs = 0;
      prevHoldMs = null;
    },
  };
}
