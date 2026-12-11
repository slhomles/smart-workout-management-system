/**
 * Đồng hồ giữ tư thế cho bài isometric (spec fe-ai-trainer-ux-v3 §2.5, fe-pose-engine-v3 §2.3):
 * dùng chung `createHoldTimer` với replay (`replay/replay-run.ts:88`), tính theo `t_ms` của khung,
 * chỉ đẩy state hiển thị khi số giây đổi để tránh re-render mỗi khung hình.
 */
import { useCallback, useRef, useState } from 'react';

import { createHoldTimer, type HoldTimer } from '@/utils/pose';

import type { EngineStep } from './trainer-engine';

const MS_PER_SECOND = 1000;

export type HoldClock = {
  /** Thời lượng giữ hiện tại (ms) với bài isometric; `null` với bài đếm rep. */
  holdMs: number | null;
  handleStep: (step: EngineStep, tMs: number) => void;
  reset: () => void;
  /** Chốt giá trị cuối cùng trong ref khi bấm "Dừng" (giữ đúng cả trường hợp < 1 giây). */
  freeze: () => void;
};

export function useHoldClock(isIsometric: boolean): HoldClock {
  const timerRef = useRef<HoldTimer | null>(isIsometric ? createHoldTimer() : null);
  const lastSecondRef = useRef<number>(0);
  const [holdMs, setHoldMs] = useState<number | null>(isIsometric ? 0 : null);

  const reset = useCallback(() => {
    if (!isIsometric) {
      timerRef.current = null;
      setHoldMs(null);
      return;
    }
    timerRef.current = createHoldTimer();
    lastSecondRef.current = 0;
    setHoldMs(0);
  }, [isIsometric]);

  const handleStep = useCallback(
    (step: EngineStep, tMs: number) => {
      if (!isIsometric || step.stage !== 'tracking') return;
      const timer = (timerRef.current ??= createHoldTimer());
      const { is_body_visible, phase } = step.snapshot.frame;
      const nextMs = timer.update(tMs, is_body_visible && phase === 'hold');
      const nextSecond = Math.floor(nextMs / MS_PER_SECOND);
      if (nextSecond !== lastSecondRef.current) {
        lastSecondRef.current = nextSecond;
        setHoldMs(Math.round(nextMs));
      }
    },
    [isIsometric],
  );

  const freeze = useCallback(() => {
    if (!isIsometric) return;
    const finalMs = Math.round(timerRef.current?.getHoldMs() ?? 0);
    lastSecondRef.current = Math.floor(finalMs / MS_PER_SECOND);
    setHoldMs(finalMs);
  }, [isIsometric]);

  return { holdMs, handleStep, reset, freeze };
}
